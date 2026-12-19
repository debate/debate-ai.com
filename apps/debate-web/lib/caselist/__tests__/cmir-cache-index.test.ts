/**
 * @fileoverview CardMirror caselist cache + cites index walk.
 */

import JSZip from "jszip"
import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { applySchema } from "@/lib/database/__tests__/schema-sql"
import { caselistDocuments, debateCards } from "@/lib/database/schema"
import type { CardTextBucket } from "@/lib/search/card-text-store"
import { caselistCmirKey, caselistDocKey } from "@/lib/search/card-text-store"
import { caselistFileKey, ensureCaselistTeamTables, resetCaselistTeamTables } from "../team-caselist-sync"
import {
  getCmirIndexStatus,
  resetCmirIndex,
  resetCmirIndexTables,
  runCmirIndexBatch,
  setCmirIndexPaused,
} from "../cmir-cache-index"

const state = vi.hoisted(() => ({ db: null as unknown, allowed: true, bucket: null as unknown }))

vi.mock("@/lib/database/context", () => ({
  getCloudflareContext: () => undefined,
  getDBFromContext: async () => state.db,
  getCorpusDBFromContext: async () => state.db,
}))
vi.mock("@/lib/admin/debate-card-import", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/admin/debate-card-import")>()
  return {
    ...actual,
    authorizeCardImport: async () => ({ allowed: state.allowed, actor: "admin@x", via: "session" }),
  }
})
vi.mock("@/lib/search/card-text-store", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/search/card-text-store")>()
  return {
    ...actual,
    getCardTextBucket: () => state.bucket,
  }
})
/** Headless OOXML import needs a full Word package; orchestration is what we test. */
vi.mock("@debate-ai/editor/engine", () => ({
  docxToCmir: async () => ({
    bytes: new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0x63, 0x6d, 0x69, 0x72]),
    doc: { textContent: "Warming is real" },
    threadCount: 0,
  }),
}))

const route = await import("@/app/api/admin/caselist-cmir-index/route")

const CARD_HTML = `
<h1>Politics DA</h1>
<h2>Uniqueness</h2>
<h3>1NC</h3>
<h4>Plan drains capital and wrecks the agenda</h4>
<p><strong>Smith 23</strong> (Jane Smith, Senior Fellow at Brookings Institution, "Capital and the Agenda", https://brookings.edu/capital, 3-4-2023)</p>
<p>The plan spends political capital that the agenda needs.</p>
`

async function docxBytes(): Promise<ArrayBuffer> {
  const zip = new JSZip()
  zip.file(
    "word/document.xml",
    `<w:document><w:body><w:p><w:pPr><w:pStyle w:val="Heading4"/></w:pPr><w:r><w:t>Warming is real</w:t></w:r></w:p></w:body></w:document>`,
  )
  return zip.generateAsync({ type: "arraybuffer" })
}

function memoryBucket(): CardTextBucket & {
  objects: Map<string, string | ArrayBuffer | Uint8Array>
} {
  const objects = new Map<string, string | ArrayBuffer | Uint8Array>()
  return {
    objects,
    put: async (key, value) => {
      objects.set(key, value)
    },
    get: async (key) => {
      const value = objects.get(key)
      if (value === undefined) return null
      return {
        text: async () => (typeof value === "string" ? value : new TextDecoder().decode(value)),
        arrayBuffer: async () =>
          typeof value === "string" ? new TextEncoder().encode(value).buffer : (value as ArrayBuffer),
      }
    },
    head: async (key) => (objects.has(key) ? { size: 1 } : null),
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function freshDb() {
  const client = createClient({ url: ":memory:" })
  await applySchema(client)
  return drizzle(client) as any
}

const PATH = "hspolicy26/Westwood/GoLe/Westwood-GoLe-Neg.docx"

beforeEach(() => {
  resetCaselistTeamTables()
  resetCmirIndexTables()
  state.bucket = null
  state.allowed = true
})

describe("runCmirIndexBatch", () => {
  it("caches .cmir in R2 and indexes cards into debate_cards", async () => {
    const db = await freshDb()
    state.db = db
    await ensureCaselistTeamTables(db)
    const bucket = memoryBucket()
    state.bucket = bucket
    const bytes = await docxBytes()
    await bucket.put(caselistFileKey(PATH), bytes)
    await bucket.put(caselistDocKey(101), CARD_HTML)
    await db.insert(caselistDocuments).values({
      id: 101,
      pathHash: "hash101",
      caselistSlug: "hspolicy26",
      caselistLabel: "HS Policy 2026-27",
      school: "Westwood",
      team: "GoLe",
      side: "Neg",
      fileName: "Westwood-GoLe-Neg.docx",
      archivePath: PATH,
      html: "",
      cardCount: 1,
    })

    const result = await runCmirIndexBatch(db, bucket as CardTextBucket, "admin@x")
    expect(result.action).toBe("processed")
    expect(result.status).toBe("indexed")
    expect(result.cmirCached).toBe(true)
    expect(bucket.objects.has(caselistCmirKey(101))).toBe(true)
    expect(result.cardsImported).toBeGreaterThanOrEqual(1)
    const cards = await db.select().from(debateCards)
    expect(cards.length).toBe(result.cardsImported)

    const status = await getCmirIndexStatus(db)
    expect(status.remaining).toBe(0)
    expect(status.indexed).toBe(1)
    expect(status.cached).toBe(1)
  })

  it("records no-file when the original docx is missing from R2", async () => {
    const db = await freshDb()
    state.db = db
    await ensureCaselistTeamTables(db)
    const bucket = memoryBucket()
    await db.insert(caselistDocuments).values({
      id: 102,
      pathHash: "hash102",
      caselistSlug: "hspolicy26",
      caselistLabel: "HS Policy 2026-27",
      school: "Westwood",
      team: "GoLe",
      side: "Neg",
      fileName: "missing.docx",
      archivePath: "hspolicy26/Westwood/GoLe/missing.docx",
      html: "",
      cardCount: 0,
    })

    const result = await runCmirIndexBatch(db, bucket as CardTextBucket, "admin@x")
    expect(result.status).toBe("no-file")
    expect(result.cmirCached).toBe(false)
    expect((await getCmirIndexStatus(db)).remaining).toBe(0)
  })

  it("respects pause and reset", async () => {
    const db = await freshDb()
    state.db = db
    await ensureCaselistTeamTables(db)
    const bucket = memoryBucket()
    await db.insert(caselistDocuments).values({
      id: 103,
      pathHash: "hash103",
      caselistSlug: "hspolicy26",
      caselistLabel: "HS Policy 2026-27",
      school: "Westwood",
      team: "GoLe",
      side: "Aff",
      fileName: "aff.docx",
      archivePath: "hspolicy26/Westwood/GoLe/aff.docx",
      html: "",
      cardCount: 0,
    })
    await setCmirIndexPaused(db, true)
    expect((await runCmirIndexBatch(db, bucket as CardTextBucket, "admin@x")).action).toBe("paused")
    await resetCmirIndex(db, { clearResults: true })
    expect((await getCmirIndexStatus(db)).paused).toBe(false)
    expect((await getCmirIndexStatus(db)).cursor).toBe(0)
  })
})

describe("POST /api/admin/caselist-cmir-index", () => {
  const post = (body: unknown) =>
    route.POST(
      new Request("https://debate-ai.com/api/admin/caselist-cmir-index", {
        method: "POST",
        body: typeof body === "string" ? body : JSON.stringify(body),
      }) as never,
    )

  it("batches through the admin route when R2 is bound", async () => {
    const db = await freshDb()
    state.db = db
    await ensureCaselistTeamTables(db)
    const bucket = memoryBucket()
    state.bucket = bucket
    await bucket.put(caselistFileKey(PATH), await docxBytes())
    await bucket.put(caselistDocKey(201), CARD_HTML)
    await db.insert(caselistDocuments).values({
      id: 201,
      pathHash: "hash201",
      caselistSlug: "hspolicy26",
      caselistLabel: "HS Policy 2026-27",
      school: "Westwood",
      team: "GoLe",
      side: "Neg",
      fileName: "Westwood-GoLe-Neg.docx",
      archivePath: PATH,
      html: "",
      cardCount: 1,
    })

    const batch = await (await post({ action: "batch" })).json()
    expect(batch.action).toBe("processed")
    expect(batch.cmirCached).toBe(true)
    expect(batch.cardsImported).toBeGreaterThanOrEqual(1)

    const done = await (await post({ action: "batch" })).json()
    expect(done.action).toBe("done")
  })

  it("rejects batch without the CARD_TEXT bucket", async () => {
    const db = await freshDb()
    state.db = db
    state.bucket = null
    const res = await post({ action: "batch" })
    expect(res.status).toBe(503)
  })
})
