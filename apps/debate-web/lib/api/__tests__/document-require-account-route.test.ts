/**
 * @fileoverview `POST /api/doc/documents` with `requireAccount: true` (sent by
 * the round workspace's **Open flow as doc**): signed out it answers 401 and
 * writes nothing, rather than dropping the flow into the shared signed-out
 * file pool; signed in it saves an HTML file owned by the user. Without the
 * flag a signed-out POST still creates an anonymous file, as before.
 */

import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

import * as schema from "@/lib/database/schema"
import { documents, user } from "@/lib/database/schema"
import { applySchema } from "@/lib/database/__tests__/schema-sql"

let db: ReturnType<typeof drizzle<typeof schema>>
const session = vi.hoisted(() => ({ userId: null as string | null }))

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getCloudflareContext: () => undefined,
}))
vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => session.userId,
  getUserIdOrUnavailable: async () => session.userId,
  getSession: async () => (session.userId ? { user: { id: session.userId, name: "One" } } : null),
  getSessionOrUnavailable: async () => (session.userId ? { user: { id: session.userId, name: "One" } } : null),
}))

const collection = await import("@/app/api/doc/documents/route")

const post = (body: unknown) =>
  collection.POST(
    new NextRequest("https://debate-ai.com/api/doc/documents", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    }),
  )
const flowDoc = {
  title: "1AC flow",
  content: '<h1 class="pmd-pocket">1AC</h1><p>Hi</p>',
  format: "html",
  requireAccount: true,
}

beforeEach(async () => {
  const client = createClient({ url: ":memory:" })
  await applySchema(client)
  db = drizzle(client, { schema })
  const now = new Date("2026-01-01T00:00:00Z")
  await db.insert(user).values([{ id: "u1", name: "One", email: "u1@example.com", createdAt: now, updatedAt: now }])
  session.userId = null
})

describe("POST /api/doc/documents with requireAccount", () => {
  it("answers 401 and writes nothing when signed out", async () => {
    const res = await post(flowDoc)
    expect(res.status).toBe(401)
    expect(((await res.json()) as { error: string }).error).toMatch(/sign in/i)
    expect(await db.select().from(documents)).toHaveLength(0)
  })

  it("saves the file to the signed-in user's files", async () => {
    session.userId = "u1"
    const res = await post(flowDoc)
    expect(res.status).toBeLessThan(300)
    const { id } = (await res.json()) as { id: number }
    expect(typeof id).toBe("number")
    const rows = await db.select().from(documents)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id, title: "1AC flow", userId: "u1", format: "html" })
  })

  it("ignores a requireAccount that isn't literally true", async () => {
    const res = await post({ ...flowDoc, requireAccount: "yes" })
    expect(res.status).toBeLessThan(300)
    const rows = await db.select().from(documents)
    expect(rows).toHaveLength(1)
    expect(rows[0].userId).toBeNull()
  })
})
