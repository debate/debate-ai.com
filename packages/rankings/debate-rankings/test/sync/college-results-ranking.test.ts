/**
 * @fileoverview Win-total ranking fallback when Extinction.GG has no season.
 */

import { describe, expect, it } from "vite-plus/test"
import { RESULT } from "../../src/leaderboard/network/headToHeadSeasons"
import { rankCollegeResultsByWins } from "../../src/sync/college-results-ranking"
import type { TournamentRead } from "../../src/sync/head-to-head-history"

describe("rankCollegeResultsByWins", () => {
  it("orders by decided wins and matches College Debate Results codes", () => {
    const read: TournamentRead = {
      ref: { id: "1", name: "Demo", start: null },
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
      ],
      names: new Map([
        ["Emory GS", "Gallagher & Song"],
        ["Michigan SS", "Shah & Shih"],
        ["Kansas DB", "Deep & Bench"],
      ]),
    }
    const { entries, matcher } = rankCollegeResultsByWins([read], 10)
    expect(entries[0]).toMatchObject({ school: "Emory", name: "Gallagher & Song", rank: 1, matches: 2 })
    expect(matcher.match("Emory GS")?.name).toBe("Gallagher & Song")
    // Michigan and Kansas each lost once — both rank behind Emory.
    expect(matcher.match("Michigan SS")?.rank).toBeGreaterThan(1)
    expect(matcher.match("Kansas DB")?.rank).toBeGreaterThan(1)
  })
})
