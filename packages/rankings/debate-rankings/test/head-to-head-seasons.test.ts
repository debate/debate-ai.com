/**
 * @fileoverview The "Who debated whom" history files: the season list, the
 * compact file shape and its decoding, and every bundled file under
 * `data/head-to-head/` checked against that shape and the size budget.
 */

import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it, vi } from "vite-plus/test"
import { buildHeadToHeadNetwork } from "../src/leaderboard/network/headToHeadNetwork"
import {
  decodeHeadToHeadSeason,
  HEAD_TO_HEAD_FORMATS,
  HEAD_TO_HEAD_TEAM_LIMIT,
  headToHeadSeasonLabel,
  headToHeadSeasonYear,
  headToHeadSeasonYears,
  RESULT,
  SeasonFileBuilder,
  type HeadToHeadSeasonFile,
  type HeadToHeadSeasonIndex,
} from "../src/leaderboard/network/headToHeadSeasons"
import {
  headToHeadSeasonsWithDataFromIndex,
  HEAD_TO_HEAD_PATH,
  loadHeadToHeadSeason,
  resetHeadToHeadSeasonCacheForTests,
} from "../src/leaderboard/network/loadHeadToHeadSeason"

const DATA = join(import.meta.dirname, "../data/head-to-head")

/** A season file with three teams and four pairings, built the way the sync builds them. */
function sampleSeasonFile(overrides: Partial<HeadToHeadSeasonFile> = {}): HeadToHeadSeasonFile {
  const b = new SeasonFileBuilder()
  b.team("a", ["Greenhill", "Ma & Ng", 1, 95.2, "TX"])
  b.team("b", ["Harker", "Lee & Wu", 2, 93.1, "CA"])
  b.team("c", ["Lexington", "Roe & Poe", 12, 80, ""])
  b.team("z", ["Unmet", "No & One", 3, 90, "NY"])
  const t: [string, string] = ["36156", "Tournament of Champions"]
  b.pairing(t, { label: "Round 1", elim: false, roundId: "1001" }, "a", "b", RESULT.aff)
  b.pairing(t, { label: "Round 1", elim: false, roundId: "1001" }, "b", "a", RESULT.neg)
  b.pairing(t, { label: "Round 2", elim: false, roundId: "1002" }, "a", "c", RESULT.unknown)
  b.pairing(t, { label: "Finals", elim: true, roundId: "1009" }, "b", "a", RESULT.negInferred)
  b.pairing(["x", "Ghost"], { label: "Round 1", elim: false }, "a", "ghost", RESULT.aff)
  return {
    ...b.build({
      format: "pf",
      season: 2024,
      fetchedAt: "2026-11-29T00:00:00.000Z",
      results: "mixed",
      rankedBy: "Extinction.GG Elo",
      sources: ["test"],
      coverage: { tournaments: 3, synced: 1, loginRequired: 2, empty: 0, pairingsRead: 5 },
    }),
    ...overrides,
  }
}

describe("season list", () => {
  it("offers the current season and the ten before it, newest first", () => {
    const years = headToHeadSeasonYears(2027)
    expect(years).toHaveLength(11)
    expect(years[0]).toBe(2027)
    expect(years.at(-1)).toBe(2017)
    expect(headToHeadSeasonLabel(2027)).toBe("2026-27")
    expect(headToHeadSeasonLabel(2010)).toBe("2009-10")
    expect(headToHeadSeasonYear("2025-26")).toBe(2026)
    expect(headToHeadSeasonYear("2025")).toBeNull()
  })
})

describe("SeasonFileBuilder", () => {
  it("keeps only teams that met another, best-ranked first, and one read per round", () => {
    const file = sampleSeasonFile()
    expect(file.teams.map((t) => t[0])).toEqual(["Greenhill", "Harker", "Lexington"])
    expect(file.tournaments).toEqual([["36156", "Tournament of Champions"]])
    expect(file.rounds).toEqual([
      [0, "Round 1", 0, "1001"],
      [0, "Round 2", 0, "1002"],
      [0, "Finals", 1, "1009"],
    ])
    // The second read of round 1 (sides swapped) is the same debate.
    expect(file.pairings).toEqual([
      [0, 0, 1, RESULT.aff],
      [1, 0, 2, RESULT.unknown],
      [2, 1, 0, RESULT.negInferred],
    ])
  })
})

describe("decodeHeadToHeadSeason", () => {
  it("turns teams into ranked entries and pairings into rounds with Tabroom links", () => {
    const { entries, rounds, known } = decodeHeadToHeadSeason(sampleSeasonFile())
    expect(entries.map((e) => [e.rank, e.school, e.state])).toEqual([
      [1, "Greenhill", "TX"],
      [2, "Harker", "CA"],
      [12, "Lexington", undefined],
    ])
    expect(entries[0]).toMatchObject({ name: "Ma & Ng", adjustedRating: 95.2, hash: "h2h-pf-2024-0" })
    expect(known).toBe(2)
    expect(rounds[0]).toMatchObject({ aff: "h2h-pf-2024-0", neg: "h2h-pf-2024-1", winner: "h2h-pf-2024-0", elim: false, roundLabel: "Round 1", tournamentName: "Tournament of Champions" })
    expect(rounds[0].url).toContain("round_id=1001")
    expect(rounds[1].winner).toBeNull()
    expect(rounds[2]).toMatchObject({ winner: "h2h-pf-2024-0", elim: true, inferred: true })
  })

  it("feeds the shared graph with the Top 10 and 11–25 bands", () => {
    const { entries, rounds } = decodeHeadToHeadSeason(sampleSeasonFile())
    const network = buildHeadToHeadNetwork(entries, rounds, { keyOf: (e) => e.hash, iterations: 10 })
    expect(network.nodes.map((n) => [n.entry.rank, network.categories[n.category].name])).toEqual([
      [1, "Top 10"],
      [2, "Top 10"],
      [12, "11–25"],
    ])
    expect(network.links[0]).toMatchObject({ source: 0, target: 1, rounds: 2, sourceWins: 2, targetWins: 0, elims: 1 })
  })
})

describe("bundled season files", () => {
  const index = JSON.parse(readFileSync(join(DATA, "index.json"), "utf8")) as HeadToHeadSeasonIndex
  const files = readdirSync(DATA, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) => readdirSync(join(DATA, d.name)).map((f) => join(d.name, f)))

  it("are split by format and season", () => {
    for (const path of files) expect(path).toMatch(/^(pf|ld|policy|college|parli)\/20\d\d\.json$/)
  })

  it.each(files.length ? files : ["(none)"])("%s has the compact shape and fits the size budget", (path) => {
    if (path === "(none)") return
    const file = JSON.parse(readFileSync(join(DATA, path), "utf8")) as HeadToHeadSeasonFile
    const [format, name] = path.split("/")
    expect(file.v).toBe(1)
    expect(file.format).toBe(format)
    expect(String(file.season)).toBe(name.replace(".json", ""))
    expect(HEAD_TO_HEAD_FORMATS).toContain(file.format)
    expect(["ballots", "public", "mixed"]).toContain(file.results)
    // Lazy-loaded one at a time, but each should stay small.
    expect(statSync(join(DATA, path)).size).toBeLessThan(150_000)
    const ranks = file.teams.map((t) => t[2])
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks)
    for (const [, , rank, rating, state] of file.teams) {
      expect(rank).toBeGreaterThan(0)
      expect(rank).toBeLessThanOrEqual(HEAD_TO_HEAD_TEAM_LIMIT)
      expect(Number.isFinite(rating)).toBe(true)
      expect(state).toMatch(/^([A-Z]{2})?$/)
    }
    for (const [t] of file.rounds) expect(file.tournaments[t]).toBeDefined()
    for (const [r, a, n, result] of file.pairings) {
      expect(file.rounds[r]).toBeDefined()
      expect(file.teams[a]).toBeDefined()
      expect(file.teams[n]).toBeDefined()
      expect(a).not.toBe(n)
      expect(Object.values(RESULT)).toContain(result)
    }
    expect(index[file.format]?.[String(file.season)]).toEqual({
      pairings: file.pairings.length,
      teams: file.teams.length,
      tournaments: file.tournaments.length,
      results: file.results,
    })
  })

  it("load lazily by format and season, and the select knows which have rounds", async () => {
    resetHeadToHeadSeasonCacheForTests()
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const parsed = new URL(String(input), "https://example.test")
        expect(parsed.pathname).toContain(HEAD_TO_HEAD_PATH)
        const format = parsed.searchParams.get("format")
        const season = parsed.searchParams.get("season")
        if (!format || !season) {
          return Response.json({
            source: "database",
            index,
            keys: files.map((f) => f.replace(/\.json$/, "")),
          })
        }
        const path = join(DATA, format, `${season}.json`)
        try {
          return Response.json({ source: "database", file: JSON.parse(readFileSync(path, "utf8")) })
        } catch {
          return Response.json({ source: "database", file: null })
        }
      }),
    )
    try {
      for (const path of files) {
        const [format, name] = path.split("/") as [HeadToHeadSeasonFile["format"], string]
        const season = Number(name.replace(".json", ""))
        const file = await loadHeadToHeadSeason(format, season)
        expect(file?.season).toBe(season)
        expect(headToHeadSeasonsWithDataFromIndex(format, index).has(season)).toBe(file!.pairings.length > 0)
      }
      expect(await loadHeadToHeadSeason("pf", 1999)).toBeNull()
    } finally {
      resetHeadToHeadSeasonCacheForTests()
      vi.unstubAllGlobals()
    }
  })

  it("index lists only files that exist", () => {
    for (const [format, seasons] of Object.entries(index)) {
      for (const season of Object.keys(seasons ?? {})) expect(files).toContain(`${format}/${season}.json`)
    }
  })
})
