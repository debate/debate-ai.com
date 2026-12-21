/**
 * @fileoverview The REASON file routes when the session lookup itself fails
 * (better-auth's "Failed to get session" — usually D1 overloaded), against a
 * real in-memory SQLite database.
 *
 * Before, `/api/doc/documents/[id]` read that as signed out: the owner got 403
 * on their own file, and the sidebar's save queue treats 403 as a refusal and
 * drops the edit (`isRefusal`). `POST /api/doc/documents` read it as signed out
 * too and created a signed-in user's new file as an anonymous row. Each now
 * answers `503 busy`, writes nothing, and the queue keeps the edit to retry.
 */

import { createClient } from "@libsql/client"
import { eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/libsql"
import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import * as schema from "@/lib/database/schema"
import { documents, user } from "@/lib/database/schema"
import { applySchema } from "@/lib/database/__tests__/schema-sql"
import { isRefusal } from "@debate-ai/reason-docs/lib/reason-docs/save-queue"

let db: ReturnType<typeof drizzle<typeof schema>>
const session = vi.hoisted(() => ({ userId: "u1" as string | null, down: false }))

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getCloudflareContext: () => undefined,
}))
vi.mock("@/lib/auth/session", () => {
  const unavailable = () => Object.assign(new Error("Could not look up the session"), { name: "SessionUnavailableError" })
  const current = () => (session.userId ? { user: { id: session.userId, name: "One" } } : null)
  return {
    // The forgiving lookups read a failure as signed out — what these routes
    // used to call, kept here so a regression back to them shows up as a 403.
    getUserId: async () => (session.down ? null : session.userId),
    getSession: async () => (session.down ? null : current()),
    getUserIdOrUnavailable: async () => {
      if (session.down) throw unavailable()
      return session.userId
    },
    getSessionOrUnavailable: async () => {
      if (session.down) throw unavailable()
      return current()
    },
  }
})

const collection = await import("@/app/api/doc/documents/route")
const single = await import("@/app/api/doc/documents/[id]/route")
const metadata = await import("@/app/api/doc/documents/[id]/metadata/route")

const request = (method: string, body?: unknown) =>
  new NextRequest("https://debate-ai.com/api/doc/documents/1", {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
  })
const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) })
const row = async (id: number) => (await db.select().from(documents).where(eq(documents.id, id)))[0]

beforeEach(async () => {
  const client = createClient({ url: ":memory:" })
  await applySchema(client)
  db = drizzle(client, { schema })
  const now = new Date("2026-01-01T00:00:00Z")
  await db.insert(user).values([{ id: "u1", name: "One", email: "u1@example.com", createdAt: now, updatedAt: now }])
  await db.insert(documents).values([{ id: 1, title: "1AC", content: "<p>old</p>", userId: "u1" }])
  session.userId = "u1"
  session.down = false
  vi.spyOn(console, "warn").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("/api/doc/documents/[id] when the session lookup fails", () => {
  it("answers a retryable 503 to a save on the owner's own file, and writes nothing", async () => {
    session.down = true
    const res = await single.PUT(request("PUT", { content: "<p>new</p>" }), params(1))
    expect(res.status).toBe(503)
    expect(res.headers.get("Retry-After")).toBeTruthy()
    expect(await res.json()).toMatchObject({ busy: true })
    // The save queue keeps (and retries) a 503; a 403 here would drop the edit.
    expect(isRefusal(res.status)).toBe(false)
    expect((await row(1))?.content).toBe("<p>old</p>")
  })

  it("saves the same edit once the lookup is back", async () => {
    session.down = true
    expect((await single.PUT(request("PUT", { content: "<p>new</p>" }), params(1))).status).toBe(503)
    session.down = false
    expect((await single.PUT(request("PUT", { content: "<p>new</p>" }), params(1))).status).toBe(200)
    expect((await row(1))?.content).toBe("<p>new</p>")
  })

  it("answers 503 to opening the file, not 403", async () => {
    session.down = true
    expect((await single.GET(request("GET"), params(1))).status).toBe(503)
  })

  it("answers 503 to deleting the file, and keeps it", async () => {
    session.down = true
    expect((await single.DELETE(request("DELETE"), params(1))).status).toBe(503)
    expect(await row(1)).toBeDefined()
  })

  it("still refuses someone else's file with 403 when the lookup works", async () => {
    session.userId = "u2"
    const res = await single.PUT(request("PUT", { content: "<p>theirs</p>" }), params(1))
    expect(res.status).toBe(403)
    expect(isRefusal(res.status)).toBe(true)
    expect((await row(1))?.content).toBe("<p>old</p>")
  })
})

describe("POST /api/doc/documents when the session lookup fails", () => {
  it("answers 503 and creates no row — above all no anonymous one", async () => {
    session.down = true
    const res = await collection.POST(
      new NextRequest("https://debate-ai.com/api/doc/documents", {
        method: "POST",
        body: JSON.stringify({ title: "2NR", content: "<p>mine</p>" }),
        headers: { "content-type": "application/json" },
      }),
    )
    expect(res.status).toBe(503)
    const rows = await db.select().from(documents)
    expect(rows.map((r) => r.id)).toEqual([1])
  })

  it("creates the file in the account once the lookup is back", async () => {
    const res = await collection.POST(
      new NextRequest("https://debate-ai.com/api/doc/documents", {
        method: "POST",
        body: JSON.stringify({ title: "2NR", content: "<p>mine</p>" }),
        headers: { "content-type": "application/json" },
      }),
    )
    expect(res.status).toBe(201)
    const created = (await res.json()) as { id: number; userId: string | null; author: string | null }
    expect(created.userId).toBe("u1")
    expect(created.author).toBe("One")
  })
})

describe("/api/doc/documents/[id]/metadata when the session lookup fails", () => {
  it("answers 503 to reading or saving the owner's file details", async () => {
    session.down = true
    expect((await metadata.GET(request("GET"), params(1))).status).toBe(503)
    expect((await metadata.PUT(request("PUT", { author: "One" }), params(1))).status).toBe(503)
  })
})
