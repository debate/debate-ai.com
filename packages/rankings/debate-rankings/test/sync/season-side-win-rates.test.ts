/**
 * @fileoverview Past-season Aff/Neg/Elim aggregation and merge onto Extinction
 * rows — ballot-backed only, top-100 cut, no invented rates.
 */

import { describe, expect, it } from "vite-plus/test"
import { RESULT } from "../../src/leaderboard/network/headToHeadSeasons"
import type { TeamMatcher, TournamentRead } from "../../src/sync/head-to-head-history"
import {
  computeSeasonSideWinRates,
  mergeSeasonSideWinRates,
  ratesFromCounts,
  slimSeasonSideWinRatesForSeed,
  winRatePercent,
  type SeasonSideWinRateTeam,
} from "../../src/sync/season-side-win-rates"
import type { RankingEntry } from "../../src/types"

function entry(school: string, name: string, rank: number, extra: Partial<RankingEntry> = {}): RankingEntry {
  return {
    rank,
    school,
    name,
    adjustedRating: 100 - rank,
    deviation: 0,
    matches: 0,
    rating: 100 - rank,
    hash: `${school}|${name}`,
    affWinRate: null,
    negWinRate: null,
    affElimWinRate: null,
    negElimWinRate: null,
    ...extra,
  }
}

function matcher(teams: RankingEntry[]): TeamMatcher {
  const ranked = teams.map((t) => ({
    key: t.hash,
    school: t.school,
    name: t.name,
    rank: t.rank,
    rating: t.rating,
    state: null as string | null,
    code: `${t.school} ${(t.name.match(/\b([A-Z])/g) ?? []).join("") || "XX"}`,
  }))
  return {
    teams: ranked,
    rankedBy: "test",
    match(code) {
      const hit = ranked.find((t) => t.code === code || code.startsWith(t.school))
      return hit ?? null
    },
  }
}

describe("winRatePercent / ratesFromCounts", () => {
  it("returns null with no rounds and rounds percents to two decimals", () => {
    expect(winRatePercent(0, 0)).toBeNull()
    expect(winRatePercent(1, 3)).toBe(33.33)
    expect(
      ratesFromCounts({
        affWins: 2,
        affRounds: 3,
        negWins: 1,
        negRounds: 1,
        affElimWins: 1,
        affElimRounds: 1,
        negElimWins: 0,
        negElimRounds: 0,
      }),
    ).toEqual({
      affWinRate: 66.67,
      negWinRate: 100,
      affElimWinRate: 100,
      negElimWinRate: null,
      matches: 4,
    })
  })
})

describe("computeSeasonSideWinRates", () => {
  const teams = [entry("Emory", "Gallagher & Song", 1), entry("Michigan", "Shah & Shih", 2), entry("Kansas", "Deep Bench", 150)]
  const read: TournamentRead = {
    ref: { id: "1", name: "Kentucky", start: null },
    status: "ok",
    results: "ballots",
    rounds: [
      {
        label: "Round 1",
        elim: false,
        pairings: [
          { aff: "Emory GS", neg: "Michigan SS", result: RESULT.aff },
          { aff: "Kansas DB", neg: "Emory GS", result: RESULT.neg },
        ],
      },
      {
        label: "Quarters",
        elim: true,
        pairings: [{ aff: "Emory GS", neg: "Michigan SS", result: RESULT.aff }],
      },
      {
        label: "Semis",
        elim: true,
        // Inferred elim winners must not count.
        pairings: [{ aff: "Emory GS", neg: "Michigan SS", result: RESULT.affInferred }],
      },
    ],
  }

  it("counts every ballot-backed round for top-100 teams, including vs unranked opponents", () => {
    const file = computeSeasonSideWinRates(matcher(teams), [read], {
      fetchedAt: "2026-12-02T00:00:00.000Z",
      sources: ["test"],
      tournamentsListed: 1,
      teamLimit: 100,
    })
    expect(file.coverage.synced).toBe(1)
    expect(file.coverage.pairingsRead).toBe(4)
    expect(file.teams).toHaveLength(2)
    const emory = file.teams.find((t) => t.school === "Emory")!
    expect(emory).toMatchObject({
      affWinRate: 100,
      negWinRate: 100,
      affElimWinRate: 100,
      negElimWinRate: null,
      matches: 3,
    })
    // Aff R1 win + Aff Quarters win + Neg R1 win; inferred Semis ignored.
    expect(emory.counts).toMatchObject({ affWins: 2, affRounds: 2, negWins: 1, negRounds: 1, affElimWins: 1, affElimRounds: 1 })
    const michigan = file.teams.find((t) => t.school === "Michigan")!
    expect(michigan.affWinRate).toBeNull()
    expect(michigan.negWinRate).toBe(0)
    expect(michigan.negElimWinRate).toBe(0)
  })

  it("leaves teams outside the limit without rates even when they appear in rounds", () => {
    const file = computeSeasonSideWinRates(matcher(teams), [read], {
      fetchedAt: "t",
      sources: [],
      tournamentsListed: 1,
      teamLimit: 100,
    })
    expect(file.teams.some((t) => t.rank > 100)).toBe(false)
  })
})

describe("mergeSeasonSideWinRates", () => {
  it("copies rates onto matching Extinction rows and leaves unmatched null", () => {
    const season: SeasonSideWinRateTeam[] = [
      {
        school: "Emory",
        name: "Gallagher & Song",
        rank: 1,
        matches: 10,
        affWinRate: 80,
        negWinRate: 70,
        affElimWinRate: 50,
        negElimWinRate: null,
        counts: {
          affWins: 4,
          affRounds: 5,
          negWins: 3,
          negRounds: 5,
          affElimWins: 1,
          affElimRounds: 2,
          negElimWins: 0,
          negElimRounds: 0,
        },
      },
    ]
    const [matched, other] = mergeSeasonSideWinRates(
      [entry("Emory", "Song & Gallagher", 1), entry("Michigan", "Shah & Shih", 2)],
      season,
    )
    expect(matched).toMatchObject({ affWinRate: 80, negWinRate: 70, affElimWinRate: 50, negElimWinRate: null, matches: 10 })
    expect(other.affWinRate).toBeNull()
  })
})

describe("slimSeasonSideWinRatesForSeed", () => {
  it("zeros counts while keeping rate fields for D1 seeding", () => {
    const slim = slimSeasonSideWinRatesForSeed({
      v: 1,
      format: "college",
      season: 2026,
      fetchedAt: "2026-01-01T00:00:00.000Z",
      sources: ["test"],
      coverage: {
        tournaments: 1,
        synced: 1,
        loginRequired: 0,
        empty: 0,
        pairingsRead: 1,
        teamsWithRates: 1,
        unmatchedCodes: 0,
      },
      teams: [
        {
          school: "Emory",
          name: "Gallagher & Song",
          rank: 1,
          matches: 4,
          affWinRate: 66.67,
          negWinRate: 100,
          affElimWinRate: 100,
          negElimWinRate: null,
          counts: {
            affWins: 2,
            affRounds: 3,
            negWins: 1,
            negRounds: 1,
            affElimWins: 1,
            affElimRounds: 1,
            negElimWins: 0,
            negElimRounds: 0,
          },
        },
      ],
    })
    expect(slim.teams[0].affWinRate).toBe(66.67)
    expect(slim.teams[0].counts.affRounds).toBe(0)
  })
})
