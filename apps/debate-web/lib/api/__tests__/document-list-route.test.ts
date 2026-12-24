/**
 * @fileoverview `GET /api/doc/documents` against a real in-memory SQLite database.
 *
 * Production answered this route 500 because the list `select()` included
 * every row's `content`. The signed-out set (`user_id` is null) exceeded
 * D1's 50 MB response limit. The list must stay metadata-only: the SQL must
 * not read `content`, and each row is `indexOnly` so the editor does not
 * save the empty body over the file.
 */

import { createClient, type Client, type InStatement } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

import * as schema from "@/lib/database/schema"
import { documents, user } from "@/lib/database/schema"
import { applySchema } from "@/lib/database/__tests__/schema-sql"
import { resetEnsuredColumns } from "@/lib/database/ensure-columns"
import { resetSchemaGuards } from "@/lib/database/schema-guard"

let client: Client
let db: ReturnType<typeof drizzle<typeof schema>>
const sqlLog: string[] = []
const session = vi.hoisted(() => ({ userId: "u1" as string | null }))

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getCloudflareContext: () => undefined,
}))
vi.mock("@/lib/auth/session", () => ({
  getUserIdOrUnavailable: async () => session.userId,
  getSession: async () => (session.userId ? { user: { id: session.userId, name: "One" } } : null),
  getSessionOrUnavailable: async () => (session.userId ? { user: { id: session.userId, name: "One" } } : null),
}))

const { GET } = await import("@/app/api/doc/documents/route")

const listDocuments = () => GET(new NextRequest("https://debate-ai.com/api/doc/documents"))

function sqlText(statement: InStatement): string {
  return typeof statement === "string" ? statement : statement.sql
}

beforeEach(async () => {
  resetSchemaGuards()
  resetEnsuredColumns()
  sqlLog.length = 0
  session.userId = "u1"
  client = createClient({ url: ":memory:" })
  const execute = client.execute.bind(client)
  client.execute = (async (statement: InStatement) => {
    sqlLog.push(sqlText(statement))
    return execute(statement)
  }) as Client["execute"]
  await applySchema(client)
  db = drizzle(client, { schema })
  const now = new Date("2026-01-01T00:00:00Z")
  await db.insert(user).values([
    { id: "u1", name: "One", email: "u1@example.com", createdAt: now, updatedAt: now },
    { id: "u2", name: "Two", email: "u2@example.com", createdAt: now, updatedAt: now },
  ])
  await db.insert(documents).values([
    {
      id: 1,
      title: "Old",
      userId: "u1",
      content: "SIGNED_IN_BODY_MUST_NOT_LEAK",
      updatedAt: new Date("2026-01-01T00:00:00Z"),
    },
    {
      id: 2,
      title: "New",
      userId: "u1",
      content: "SIGNED_IN_BODY_MUST_NOT_LEAK",
      isFolder: false,
      updatedAt: new Date("2026-02-01T00:00:00Z"),
    },
    {
      id: 3,
      title: "Theirs",
      userId: "u2",
      content: "OTHER_USER_BODY_MUST_NOT_LEAK",
      updatedAt: new Date("2026-03-01T00:00:00Z"),
    },
    {
      id: 4,
      title: "Anonymous",
      userId: null,
      content: "ANONYMOUS_BODY_MUST_NOT_LEAK",
      updatedAt: new Date("2026-04-01T00:00:00Z"),
    },
  ])
  sqlLog.length = 0
})

function documentListSelects(): string[] {
  return sqlLog.filter((sql) => /^\s*select\b/i.test(sql) && /from\s+"documents"/i.test(sql))
}

describe("GET /api/doc/documents", () => {
  it("lists the owner's rows newest first without selecting content", async () => {
    const res = await listDocuments()
    expect(res.status).toBe(200)
    const body = (await res.json()) as Array<{ id: number; title: string; content: string; indexOnly?: boolean }>
    expect(body.map((row) => row.id)).toEqual([2, 1])
    expect(body.every((row) => row.content === "" && row.indexOnly === true)).toBe(true)
    const encoded = JSON.stringify(body)
    expect(encoded).not.toContain("SIGNED_IN_BODY_MUST_NOT_LEAK")
    expect(encoded).not.toContain("OTHER_USER_BODY_MUST_NOT_LEAK")
    expect(encoded).not.toContain("ANONYMOUS_BODY_MUST_NOT_LEAK")

    const selects = documentListSelects()
    expect(selects.length).toBeGreaterThan(0)
    expect(selects.some((sql) => /"content"/.test(sql))).toBe(false)
  })

  it("lists only anonymous rows for a signed-out caller, still without content", async () => {
    session.userId = null
    const res = await listDocuments()
    expect(res.status).toBe(200)
    const body = (await res.json()) as Array<{ id: number; title: string; content: string; indexOnly?: boolean }>
    expect(body.map((row) => row.id)).toEqual([4])
    expect(body[0]).toMatchObject({ title: "Anonymous", content: "", indexOnly: true })
    expect(JSON.stringify(body)).not.toContain("ANONYMOUS_BODY_MUST_NOT_LEAK")

    const selects = documentListSelects()
    expect(selects.length).toBeGreaterThan(0)
    expect(selects.every((sql) => sql.includes('"user_id" is null'))).toBe(true)
    expect(selects.some((sql) => /"content"/.test(sql))).toBe(false)
    expect(selects.every((sql) => /limit/i.test(sql))).toBe(true)
  })

  it("does not PRAGMA documents on the list read", async () => {
    await listDocuments()
    expect(sqlLog.some((sql) => /PRAGMA table_info/i.test(sql))).toBe(false)
  })
})
