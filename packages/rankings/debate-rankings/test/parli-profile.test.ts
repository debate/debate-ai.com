/**
 * @fileoverview Parliamentary school and team handles, and the season lookup
 * that turns an `@handle` back into a profile.
 */

import { describe, expect, it } from "vite-plus/test"
import {
  findParliSchool,
  findParliTeam,
  parliSchoolHref,
  parliTeamHref,
} from "../src/parli-profile"
import type { CollegeParliSeasonRankings } from "../src/sync/college-parli-rankings"
import type { NpdlSeasonRankings } from "../src/sync/sync-npdl-rankings"

const hs: NpdlSeasonRankings = {
  season: "2026-27",
  pageUrl: "",
  fetchedAt: "",
  teams: [
    { rank: 1, school: "Nueva", region: "CA1", debater1: "Bernhard", debater2: "Savla", points: 58.5 },
    { rank: 2, school: "Berkeley", region: "CA1", debater1: "Shehabi", debater2: "Deutch", points: 52.4 },
    { rank: 3, school: "Redlands", region: "CA4", debater1: "Lee", debater2: "Kim", points: 40 },
  ],
  schools: [{ rank: 1, school: "Nueva", region: "CA1", debater1: null, debater2: null, points: 465 }],
}

const older: NpdlSeasonRankings = {
  ...hs,
  season: "2025-26",
  teams: [{ rank: 4, school: "Nueva", region: "CA1", debater1: "Bernhard", debater2: "Savla", points: 40 }],
  schools: [],
}

const college: CollegeParliSeasonRankings = {
  season: "2026-2027",
  teams: [
    {
      rank: 1,
      school: "UC Berkeley",
      debaters: "Elisandra Moulitsas-Batista & Hannah Schroers",
      wins: 38,
      losses: 8,
      rounds: 46,
      winPct: 82.6,
      elimWins: 13,
      elimLosses: 4,
    },
  ],
  schools: [
    {
      rank: 1,
      school: "Rice University",
      teams: 6,
      wins: 95,
      losses: 42,
      rounds: 137,
      winPct: 69.3,
      elimWins: 22,
      elimLosses: 14,
    },
  ],
  coverage: { meetings: 1, counted: 1, skippedStatus: 0, missingWinner: 0, incomplete: 0, tournaments: 1 },
}

describe("parliamentary profile links", () => {
  it("uses the same @handle shape as the other ranking tables", () => {
    expect(parliSchoolHref("Nueva", "hs")).toBe("/@nueva")
    expect(parliTeamHref("Nueva", "Bernhard & Savla", "hs")).toBe("/@nueva-bernhard-savla")
    expect(parliSchoolHref("Rice University", "college")).toBe("/@rice")
    expect(parliTeamHref("UC Berkeley", "Elisandra Moulitsas-Batista & Hannah Schroers", "college")).toBe(
      "/@uc-berkeley-moulitsas-batista-schroers",
    )
  })

  it("keeps a high school whose short name is a college page on its own handle", () => {
    expect(parliSchoolHref("Berkeley", "hs")).toBe("/@berkeley")
    expect(parliSchoolHref("Redlands", "hs")).toBe("/@redlands-high")
    expect(parliTeamHref("Redlands", "Lee & Kim", "hs")).toBe("/@redlands-high-lee-kim")
    expect(parliSchoolHref("UC Berkeley", "college")).toBe("/@uc-berkeley")
  })
})

describe("parliamentary profile lookup", () => {
  it("finds an HS team across seasons and a school that is only on the team table", () => {
    const team = findParliTeam("nueva-bernhard-savla", [hs, older], [college])
    expect(team).toMatchObject({ level: "hs", school: "Nueva", debaters: "Bernhard & Savla" })
    expect(team?.seasons.map((season) => [season.season, season.rank, season.points])).toEqual([
      ["2026-27", 1, 58.5],
      ["2025-26", 4, 40],
    ])
    const school = findParliSchool("berkeley", [hs], [college])
    expect(school).toMatchObject({ level: "hs", name: "Berkeley", handle: "berkeley" })
    expect(school?.seasons[0]?.teams[0]?.debaters).toBe("Shehabi & Deutch")
  })

  it("finds a college team and a college school by the rankings handle", () => {
    const team = findParliTeam("uc-berkeley-moulitsas-batista-schroers", [hs], [college])
    expect(team).toMatchObject({ level: "college", school: "UC Berkeley", debaters: "Elisandra Moulitsas-Batista & Hannah Schroers" })
    expect(team?.seasons[0]).toMatchObject({ wins: 38, losses: 8, rank: 1 })
    expect(findParliSchool("rice", [hs], [college])).toMatchObject({ level: "college", name: "Rice University", handle: "rice" })
    expect(findParliSchool("redlands-high", [hs], [college])).toMatchObject({ level: "hs", name: "Redlands", handle: "redlands-high" })
    expect(findParliSchool("redlands", [hs], [college])).toBeNull()
  })
})
