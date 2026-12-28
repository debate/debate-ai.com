/**
 * @fileoverview `PUT /api/doc/documents/:id` when two devices edit one file,
 * against a real in-memory SQLite database: the second save goes through, and
 * the text it would have replaced unseen is kept as a file of its own.
 */

import { createClient } from "@libsql/client"
import { eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/libsql"
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { MAX_DOCUMENT_WRITE_ATTEMPTS, writeDocumentContent, type DocumentRow } from "@/lib/api/document-content-write"
import * as schema from "@/lib/database/schema"
import { documents, user } from "@/lib/database/schema"
import { applySchema } from "@/lib/database/__tests__/schema-sql"
import { contentVersion } from "@debate-ai/reason-docs/lib/reason-docs/content-version"

let db: ReturnType<typeof drizzle<typeof schema>>
type AppDb = Parameters<typeof writeDocumentContent>[0]

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getCloudflareContext: () => undefined,
}))
vi.mock("@/lib/auth/session", () => ({
  getUserIdOrUnavailable: async () => "u1",
}))

const { PUT } = await import("@/app/api/doc/documents/[id]/route")

const put = (id: number, body: unknown) =>
  PUT(
    new NextRequest(`https://debate-ai.com/api/doc/documents/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    { params: Promise.resolve({ id: String(id) }) },
  )
const save = (id: number, content: string, ...bases: string[]) =>
  put(id, { content, baseVersions: bases.map(contentVersion) })
const rows = () => db.select().from(documents).orderBy(documents.id)
const row = async (id: number) => (await db.select().from(documents).where(eq(documents.id, id)))[0] as DocumentRow

beforeEach(async () => {
  const client = createClient({ url: ":memory:" })
  await applySchema(client)
  db = drizzle(client, { schema })
  const now = new Date("2026-01-01T00:00:00Z")
  await db.insert(user).values([{ id: "u1", name: "One", email: "u1@example.com", createdAt: now, updatedAt: now }])
  await db.insert(documents).values([
    { id: 1, title: "Aff", userId: "u1", isFolder: true, updatedAt: now },
    { id: 2, title: "1AC", userId: "u1", parentId: 1, author: "One", content: "<p>start</p>", updatedAt: now },
    { id: 3, title: "Shared", userId: null, content: "<p>start</p>", updatedAt: now },
  ])
})

describe("PUT /api/doc/documents/:id from two devices", () => {
  it("keeps the other device's text as a second file beside this one", async () => {
    expect((await save(2, "<p>laptop</p>", "<p>start</p>")).headers.get("x-other-version")).toBeNull()

    const res = await save(2, "<p>phone</p>", "<p>start</p>")
    expect(res.status).toBe(200)
    const body = (await res.json()) as DocumentRow & { otherVersion: DocumentRow }
    expect(body.content).toBe("<p>phone</p>")
    expect(res.headers.get("x-other-version")).toBe(String(body.otherVersion.id))

    expect(await rows()).toHaveLength(4)
    expect(await row(body.otherVersion.id)).toMatchObject({
      title: "1AC (other version)",
      content: "<p>laptop</p>",
      parentId: 1,
      userId: "u1",
      author: "One",
      format: "html",
    })
  })

  it("makes no second file for one device's own saves, a rename elsewhere, or a retry", async () => {
    await save(2, "<p>one</p>", "<p>start</p>")
    await put(2, { title: "1AC v2" })
    await save(2, "<p>two</p>", "<p>one</p>")
    await save(2, "<p>two</p>", "<p>one</p>")
    expect(await rows()).toHaveLength(3)
    expect(await row(2)).toMatchObject({ title: "1AC v2", content: "<p>two</p>" })
  })

  it("gives two saves in one second two versions", async () => {
    await save(2, "<p>one</p>", "<p>start</p>")
    const first = (await row(2)).updatedAt.getTime()
    await save(2, "<p>two</p>", "<p>one</p>")
    expect((await row(2)).updatedAt.getTime()).toBeGreaterThan(first)
  })

  it("saves as before without base versions, and never copies a file with no owner", async () => {
    await put(2, { content: "<p>older client</p>" })
    await save(3, "<p>mine</p>", "<p>something else</p>")
    expect(await rows()).toHaveLength(3)
    expect((await row(2)).content).toBe("<p>older client</p>")
    expect((await row(3)).content).toBe("<p>mine</p>")
  })
})

describe("writeDocumentContent when another write lands first", () => {
  const base = [contentVersion("<p>start</p>")]

  it("reads the row again and keeps the text that landed in between", async () => {
    const stale = await row(2)
    await save(2, "<p>laptop</p>", "<p>start</p>")
    const result = await writeDocumentContent(db as unknown as AppDb, stale, { content: "<p>phone</p>" }, base)
    expect(result).toMatchObject({ status: "saved", otherVersion: { content: "<p>laptop</p>" } })
    expect(await rows()).toHaveLength(4)
  })

  it("removes the copy it made when its write didn't apply, so only one is left", async () => {
    await save(2, "<p>laptop</p>", "<p>start</p>")
    const stale = await row(2)
    await save(2, "<p>laptop, again</p>", "<p>laptop</p>")
    await writeDocumentContent(db as unknown as AppDb, stale, { content: "<p>phone</p>" }, base)
    const copies = (await rows()).filter((r) => r.title.endsWith("(other version)"))
    expect(copies.map((r) => r.content)).toEqual(["<p>laptop, again</p>"])
  })

  it("says so when the file was deleted in between", async () => {
    const stale = await row(2)
    await db.delete(documents).where(eq(documents.id, 2))
    expect(await writeDocumentContent(db as unknown as AppDb, stale, { content: "x" }, base)).toEqual({ status: "removed" })
  })

  it("gives up as busy, writing nothing, when other writes keep landing", async () => {
    const current = await row(2)
    const update = vi.fn(() => ({ set: () => ({ where: () => ({ returning: async () => [] }) }) }))
    const select = () => ({ from: () => ({ where: () => ({ limit: async () => [current] }) }) })
    const result = await writeDocumentContent({ select, update } as unknown as AppDb, current, { content: "x" }, base)
    expect(result).toEqual({ status: "busy" })
    expect(update).toHaveBeenCalledTimes(MAX_DOCUMENT_WRITE_ATTEMPTS)
  })
})
