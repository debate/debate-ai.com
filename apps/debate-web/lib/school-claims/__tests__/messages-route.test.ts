/**
 * @fileoverview `/api/schools/[slug]/messages` against a real SQLite database:
 * auth, coach-only reads, and visitor sends.
 */

import { drizzle } from "drizzle-orm/libsql"
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

import * as schema from "@/lib/database/schema"
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql"
import { resetEnsuredSchoolMessageTables } from "@/lib/school-claims/ensure-message-tables"

const SLUG = "strake-jesuit-college-preparatory-tx"

let db: ReturnType<typeof drizzle<typeof schema>>
let me: string | null = "visitor"
let staff = false

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
}))
vi.mock("@/lib/auth/session", () => ({
  getSessionOrUnavailable: async () =>
    me
      ? {
          user: { id: me, name: me === "coach" ? "Coach Kim" : "Visitor", email: `${me}@example.com` },
          session: {},
        }
      : null,
}))
vi.mock("@/lib/auth/admin", () => ({
  isAdminEmail: () => staff,
  getModeratorRole: async () => null,
}))

const { GET, POST } = await import("@/app/api/schools/[slug]/messages/route")

const base = (slug: string) => `https://debate-ai.com/api/schools/${slug}/messages`
const ctx = (slug: string) => ({ params: Promise.resolve({ slug }) })
const list = (slug: string, markRead = false) =>
  GET(new NextRequest(`${base(slug)}${markRead ? "?markRead=1" : ""}`), ctx(slug))
const send = (slug: string, body: unknown) =>
  POST(
    new NextRequest(base(slug), {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    ctx(slug),
  )

beforeEach(async () => {
  me = "visitor"
  staff = false
  resetEnsuredSchoolMessageTables()
  const client = await freshSchemaClient()
  await client.execute("PRAGMA foreign_keys = ON")
  db = drizzle(client, { schema })
  const now = new Date()
  await db.insert(schema.user).values([
    { id: "visitor", name: "Visitor", email: "visitor@example.com", createdAt: now, updatedAt: now },
    { id: "coach", name: "Coach Kim", email: "coach@example.com", createdAt: now, updatedAt: now },
  ])
  await db.insert(schema.schoolClaims).values({
    id: "claim-1",
    userId: "coach",
    schoolSlug: SLUG,
    schoolName: "Strake Jesuit College Preparatory",
    isNewSchool: false,
    role: "coach",
    schoolEmail: null,
    emailVerified: false,
    explanation: "I coach the team.",
    status: "approved",
    createdAt: now,
  })
})

describe("POST /api/schools/[slug]/messages", () => {
  it("requires sign-in", async () => {
    me = null
    expect((await send(SLUG, { body: "hi" })).status).toBe(401)
  })

  it("refuses an empty body and accepts a message from a visitor", async () => {
    expect((await send(SLUG, { body: "   " })).status).toBe(400)
    const res = await send(SLUG, { body: "Looking for a practice round." })
    expect(res.status).toBe(201)
    const json = await res.json()
    expect(json.message.body).toBe("Looking for a practice round.")
    expect(json.message.senderName).toBe("Visitor")
  })
})

describe("GET /api/schools/[slug]/messages", () => {
  it("refuses non-owners", async () => {
    await send(SLUG, { body: "hello coaches" })
    expect((await list(SLUG)).status).toBe(403)
  })

  it("lists messages for the claiming coach and marks them read", async () => {
    await send(SLUG, { body: "hello coaches" })
    me = "coach"
    const res = await list(SLUG, true)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.messages).toHaveLength(1)
    expect(json.messages[0].body).toBe("hello coaches")
    expect(json.messages[0].senderName).toBe("Visitor")
    expect(json.messages[0].readAt).not.toBeNull()
  })
})
