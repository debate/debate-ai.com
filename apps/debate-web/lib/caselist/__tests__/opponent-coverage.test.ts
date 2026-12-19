/**
 * @fileoverview Pairing a round with the other side, as an HS Policy team page
 * writes it (`Westwood GL`, `Georgetown Day MX`), the profile's per-round
 * status, and the admin coverage / backfill plan over a whole caselist.
 */

import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

const state = vi.hoisted(() => ({ db: null as unknown, allowed: true, client: null as unknown }))

vi.mock("@/lib/database/context", () => ({
  getCloudflareContext: () => undefined,
  getDBFromContext: async () => state.db,
  getCorpusDBFromContext: async () => state.db,
}))
vi.mock("@/lib/admin/debate-card-import", () => ({
  authorizeCardImport: async () => ({ allowed: state.allowed, actor: "admin@x" }),
}))
vi.mock("@/lib/caselist/team-caselist", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/caselist/team-caselist")>()),
  openCaselistClient: async () => state.client,
}))

import { caselistTeamPages, caselistTeamRounds } from "@/lib/database/schema"
import {
  caselistOpponentCoverage,
  COVERAGE_SAMPLE,
  datasetForCaselist,
  listCoverageCaselists,
  pairAllRounds,
  planCaselistOpponentSync,
} from "../opponent-coverage"
import { findPairedRounds, pairRound, shapeOpponentRound } from "../opponent-match"
import { ensureCaselistTeamTables, readStoredTeamCaselist, resetCaselistTeamTables } from "../team-caselist-sync"

const route = await import("@/app/api/admin/caselist-team-sync/route")

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const freshDb = () => drizzle(createClient({ url: ":memory:" })) as any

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

const payton = page("Walter Payton", "BeRo", ["Beck", "Rosen"])
const westwood = page("Westwood", "GoLe", ["Gonzalez", "Lee"])
const gdsMx = page("Georgetown Day", "MaXu", ["Marks", "Xu"])
const pages = [payton, westwood, gdsMx]

async function seed(rounds: ReturnType<typeof round>[], extraPages: ReturnType<typeof page>[] = pages) {
  const db = freshDb()
  state.db = db
  await ensureCaselistTeamTables(db)
  await db.insert(caselistTeamPages).values(extraPages)
  if (rounds.length) await db.insert(caselistTeamRounds).values(rounds)
  return db
}

beforeEach(() => {
  resetCaselistTeamTables()
  roundId = 0
  state.allowed = true
  state.client = null
})

describe("pairing as a team page writes its opponents", () => {
  it("pairs 'Westwood GL' and 'Georgetown Day MX' with the opposite side, across tournament spellings", async () => {
    const rounds = [
      round(payton.id, "A", "Glenbrooks", "1", "Westwood GL"),
      round(westwood.id, "N", "The Glenbrooks Invitational 2026", "1", "Walter Payton BR"),
      round(payton.id, "N", "Berkeley", "4", "Georgetown Day MX"),
      round(gdsMx.id, "A", "Berkeley Invitational", "4", "Payton Beck Rosen"),
    ]
    const db = await seed(rounds)
    const paired = pairAllRounds(pages as never, rounds as never)
    expect(paired.get(1)?.round.roundId).toBe(2)
    expect(paired.get(1)?.matchedBy).toBe("both")
    expect(paired.get(3)?.page.teamName).toBe("MaXu")
    expect(paired.get(2)?.page.teamName).toBe("BeRo")

    const stored = await findPairedRounds(db, pages as never, rounds as never)
    expect([...stored.keys()].sort()).toEqual([1, 2, 3, 4])
  })

  it("does not pair the same side, another round number or another tournament", () => {
    const own = round(payton.id, "A", "Glenbrooks", "1", "Westwood GL")
    const candidates = [
      { round: round(westwood.id, "A", "Glenbrooks", "1", "Walter Payton BR"), page: westwood },
      { round: round(westwood.id, "N", "Glenbrooks", "2", "Walter Payton BR"), page: westwood },
      { round: round(westwood.id, "N", "Berkeley", "1", "Walter Payton BR"), page: westwood },
    ]
    expect(pairRound({ round: own as never, page: payton as never }, candidates as never)).toBeNull()
  })

  it("records whose entry named the other team", () => {
    const own = round(payton.id, "A", "Glenbrooks", "1", "Westwood GL")
    const theirs = { round: round(westwood.id, "N", "Glenbrooks", "1", "Somebody Else"), page: westwood }
    expect(pairRound({ round: own as never, page: payton as never }, [theirs as never])?.matchedBy).toBe("ours")
    const named = { round: round(westwood.id, "N", "Glenbrooks", "1", "Walter Payton BR"), page: westwood }
    const unnamed = { ...own, opponent: "Nobody" }
    expect(pairRound({ round: unnamed as never, page: payton as never }, [named as never])?.matchedBy).toBe("theirs")
  })

  it("shapes the opponent's side with their judge and how they named us", () => {
    const own = round(payton.id, "A", "Glenbrooks", "1", "Westwood GL")
    const theirs = round(westwood.id, "N", "Glenbrooks", "1", "Walter Payton BR", {
      opensource: "hspolicy26/Westwood/GoLe/Westwood-GoLe-Neg-Glenbrooks-Round-1.docx",
      documentId: 7,
    })
    const pair = pairRound({ round: own as never, page: payton as never }, [{ round: theirs as never, page: westwood as never }])!
    const shaped = shapeOpponentRound(pair, (path) => `/text?path=${path}`, () => true)
    expect(shaped).toMatchObject({
      team: "Westwood GoLe",
      judge: "Judge",
      namedUs: "Walter Payton BR",
      matchedBy: "both",
      sideLabel: "Neg",
      file: { stored: true },
    })
  })
})

describe("the profile's per-round opponent status", () => {
  it("marks each round paired, missing or none", async () => {
    const rounds = [
      round(payton.id, "A", "Glenbrooks", "1", "Westwood GL"),
      round(westwood.id, "N", "Glenbrooks", "1", "Walter Payton BR"),
      round(payton.id, "N", "Glenbrooks", "2", "Nowhere HS AB"),
      round(payton.id, "A", "Glenbrooks", "3", null),
    ]
    const db = await seed(rounds)
    const payload = await readStoredTeamCaselist(db, { dataset: "hscx", school: "Walter Payton", team: "Beck & Rosen" })
    const statuses = Object.fromEntries(payload!.rounds.map((entry) => [entry.round, entry.opponentStatus]))
    expect(statuses).toEqual({ "1": "paired", "2": "missing", "3": "none" })
    const paired = payload!.rounds.find((entry) => entry.round === "1")
    expect(paired?.opponentRound).toMatchObject({ team: "Westwood GoLe", namedUs: "Walter Payton BR" })
  })
})

describe("coverage over a caselist", () => {
  it("counts paired, unpaired and opponent-less rounds, and the full debates", async () => {
    const rounds = [
      round(payton.id, "A", "Glenbrooks", "1", "Westwood GL"),
      round(westwood.id, "N", "Glenbrooks", "1", "Walter Payton BR"),
      round(payton.id, "N", "Glenbrooks", "2", "Nowhere HS AB"),
      round(payton.id, "A", "Glenbrooks", "3", null),
      round(gdsMx.id, "A", "Berkeley", "2", "Westwood GL"),
    ]
    const db = await seed(rounds)
    const coverage = await caselistOpponentCoverage(db, "hspolicy26")
    expect(coverage).toMatchObject({
      slug: "hspolicy26",
      dataset: "hscx",
      pages: 3,
      rounds: 5,
      withOpponent: 4,
      noOpponent: 1,
      paired: 2,
      unpaired: 2,
      fullDebates: 1,
    })
    expect(coverage!.unmatched.map((entry) => entry.opponent).sort()).toEqual(["Nowhere HS AB", "Westwood GL"])
    expect(coverage!.unmatched[0]).toMatchObject({ school: expect.any(String), tournament: expect.any(String) })
    expect(await caselistOpponentCoverage(db, "nope26")).toBeNull()
  })

  it("lists the unpaired rounds as the backfill plan, newest first", async () => {
    const rounds = [
      round(payton.id, "A", "Glenbrooks", "1", "Westwood GL", { createdAt: "2026-11-01" }),
      round(payton.id, "N", "Berkeley", "2", "Nowhere HS AB", { createdAt: "2026-11-20" }),
      round(payton.id, "N", "Berkeley", "3", "Elsewhere AC", { createdAt: "2026-11-25" }),
    ]
    const db = await seed(rounds)
    expect(await planCaselistOpponentSync(db, "hspolicy26")).toEqual([3, 2, 1])
  })

  it("caps the examples it lists", async () => {
    const rounds = Array.from({ length: COVERAGE_SAMPLE + 5 }, (_, index) => round(payton.id, "A", "Glenbrooks", String(index + 1), "Nowhere HS AB"))
    const db = await seed(rounds)
    const coverage = await caselistOpponentCoverage(db, "hspolicy26")
    expect(coverage!.unpaired).toBe(COVERAGE_SAMPLE + 5)
    expect(coverage!.unmatched).toHaveLength(COVERAGE_SAMPLE)
  })

  it("reads a caselist in more than one page of rounds", async () => {
    const lonely = Array.from({ length: 2100 }, (_, index) => round(payton.id, "A", "Glenbrooks", String(index + 1), "Nowhere HS AB"))
    const db = freshDb()
    state.db = db
    await ensureCaselistTeamTables(db)
    await db.insert(caselistTeamPages).values(pages)
    for (let at = 0; at < lonely.length; at += 500) await db.insert(caselistTeamRounds).values(lonely.slice(at, at + 500))
    expect((await caselistOpponentCoverage(db, "hspolicy26"))!.rounds).toBe(2100)
  }, 30_000)

  it("lists synced caselists with their counts, newest season first", async () => {
    const old = page("Emory", "GaYo", ["Gannon", "Young"], { caselistSlug: "ndtceda25", caselistLabel: "NDT/CEDA 2025-26", event: "policy", level: "college", year: 2025 })
    const db = await seed([round(payton.id, "A", "Glenbrooks", "1", null), round(old.id, "N", "Kentucky", "1", null)], [...pages, old])
    expect(await listCoverageCaselists(db)).toEqual([
      { slug: "hspolicy26", label: "HS Policy 2026-27", dataset: "hscx", pages: 3, rounds: 1 },
      { slug: "ndtceda25", label: "NDT/CEDA 2025-26", dataset: "cpd", pages: 1, rounds: 1 },
    ])
  })

  it("maps a caselist format to its rankings dataset", () => {
    expect(datasetForCaselist("cx", "hs")).toBe("hscx")
    expect(datasetForCaselist("policy", "college")).toBe("cpd")
    expect(datasetForCaselist("pf", "hs")).toBe("hspf")
    expect(datasetForCaselist("ld", "hs")).toBe("hsld")
    expect(datasetForCaselist(null, null)).toBeNull()
  })
})

describe("POST /api/admin/caselist-team-sync", () => {
  const post = (body: unknown) =>
    route.POST(new Request("https://debate-ai.com/api/admin/caselist-team-sync", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }) as never)

  it("is for admins only", async () => {
    state.allowed = false
    expect((await post({ action: "opponent-coverage" })).status).toBe(403)
  })

  it("answers coverage without an openCaselist session", async () => {
    await seed([round(payton.id, "A", "Glenbrooks", "1", "Westwood GL"), round(westwood.id, "N", "Glenbrooks", "1", "Walter Payton BR")])
    const list = await (await post({ action: "opponent-coverage" })).json()
    expect(list.caselists).toEqual([{ slug: "hspolicy26", label: "HS Policy 2026-27", dataset: "hscx", pages: 3, rounds: 2 }])
    const detail = await (await post({ action: "opponent-coverage", caselist: "hspolicy26" })).json()
    expect(detail.coverage).toMatchObject({ paired: 2, unpaired: 0, fullDebates: 1 })
    const missing = await post({ action: "opponent-coverage", caselist: "nope26" })
    expect(missing.status).toBe(404)
  })

  it("plans a caselist's backfill without a session, but syncing opponents needs one", async () => {
    await seed([round(payton.id, "A", "Glenbrooks", "1", "Westwood GL")])
    expect(await (await post({ action: "opponents-plan", caselist: "hspolicy26" })).json()).toEqual({ roundIds: [1] })
    const res = await post({ action: "opponents", roundIds: [1] })
    expect(res.status).toBe(503)
  })

  it("rejects a body that is not JSON", async () => {
    expect((await post("{nope")).status).toBe(400)
  })

  it("names the actions it knows", async () => {
    await seed([])
    state.client = {}
    const res = await post({ action: "unknown" })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain("full-debates")
  })
})
