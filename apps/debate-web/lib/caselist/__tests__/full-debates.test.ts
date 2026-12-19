/**
 * @fileoverview Full-debate listing and card import from stored team docs.
 */

import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { applySchema } from "@/lib/database/__tests__/schema-sql"
import { caselistDocuments, caselistTeamPages, caselistTeamRounds, debateCards } from "@/lib/database/schema"
import {
  isOpenFullDebate,
  isStoredFullDebate,
  listAllOpenFullDebates,
  listFullDebates,
  listLatestStoredFullDebates,
} from "../full-debates"
import { importCardsFromCaselistDocuments } from "../import-debate-cards"
import { ensureCaselistTeamTables, resetCaselistTeamTables } from "../team-caselist-sync"
import type { CardTextBucket } from "@/lib/search/card-text-store"

const state = vi.hoisted(() => ({ db: null as unknown, allowed: true, client: null as unknown }))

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
vi.mock("@/lib/caselist/team-caselist", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/caselist/team-caselist")>()),
  openCaselistClient: async () => state.client,
}))
vi.mock("@/lib/search/card-text-store", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/search/card-text-store")>()
  return {
    ...actual,
    getCardTextBucket: () => null,
  }
})

const route = await import("@/app/api/admin/caselist-team-sync/route")

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function freshDb() {
  const client = createClient({ url: ":memory:" })
  await applySchema(client)
  return drizzle(client) as any
}

let roundId = 0

function page(school: string, team: string, debaters: string[], over: Record<string, unknown> = {}) {
  const slug = (over.caselistSlug as string) ?? "hspolicy26"
  return {
    id: `${slug}/${school.replace(/\s/g, "")}/${team}`,
    caselistSlug: slug,
    caselistLabel: "HS Policy 2026-27",
    event: "cx",
    level: "hs",
    year: 2026,
    schoolName: school.replace(/\s/g, ""),
    schoolDisplayName: school,
    teamName: team,
    teamDisplayName: `${school} ${team}`,
    debaters: JSON.stringify(debaters),
    debatersKey: debaters.join("|").toLowerCase(),
    lookupKey: "",
    pageUrl: `https://opencaselist.com/${slug}/${school.replace(/\s/g, "")}/${team}`,
    ...over,
  }
}

function round(pageId: string, side: string, tournament: string, no: string, opponent: string | null, over: Record<string, unknown> = {}) {
  roundId += 1
  return {
    roundId,
    pageId,
    side,
    tournament,
    round: no,
    opponent,
    judge: "Judge",
    report: `report ${roundId}`,
    opensource: null,
    createdAt: `2026-11-${String(10 + (roundId % 18)).padStart(2, "0")}`,
    ...over,
  }
}

const CARD_HTML = `
<h1>Politics DA</h1>
<h2>Uniqueness</h2>
<h3>1NC</h3>
<h4>Plan drains capital and wrecks the agenda</h4>
<p><strong>Smith 23</strong> (Jane Smith, Senior Fellow at Brookings Institution, "Capital and the Agenda", https://brookings.edu/capital, 3-4-2023)</p>
<p>The president has limited capital and every fight <b>drains the agenda</b> further.</p>
<p></p>
<h4>Second card tag here</h4>
<p><strong>Doe 21</strong> (John Doe, Reuters, "Another Piece", 2021)</p>
<p>Body text for the second card goes here and is reasonably long.</p>
`

function memoryBucket(): CardTextBucket & { objects: Map<string, string> } {
  const objects = new Map<string, string>()
  return {
    objects,
    async put(key, value) {
      objects.set(key, typeof value === "string" ? value : new TextDecoder().decode(value as ArrayBuffer))
    },
    async get(key) {
      const value = objects.get(key)
      return value === undefined ? null : { text: async () => value }
    },
  }
}

const payton = page("Walter Payton", "BeRo", ["Beck", "Rosen"])
const westwood = page("Westwood", "GoLe", ["Gonzalez", "Lee"])

beforeEach(() => {
  resetCaselistTeamTables()
  roundId = 0
  state.allowed = true
  state.client = null
})

describe("listFullDebates", () => {
  it("lists each paired debate once with document card counts", async () => {
    const db = await freshDb()
    state.db = db
    await ensureCaselistTeamTables(db)
    await db.insert(caselistTeamPages).values([payton, westwood])
    const affPath = "hspolicy26/WalterPayton/BeRo/aff.docx"
    const negPath = "hspolicy26/Westwood/GoLe/neg.docx"
    await db.insert(caselistDocuments).values([
      {
        id: 101,
        pathHash: "a",
        caselistSlug: "hspolicy26",
        caselistLabel: "HS Policy 2026-27",
        school: "WalterPayton",
        team: "BeRo",
        side: "Aff",
        fileName: "aff.docx",
        archivePath: affPath,
        html: "",
        cardCount: 4,
      },
      {
        id: 102,
        pathHash: "b",
        caselistSlug: "hspolicy26",
        caselistLabel: "HS Policy 2026-27",
        school: "Westwood",
        team: "GoLe",
        side: "Neg",
        fileName: "neg.docx",
        archivePath: negPath,
        html: "",
        cardCount: 7,
      },
    ])
    await db.insert(caselistTeamRounds).values([
      round(payton.id, "A", "Glenbrooks", "1", "Westwood GL", { opensource: affPath, documentId: 101 }),
      round(westwood.id, "N", "Glenbrooks", "1", "Walter Payton BR", { opensource: negPath, documentId: 102 }),
    ])

    const listed = await listFullDebates(db, "hspolicy26")
    expect(listed?.debates).toHaveLength(1)
    expect(listed?.debates[0]).toMatchObject({
      tournament: "Glenbrooks",
      round: "1",
      aff: { school: "Walter Payton", cardCount: 4, stored: true },
      neg: { school: "Westwood", cardCount: 7, stored: true },
      importableDocumentIds: [101, 102],
      pendingFiles: [],
    })
  })

  it("marks missing opensource files as pending", async () => {
    const db = await freshDb()
    state.db = db
    await ensureCaselistTeamTables(db)
    await db.insert(caselistTeamPages).values([payton, westwood])
    await db.insert(caselistTeamRounds).values([
      round(payton.id, "A", "Glenbrooks", "1", "Westwood GL", {
        opensource: "hspolicy26/WalterPayton/BeRo/aff.docx",
        documentId: null,
      }),
      round(westwood.id, "N", "Glenbrooks", "1", "Walter Payton BR", {
        opensource: "hspolicy26/Westwood/GoLe/neg.docx",
        documentId: null,
      }),
    ])
    const listed = await listFullDebates(db, "hspolicy26")
    expect(listed?.debates[0].pendingFiles).toHaveLength(2)
    expect(listed?.debates[0].importableDocumentIds).toEqual([])
    expect(isOpenFullDebate(listed!.debates[0])).toBe(true)
    expect(isStoredFullDebate(listed!.debates[0])).toBe(false)
  })

  it("requires both Aff and Neg speech docs by default", async () => {
    const db = await freshDb()
    state.db = db
    await ensureCaselistTeamTables(db)
    await db.insert(caselistTeamPages).values([payton, westwood])
    await db.insert(caselistTeamRounds).values([
      round(payton.id, "A", "Glenbrooks", "1", "Westwood GL"),
      round(westwood.id, "N", "Glenbrooks", "1", "Walter Payton BR"),
    ])
    expect((await listFullDebates(db, "hspolicy26"))?.debates).toHaveLength(0)
    const paired = await listFullDebates(db, "hspolicy26", { requireSpeechDocs: false })
    expect(paired?.debates).toHaveLength(1)
    expect(isOpenFullDebate(paired!.debates[0])).toBe(false)
  })

  it("finds open full debates across caselists and stored ones for the homepage", async () => {
    const db = await freshDb()
    state.db = db
    await ensureCaselistTeamTables(db)
    await db.insert(caselistTeamPages).values([payton, westwood])
    const affPath = "hspolicy26/WalterPayton/BeRo/aff.docx"
    const negPath = "hspolicy26/Westwood/GoLe/neg.docx"
    await db.insert(caselistDocuments).values([
      {
        id: 201,
        pathHash: "stored-a",
        caselistSlug: "hspolicy26",
        caselistLabel: "HS Policy 2026-27",
        school: "WalterPayton",
        team: "BeRo",
        side: "Aff",
        fileName: "aff.docx",
        archivePath: affPath,
        html: "",
        cardCount: 2,
      },
      {
        id: 202,
        pathHash: "stored-b",
        caselistSlug: "hspolicy26",
        caselistLabel: "HS Policy 2026-27",
        school: "Westwood",
        team: "GoLe",
        side: "Neg",
        fileName: "neg.docx",
        archivePath: negPath,
        html: "",
        cardCount: 3,
      },
    ])
    await db.insert(caselistTeamRounds).values([
      round(payton.id, "A", "Glenbrooks", "1", "Westwood GL", { opensource: affPath, documentId: 201 }),
      round(westwood.id, "N", "Glenbrooks", "1", "Walter Payton BR", { opensource: negPath, documentId: 202 }),
    ])
    const open = await listAllOpenFullDebates(db)
    expect(open.scannedCaselists).toBe(1)
    expect(open.debates).toHaveLength(1)
    const latest = await listLatestStoredFullDebates(db, { limit: 5 })
    expect(latest).toHaveLength(1)
    expect(isStoredFullDebate(latest[0])).toBe(true)
  })
})

describe("importCardsFromCaselistDocuments", () => {
  it("parses stored HTML and upserts debate_cards", async () => {
    const db = await freshDb()
    state.db = db
    await ensureCaselistTeamTables(db)
    const path = "hspolicy26/Westwood/GoLe/Westwood-GoLe-Neg.docx"
    await db.insert(caselistDocuments).values({
      id: 55,
      pathHash: "hash55",
      caselistSlug: "hspolicy26",
      caselistLabel: "HS Policy 2026-27",
      school: "Westwood",
      team: "GoLe",
      side: "Neg",
      fileName: "Westwood-GoLe-Neg.docx",
      archivePath: path,
      html: CARD_HTML,
      cardCount: 2,
    })

    const result = await importCardsFromCaselistDocuments(db, null, [55], "admin@x")
    expect(result.imported).toBeGreaterThanOrEqual(1)
    expect(result.documents[0]).toMatchObject({ documentId: 55, status: "imported" })
    const cards = await db.select().from(debateCards)
    expect(cards.length).toBe(result.imported)
  })

  it("reads HTML from the CARD_TEXT bucket when the D1 column is empty", async () => {
    const db = await freshDb()
    state.db = db
    await ensureCaselistTeamTables(db)
    const bucket = memoryBucket()
    await bucket.put("caselist-docs/56.html", CARD_HTML)
    await db.insert(caselistDocuments).values({
      id: 56,
      pathHash: "hash56",
      caselistSlug: "hspolicy26",
      caselistLabel: "HS Policy 2026-27",
      school: "Westwood",
      team: "GoLe",
      side: "Neg",
      fileName: "neg.docx",
      archivePath: "hspolicy26/Westwood/GoLe/neg.docx",
      html: "",
      cardCount: 2,
    })

    const result = await importCardsFromCaselistDocuments(db, bucket, [56], "admin@x")
    expect(result.documents[0].status).toBe("imported")
    expect(result.imported).toBeGreaterThanOrEqual(1)
  })
})

describe("POST full-debates / import-cards", () => {
  const post = (body: unknown) =>
    route.POST(
      new Request("https://debate-ai.com/api/admin/caselist-team-sync", {
        method: "POST",
        body: typeof body === "string" ? body : JSON.stringify(body),
      }) as never,
    )

  it("lists full debates without an openCaselist session", async () => {
    const db = await freshDb()
    state.db = db
    await ensureCaselistTeamTables(db)
    await db.insert(caselistTeamPages).values([payton, westwood])
    await db.insert(caselistTeamRounds).values([
      round(payton.id, "A", "Glenbrooks", "1", "Westwood GL", {
        opensource: "hspolicy26/WalterPayton/BeRo/aff.docx",
      }),
      round(westwood.id, "N", "Glenbrooks", "1", "Walter Payton BR", {
        opensource: "hspolicy26/Westwood/GoLe/neg.docx",
      }),
    ])
    const list = await (await post({ action: "full-debates" })).json()
    expect(list.caselists[0].slug).toBe("hspolicy26")
    const detail = await (await post({ action: "full-debates", caselist: "hspolicy26" })).json()
    expect(detail.debates).toHaveLength(1)
    const allOpen = await (await post({ action: "full-debates", openAll: true })).json()
    expect(allOpen.debates).toHaveLength(1)
    expect(allOpen.scannedCaselists).toBe(1)
  })

  it("imports cards from document ids", async () => {
    const db = await freshDb()
    state.db = db
    await ensureCaselistTeamTables(db)
    await db.insert(caselistDocuments).values({
      id: 70,
      pathHash: "hash70",
      caselistSlug: "hspolicy26",
      caselistLabel: "HS Policy 2026-27",
      school: "Westwood",
      team: "GoLe",
      side: "Neg",
      fileName: "neg.docx",
      archivePath: "hspolicy26/Westwood/GoLe/neg.docx",
      html: CARD_HTML,
      cardCount: 2,
    })
    const res = await post({ action: "import-cards", documentIds: [70] })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.imported).toBeGreaterThanOrEqual(1)
  })
})
