// @vitest-environment jsdom
/**
 * @fileoverview College Parli season and all-time views.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { CollegeParliRankingsSection } from "../src/leaderboard/CollegeParliRankingsSection"
import { CollegeParliAllTimeList } from "../src/leaderboard/CollegeParliAllTimeRankings"
import { flush, mount, type Mounted } from "./helpers/mount"
import { renderToStaticMarkup } from "react-dom/server"
import { createElement } from "react"

const seasonBody = {
  source: "database",
  seasons: ["2025-2026"],
  rankings: {
    season: "2025-2026",
    teams: [
      {
        rank: 1,
        school: "Diablo Valley College",
        debaters: "Adrian Lossada & Jasper Pacheco",
        wins: 53,
        losses: 19,
        rounds: 72,
        winPct: 73.6,
        elimWins: 14,
        elimLosses: 6,
      },
    ],
    schools: [
      {
        rank: 1,
        school: "Rice University",
        teams: 8,
        wins: 90,
        losses: 40,
        rounds: 130,
        winPct: 69.2,
        elimWins: 20,
        elimLosses: 8,
      },
    ],
    coverage: { meetings: 1, counted: 1, skippedStatus: 0, missingWinner: 0, incomplete: 0, tournaments: 1 },
  },
}

let view: Mounted | null = null
afterEach(() => {
  view?.unmount()
  view = null
  vi.restoreAllMocks()
})

describe("CollegeParliRankingsSection", () => {
  it("loads the picked season and shows the team record", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(seasonBody)))
    view = await mount(<CollegeParliRankingsSection season="2025-2026" />)
    for (let i = 0; i < 50 && !view.container.textContent?.includes("Adrian Lossada"); i++) {
      await flush(() => new Promise((resolve) => setTimeout(resolve, 10)))
    }
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe("/api/rankings/college-parli?season=2025-2026")
    expect(view.container.textContent).toContain("College Parli")
    expect(view.container.textContent).toContain("Adrian Lossada & Jasper Pacheco")
    expect(view.container.textContent).toContain("53–19")
  })
})

describe("CollegeParliAllTimeList", () => {
  it("lists all-time teams and schools by wins", () => {
    const html = renderToStaticMarkup(
      createElement(CollegeParliAllTimeList, {
        view: "teams",
        seasons: ["2025-2026", "2021-2022"],
        teams: [
          {
            rank: 1,
            school: "UC Berkeley",
            debaters: "Arjun Banerjee & Holden Carrillo",
            wins: 128,
            losses: 28,
            rounds: 156,
            winPct: 82.1,
            seasons: 4,
            firstSeason: "2022-2023",
            lastSeason: "2025-2026",
            bestRank: 2,
            firstPlaces: 0,
          },
        ],
        schools: [],
      }),
    )
    expect(html).toContain("Greatest of all time")
    expect(html).toContain("Arjun Banerjee &amp; Holden Carrillo")
    expect(html).toContain("128–28")
    const schools = renderToStaticMarkup(
      createElement(CollegeParliAllTimeList, {
        view: "schools",
        seasons: ["2025-2026"],
        teams: [],
        schools: [
          {
            rank: 1,
            school: "Rice University",
            wins: 452,
            losses: 293,
            rounds: 745,
            winPct: 60.7,
            seasons: 5,
            bestRank: 1,
            firstPlaces: 2,
          },
        ],
      }),
    )
    expect(schools).toContain("Rice University")
    expect(schools).toContain("452–293")
  })
})
