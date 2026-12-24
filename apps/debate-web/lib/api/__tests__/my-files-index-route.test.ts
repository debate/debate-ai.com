/**
 * @fileoverview `GET /api/doc/documents/file-index` against a real in-memory
 * SQLite database.
 *
 * Production answered this route 503 after 34 s (trace 8be6b85d…), waiting on
 * an overloaded D1. The route now reads a bounded, index-served page of rows
 * under a timeout: a stuck read answers `503 busy` within seconds, and an
 * owner with more than {@link MY_FILES_INDEX_MAX_ROWS} files gets the newest
 * ones and `truncated: true`.
 */

import { createClient, type Client } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import * as schema from "@/lib/database/schema"
import { documents, user } from "@/lib/database/schema"
import { applySchema } from "@/lib/database/__tests__/schema-sql"
import { resetEnsuredColumns } from "@/lib/database/ensure-columns"
import { resetSchemaGuards } from "@/lib/database/schema-guard"
import { DOCUMENT_INDEX_STATEMENTS, ensureDocumentIndexes, missingDocumentIndexes } from "@/lib/file-stats/document-indexes"
import { MY_FILES_INDEX_MAX_ROWS } from "@debate-ai/reason-docs/lib/my-files/file-index"

let client: Client
let db: ReturnType<typeof drizzle<typeof schema>>
const session = vi.hoisted(() => ({ userId: "u1" as string | null, error: null as Error | null }))

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getCloudflareContext: () => undefined,
}))
vi.mock("@/lib/auth/session", () => ({
  getUserIdOrUnavailable: async () => {
    if (session.error) throw session.error
    return session.userId
  },
}))

const { GET } = await import("@/app/api/doc/documents/file-index/route")

beforeEach(async () => {
  resetSchemaGuards()
  resetEnsuredColumns()
  session.userId = "u1"
  session.error = null
  client = createClient({ url: ":memory:" })
  await applySchema(client)
  db = drizzle(client, { schema })
  const now = new Date("2026-01-01T00:00:00Z")
  await db.insert(user).values({ id: "u1", name: "One", email: "u1@example.com", createdAt: now, updatedAt: now })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("GET /api/doc/documents/file-index", () => {
  it("lists the owner's rows newest first, without content", async () => {
    await db.insert(documents).values([
      { id: 1, title: "Old", userId: "u1", content: "<p>big</p>", updatedAt: new Date("2026-01-01T00:00:00Z") },
      { id: 2, title: "New", userId: "u1", content: "<p>big</p>", updatedAt: new Date("2026-02-01T00:00:00Z") },
      { id: 3, title: "Anonymous", userId: null, updatedAt: new Date("2026-03-01T00:00:00Z") },
    ])
    const res = await GET()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.items.map((item: { id: number }) => item.id)).toEqual([2, 1])
    expect(body.truncated).toBeUndefined()
    expect(JSON.stringify(body)).not.toContain("<p>big</p>")
  })

  it(`caps the list at ${MY_FILES_INDEX_MAX_ROWS} rows and says it is truncated`, async () => {
    await client.execute(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${MY_FILES_INDEX_MAX_ROWS + 5})
      INSERT INTO documents (title, user_id, updated_at) SELECT 'File ' || i, 'u1', i FROM n`)
    const body = await (await GET()).json()
    expect(body.items).toHaveLength(MY_FILES_INDEX_MAX_ROWS)
    expect(body.count).toBe(MY_FILES_INDEX_MAX_ROWS)
    expect(body.truncated).toBe(true)
    // Newest first, so the cut drops the oldest.
    expect(body.items[0].title).toBe(`File ${MY_FILES_INDEX_MAX_ROWS + 5}`)
  })

  it("answers 503 busy within seconds when the read is stuck behind an overloaded D1", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    // Settle the column check first, so only the index read hangs.
    await GET()
    const execute = client.execute.bind(client)
    client.execute = ((statement: string | { sql: string }) => {
      const text = typeof statement === "string" ? statement : statement.sql
      return /from "documents"/i.test(text) ? new Promise(() => {}) : execute(statement as never)
    }) as typeof client.execute

    vi.useFakeTimers()
    const pending = GET()
    await vi.advanceTimersByTimeAsync(7000)
    const res = await pending
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ busy: true })
  })

  it("answers 503 busy when the session lookup is unavailable", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    session.error = Object.assign(new Error("Could not look up the session"), { name: "SessionUnavailableError" })
    const res = await GET()
    expect(res.status).toBe(503)
    expect(res.headers.get("Retry-After")).toBe("5")
  })
})

describe("documents indexes", () => {
  it("serve the index read as an index walk with no sort", async () => {
    const plan = await client.execute({
      sql: `EXPLAIN QUERY PLAN SELECT id, title FROM documents WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?`,
      args: ["u1", MY_FILES_INDEX_MAX_ROWS + 1],
    })
    const detail = plan.rows.map((row) => String(row.detail)).join(" | ")
    expect(detail).toMatch(/USING (?:COVERING )?INDEX idx_documents_user_(?:id_updated_at|updated_list)/)
    expect(detail).not.toMatch(/TEMP B-TREE/)
  })

  it("are reported missing, and built by the admin action", async () => {
    for (const statement of DOCUMENT_INDEX_STATEMENTS) {
      const name = /"(idx_[a-z_]+)"/.exec(statement)![1]
      await client.execute(`DROP INDEX IF EXISTS "${name}"`)
    }
    expect(await missingDocumentIndexes(db)).toEqual([
      "idx_documents_user_id",
      "idx_documents_user_id_updated_at",
      "idx_documents_user_updated_list",
    ])
    expect(await ensureDocumentIndexes(db)).toEqual([
      "idx_documents_user_id",
      "idx_documents_user_id_updated_at",
      "idx_documents_user_updated_list",
    ])
    expect(await missingDocumentIndexes(db)).toEqual([])
    expect(await ensureDocumentIndexes(db)).toEqual([])
  })
})
