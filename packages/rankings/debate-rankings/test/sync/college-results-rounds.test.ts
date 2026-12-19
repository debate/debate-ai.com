/**
 * @fileoverview College Debate Results → TournamentRead conversion and elim /
 * decision helpers.
 */

import { describe, expect, it, vi } from "vite-plus/test"
import { RESULT } from "../../src/leaderboard/network/headToHeadSeasons"
import {
  collegeResultsDebaterNames,
  collegeResultsDecisionResult,
  collegeResultsPriorSeasons,
  collegeResultsSeasonLabel,
  isCollegeResultsElimRound,
  listCollegeResultsTournaments,
  readCollegeResultsTournament,
  type CollegeResultsGetJson,
} from "../../src/sync/college-results-rounds"

describe("college results season helpers", () => {
  it("labels seasons and lists prior end-years newest first", () => {
    expect(collegeResultsSeasonLabel(2026)).toBe("2025-2026")
    expect(collegeResultsPriorSeasons(2027, 3)).toEqual([2026, 2025, 2024])
    expect(collegeResultsPriorSeasons(2027, 15)).toHaveLength(15)
    expect(collegeResultsPriorSeasons(2027, 15).at(-1)).toBe(2012)
  })

  it("classifies elim rounds and AFF/NEG decisions", () => {
    expect(isCollegeResultsElimRound("Finals", "elim")).toBe(true)
    expect(isCollegeResultsElimRound("Quarters", "elim")).toBe(true)
    expect(isCollegeResultsElimRound("Round 3", "prelim")).toBe(false)
    expect(collegeResultsDecisionResult("AFF")).toBe(RESULT.aff)
    expect(collegeResultsDecisionResult("NEG 3-2")).toBe(RESULT.neg)
    expect(collegeResultsDecisionResult("BYE")).toBe(RESULT.unknown)
  })

  it("strips speaker points from debater cells", () => {
    expect(collegeResultsDebaterNames("Barrett (29.5), Song (-)")).toBe("Barrett & Song")
    expect(collegeResultsDebaterNames("Eleanor Barrett, Ike Song")).toBe("Barrett & Song")
    expect(collegeResultsDebaterNames(null)).toBeUndefined()
  })
})

describe("list / read College Debate Results tournaments", () => {
  it("pages tournament lists and builds TournamentRead pairings", async () => {
    const getJson = vi.fn(async (path: string) => {
      if (path.startsWith("/tournaments?season=")) {
        if (path.includes("page=1")) {
          return {
            results: [
              {
                id: 1,
                name: "Demo",
                display_name: "Demo Invite",
                host_school: null,
                tournament_type: "bracket",
                season: "2025-2026",
                start_date: "2025-10-01",
              },
            ],
            total_pages: 1,
          }
        }
        return { results: [], total_pages: 1 }
      }
      if (path === "/tournaments/1/rounds") {
        return [
          { round_number: "Round 1", round_type: "prelim" },
          { round_number: "Finals", round_type: "elim" },
        ]
      }
      if (path === "/tournaments/1/rounds/Round%201" || path.endsWith("/Round 1")) {
        return [
          {
            aff_team: "Emory GS",
            aff_debaters: "Gallagher (29), Song (29)",
            neg_team: "Michigan SS",
            neg_debaters: "Shah, Shih",
            decision: "AFF",
          },
        ]
      }
      if (path.includes("Finals")) {
        return [
          {
            aff_team: "Emory GS",
            aff_debaters: "Gallagher, Song",
            neg_team: "Michigan SS",
            neg_debaters: "Shah, Shih",
            decision: "NEG 3-2",
          },
        ]
      }
      throw new Error(path)
    })

    const client = getJson as unknown as CollegeResultsGetJson
    const listed = await listCollegeResultsTournaments(client, "2025-2026")
    expect(listed).toHaveLength(1)

    const read = await readCollegeResultsTournament(client, listed[0])
    expect(read.status).toBe("ok")
    expect(read.results).toBe("ballots")
    expect(read.rounds).toHaveLength(2)
    expect(read.rounds[0]).toMatchObject({
      label: "Round 1",
      elim: false,
      pairings: [{ aff: "Emory GS", neg: "Michigan SS", result: RESULT.aff }],
    })
    expect(read.rounds[1].elim).toBe(true)
    expect(read.rounds[1].pairings[0].result).toBe(RESULT.neg)
    expect(read.names?.get("Emory GS")).toBe("Gallagher & Song")
  })
})
