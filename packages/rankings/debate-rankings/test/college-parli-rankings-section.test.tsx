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
        school: "Stanford University",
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
    expect(view.container.textContent).toContain("Diablo Valley College")
    expect(view.container.querySelector("img")).toBeNull()
    expect(view.container.querySelector('a[href="/@diablo-valley-college"]')).not.toBeNull()
    expect(view.container.querySelector('a[href="/@diablo-valley-college-lossada-pacheco"]')?.textContent).toBe(
      "Adrian Lossada & Jasper Pacheco",
    )
  })

  it("shows a college wordmark on the schools table when one exists", async () => {
    const withWordmark = {
      ...seasonBody,
      rankings: {
        ...seasonBody.rankings,
        schools: [
          { ...seasonBody.rankings.schools[0], school: "UC Berkeley" },
          { ...seasonBody.rankings.schools[0], rank: 2, school: "Stanford University" },
        ],
      },
    }
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(withWordmark)))
    view = await mount(<CollegeParliRankingsSection season="2025-2026" view="schools" />)
    for (let i = 0; i < 50 && !view.container.textContent?.includes("Stanford University"); i++) {
      await flush(() => new Promise((resolve) => setTimeout(resolve, 10)))
    }
    const berkeley = [...view.container.querySelectorAll("tr")].find((row) => row.textContent?.includes("UC Berkeley"))
    const stanford = [...view.container.querySelectorAll("tr")].find((row) => row.textContent?.includes("Stanford University"))
    expect(berkeley?.querySelector("img")?.getAttribute("src")).toMatch(/uc-berkeley/)
    expect(stanford?.querySelector("img")).toBeNull()
    expect(stanford?.textContent).toContain("Stanford University")
    expect(stanford?.querySelector("a")?.getAttribute("href")).toBe("/@stanford")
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
    expect(html).toContain("<img")
    expect(html).toContain("uc-berkeley")
    expect(html).toContain('<span class="sr-only">UC Berkeley</span>')
    const schools = renderToStaticMarkup(
      createElement(CollegeParliAllTimeList, {
        view: "schools",
        seasons: ["2025-2026"],
        teams: [],
        schools: [
          {
            rank: 1,
            school: "Stanford University",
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
    expect(schools).toContain("Stanford University")
    expect(schools).toContain('href="/@stanford"')
    expect(schools).toContain("452–293")
    expect(schools).not.toContain("<img")
    const withWordmark = renderToStaticMarkup(
      createElement(CollegeParliAllTimeList, {
        view: "schools",
        seasons: ["2025-2026"],
        teams: [],
        schools: [
          {
            rank: 1,
            school: "Macalester College",
            wins: 10,
            losses: 2,
            rounds: 12,
            winPct: 83.3,
            seasons: 2,
            bestRank: 1,
            firstPlaces: 1,
          },
        ],
      }),
    )
    expect(withWordmark).toContain("<img")
    expect(withWordmark).toContain("macalester")
    expect(withWordmark).toContain('<span class="sr-only">Macalester College</span>')
    expect(withWordmark).not.toContain("truncate font-medium\">Macalester College")
  })
})
