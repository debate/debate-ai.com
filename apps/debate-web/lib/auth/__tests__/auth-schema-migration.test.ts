/**
 * @fileoverview The auth schema moved from per-isolate runtime DDL to the
 * tracked migration `apps/debate-web/migrations/0001_auth_schema.sql`.
 *
 * Production trace 8be6b85d…: the session lookup behind
 * `GET /api/doc/documents/file-index` waited 34 s on `CREATE TABLE IF NOT
 * EXISTS "organization"` and failed with "D1 DB is overloaded". These tests
 * hold the migration to the helper DDL, check that a migrated database gets
 * no DDL at all from those helpers, and that an overloaded database is
 * not retried on every request. `getAuth()` itself no longer runs the
 * helpers: schema checks belong to migrate time, not `/api/auth/get-session`.
 */
import { readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { getTableConfig } from "drizzle-orm/sqlite-core"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

import * as schema from "../../database/schema"
import { ensureTableColumns, planMissingColumnAdds, resetEnsuredColumns } from "../../database/ensure-columns"
import { BENIGN_ALTER_ERROR, planMigration, splitStatements } from "../../database/migration-sql"
import { resetSchemaGuards } from "../../database/schema-guard"
import { ensureOrganizationTables, ORGANIZATION_DDL } from "../../organizations/ensure-tables"
import { ensureSecurityTables, SECURITY_DDL } from "../ensure-security-tables"

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..")
const MIGRATION = readFileSync(join(APP_ROOT, "migrations/0001_auth_schema.sql"), "utf8")

const BASE_USER = ["id", "name", "email", "email_verified", "image", "created_at", "updated_at"]
const BASE_SESSION = ["id", "expires_at", "token", "created_at", "updated_at", "ip_address", "user_agent", "user_id"]

/** A D1 from before any auth plugin: bare `user` and `session`. */
function legacyClient() {
  const client = createClient({ url: ":memory:" })
  return {
    client,
    async init() {
      await client.execute(`CREATE TABLE "user" (
        "id" text PRIMARY KEY NOT NULL, "name" text NOT NULL, "email" text NOT NULL UNIQUE,
        "email_verified" integer DEFAULT 0 NOT NULL, "image" text,
        "created_at" integer NOT NULL, "updated_at" integer NOT NULL
      )`)
      await client.execute(`CREATE TABLE "session" (
        "id" text PRIMARY KEY NOT NULL, "expires_at" integer NOT NULL, "token" text NOT NULL UNIQUE,
        "created_at" integer NOT NULL, "updated_at" integer NOT NULL, "ip_address" text, "user_agent" text,
        "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade
      )`)
    },
  }
}

/** Applies the migration the way `.github/scripts/migrate-d1.ts` does. */
async function applyMigration(client: ReturnType<typeof createClient>) {
  for (const step of planMigration(MIGRATION)) {
    try {
      await client.executeMultiple(`${step.sql};`)
    } catch (error) {
      if (!(step.tolerateDuplicateColumn && BENIGN_ALTER_ERROR.test(String(error)))) throw error
    }
  }
}

const normalize = (statement: string) => statement.replace(/\s+/g, " ").trim()

beforeEach(() => {
  resetSchemaGuards()
  resetEnsuredColumns()
})

describe("migrations/0001_auth_schema.sql", () => {
  it("creates every table and index the runtime auth checks know", () => {
    const statements = splitStatements(MIGRATION).map(normalize)
    for (const ddl of [...ORGANIZATION_DDL, ...SECURITY_DDL]) expect(statements).toContain(normalize(ddl))
  })

  it("adds every user and session column the auth plugins name", () => {
    const statements = splitStatements(MIGRATION).map(normalize)
    for (const [table, base] of [
      [schema.user, BASE_USER],
      [schema.session, BASE_SESSION],
    ] as const) {
      const config = getTableConfig(table)
      for (const add of planMissingColumnAdds(config.name, config.columns as never, base)) {
        expect(statements).toContain(normalize(add))
      }
    }
  })

  it("applies to a legacy database, and again on top of itself", async () => {
    const { client, init } = legacyClient()
    await init()
    await applyMigration(client)
    await applyMigration(client)
    const tables = await client.execute(`SELECT name FROM sqlite_master WHERE type = 'table'`)
    expect(tables.rows.map((row) => row.name)).toEqual(
      expect.arrayContaining(["organization", "member", "invitation", "passkey", "two_factor"]),
    )
  })

  // Fresh corpus D1: no drizzle history, so `user` / `session` must be created
  // here before the ALTER ADD columns (and before member/invitation FK them).
  it("applies to an empty database with no prior user or session table", async () => {
    const client = createClient({ url: ":memory:" })
    await applyMigration(client)
    await applyMigration(client)
    const tables = await client.execute(`SELECT name FROM sqlite_master WHERE type = 'table'`)
    expect(tables.rows.map((row) => row.name)).toEqual(
      expect.arrayContaining(["user", "session", "organization", "member", "invitation", "passkey", "two_factor"]),
    )
    const userCols = (
      await client.execute(`SELECT name FROM pragma_table_info('user')`)
    ).rows.map((row) => row.name)
    expect(userCols).toEqual(expect.arrayContaining(["is_anonymous", "role", "two_factor_enabled"]))
    const sessionCols = (
      await client.execute(`SELECT name FROM pragma_table_info('session')`)
    ).rows.map((row) => row.name)
    expect(sessionCols).toEqual(
      expect.arrayContaining(["active_organization_id", "impersonated_by"]),
    )
  })
})

describe("runtime auth schema checks on a migrated database", () => {
  it("only read: no CREATE or ALTER reaches D1", async () => {
    const { client, init } = legacyClient()
    await init()
    await applyMigration(client)

    const sent: string[] = []
    const execute = client.execute.bind(client)
    client.execute = ((statement: string | { sql: string }) => {
      sent.push(typeof statement === "string" ? statement : statement.sql)
      return execute(statement as never)
    }) as typeof client.execute
    const db = drizzle(client, { schema })

    await ensureOrganizationTables(db)
    await ensureSecurityTables(db)
    await ensureTableColumns(db, schema.user)
    await ensureTableColumns(db, schema.session)

    expect(sent.length).toBeGreaterThan(0)
    expect(sent.filter((statement) => /^\s*(CREATE|ALTER|INSERT|UPDATE|DELETE)/i.test(statement))).toEqual([])
    // One sqlite_master lookup per table group, one PRAGMA per table — and
    // nothing on the next request in the same isolate.
    expect(sent).toHaveLength(4)
    sent.length = 0
    await ensureOrganizationTables(db)
    await ensureSecurityTables(db)
    expect(sent).toEqual([])
  })
})

describe("runtime auth schema checks on an overloaded D1", () => {
  it("fail once, then leave D1 alone for the cooldown instead of retrying per request", async () => {
    const overloaded = () => Promise.reject(new Error("D1 DB is overloaded. Too many resources consumed within a 10 second window."))
    const db = { all: vi.fn(overloaded), run: vi.fn(overloaded) }

    await expect(ensureOrganizationTables(db)).rejects.toThrow(/overloaded/)
    const callsAfterFirstFailure = db.all.mock.calls.length + db.run.mock.calls.length
    // The failure was retried (jittered) within its short budget, not 30 s of DDL.
    expect(callsAfterFirstFailure).toBeLessThanOrEqual(3)
    expect(db.run).not.toHaveBeenCalled()

    for (let i = 0; i < 20; i++) await ensureOrganizationTables(db)
    expect(db.all.mock.calls.length + db.run.mock.calls.length).toBe(callsAfterFirstFailure)
  })
})
