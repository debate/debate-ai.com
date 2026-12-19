/**
 * @fileoverview Top-N college records + Aff/Neg/Elim stats from TournamentReads.
 */

import { describe, expect, it } from "vite-plus/test"
import { RESULT } from "../../src/leaderboard/network/headToHeadSeasons"
import {
  buildCollegeResultsRecords,
  sideWinRatesFromRecords,
} from "../../src/sync/college-results-records"
import type { TeamMatcher, TournamentRead } from "../../src/sync/head-to-head-history"
import type { RankingEntry } from "../../src/types"

function entry(school: string, name: string, rank: number, code: string): RankingEntry {
  return {
    rank,
    school,
    name,
    adjustedRating: 100 - rank,
    deviation: 0,
    matches: 0,
    rating: 100 - rank,
    hash: `${school}|${name}`,
    teamCode: code,
    affWinRate: null,
    negWinRate: null,
    affElimWinRate: null,
    negElimWinRate: null,
  }
}

function matcher(entries: RankingEntry[]): TeamMatcher {
  const teams = entries.map((e) => ({
    key: e.hash,
    school: e.school,
    name: e.name,
    rank: e.rank,
    rating: e.rating,
    state: null as string | null,
    code: `${e.school} ${e.teamCode}`,
  }))
  return {
    teams,
    rankedBy: "test",
    match(code) {
      return teams.find((t) => t.code === code) ?? null
    },
  }
}

describe("buildCollegeResultsRecords", () => {
  it("keeps rounds vs any opponent and counts Aff/Neg/Elim for top-N only", () => {
    const teams = [
      entry("Emory", "Gallagher & Song", 1, "GS"),
      entry("Michigan", "Shah & Shih", 2, "SS"),
    ]
    const read: TournamentRead = {
      ref: { id: "10", name: "Kentucky", start: null },
      status: "ok",
      results: "ballots",
      rounds: [
        {
          label: "Round 1",
          elim: false,
          pairings: [
            { aff: "Emory GS", neg: "Kansas DB", result: RESULT.aff },
            { aff: "Michigan SS", neg: "Emory GS", result: RESULT.neg },
          ],
        },
        {
          label: "Finals",
          elim: true,
          pairings: [{ aff: "Emory GS", neg: "Michigan SS", result: RESULT.aff }],
        },
      ],
      names: new Map([
        ["Emory GS", "Gallagher & Song"],
        ["Michigan SS", "Shah & Shih"],
        ["Kansas DB", "Deep & Bench"],
      ]),
    }

    const file = buildCollegeResultsRecords(matcher(teams), [read], {
      season: 2026,
      seasonLabel: "2025-2026",
      fetchedAt: "2026-01-01T00:00:00.000Z",
      sources: ["test"],
      tournamentsListed: 1,
      teamLimit: 2,
    })

    expect(file.coverage.teamsWithRates).toBe(2)
    expect(file.pairings.length).toBeGreaterThanOrEqual(3)
    // Kansas appears as an opponent even though not ranked in the top cut.
    expect(file.teams.some((t) => t[0] === "Kansas" || t[1].includes("Deep"))).toBe(true)

    const emory = file.stats.find((s) => file.teams[s.team][0] === "Emory")!
    expect(emory.counts).toMatchObject({
      affWins: 2,
      affRounds: 2,
      negWins: 1,
      negRounds: 1,
      affElimWins: 1,
      affElimRounds: 1,
    })
    expect(emory.affWinRate).toBe(100)
    expect(emory.negWinRate).toBe(100)

    const side = sideWinRatesFromRecords(file)
    expect(side.format).toBe("college")
    expect(side.teams[0]).toMatchObject({ school: "Emory", rank: 1, matches: 3 })
  })
})
