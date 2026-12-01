// @vitest-environment jsdom
/**
 * @fileoverview The ranked bars under the high school Top 20 charts (LD and
 * Parli): high school wordmark then the bare state code, the points and ranked
 * results behind each bar, and the chips of the bump chart marked the same way.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import bundled from "../data/npdl-rankings.json"
import { setSchoolArtSetting } from "../src/leaderboard/lib/school-art-settings"
import {
  EliteSchoolsBarChart,
  HighSchoolMark,
  eliteResultCount,
} from "../src/leaderboard/profile/EliteSchoolsBarChart"
import { HsEliteSchoolsSection, type EliteChartCopy } from "../src/leaderboard/profile/NdtEliteSchoolsChart"
import { ParliEliteSchoolsSection } from "../src/leaderboard/profile/ParliEliteSchoolsChart"
import type { EliteSchool, EliteSchoolsChart } from "../src/leaderboard/profile/ndtEliteSchools"
import { buildHsEliteSchools } from "../src/school-elite"
import { buildNpdlEliteSchools } from "../src/sync/npdl-elite"
import type { NpdlSeasonRankings } from "../src/sync/sync-npdl-rankings"
import { flush, mount, type Mounted } from "./helpers/mount"

const m = vi.hoisted(() => ({ wordmark: undefined as unknown }))

vi.mock("../src/leaderboard/lib/schoolLogos", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/leaderboard/lib/schoolLogos")>()
  return {
    ...original,
    getHighSchoolWordmark: (school: string) => (m.wordmark === undefined ? original.getHighSchoolWordmark(school) : m.wordmark),
  }
})

let view: Mounted | null = null
afterEach(async () => {
  await view?.unmount()
  view = null
  m.wordmark = undefined
  localStorage.clear()
  vi.restoreAllMocks()
})

const copy: EliteChartCopy = {
  id: "t",
  title: "Top",
  intro: "",
  rankOf: "LD programs",
  seasonLabel: "this season",
  window: 4,
  empty: "",
  titles: "titles",
  highSchool: true,
  name: (school) => school.school,
  href: (school) => `/@${school.handle ?? "none"}`,
}

const school = (name: string, rank: number, total: number, counts: number[], handle?: string): EliteSchool => ({
  school: name,
  handle,
  decadeRank: rank,
  total,
  seasons: counts.map((count, i) => ({
    year: 2020 + i,
    rank: 1,
    windowPoints: total,
    seasonPoints: total,
    accomplishments: Array.from({ length: count }, (_, n) => ({ kind: "entry" as const, label: `#${n + 1}` })),
  })),
})

const chart: EliteSchoolsChart = {
  firstYear: 2020,
  lastYear: 2022,
  rankFromYear: 2021,
  schools: [
    school("The Greenhill School (TX)", 1, 40, [5, 1, 2], "greenhill"),
    school("Nowhere Academy", 2, 10, [0, 0, 1]),
  ],
}

const stateSpans = (root: ParentNode) => [...root.querySelectorAll("[data-school-state]")].map((el) => el.textContent)

describe("HighSchoolMark", () => {
  it("prints the wordmark, then the bare state code, with the name for screen readers", async () => {
    view = await mount(<HighSchoolMark school="The Greenhill School (TX)" />)
    const children = [...view.container.children]
    expect(children.map((el) => el.tagName)).toEqual(["IMG", "SPAN", "SPAN", "SPAN"])
    expect(children[1]!.textContent).toBe("TX")
    // Greenhill is private: a lock mark with a "Private school" label follows the state code.
    expect(children[2]!.getAttribute("data-school-type-mark")).toBe("private")
    expect(children[2]!.getAttribute("aria-label")).toBe("Private school")
    expect(children[3]!.className).toBe("sr-only")
    expect(children[3]!.textContent).toBe("The Greenhill School")
    expect(view.container.textContent).not.toMatch(/\(TX\)/)
  })

  it("uses a wordmark that comes as an object with a src", async () => {
    m.wordmark = { src: "/wordmark.png" }
    view = await mount(<HighSchoolMark school="Greenhill School (TX)" />)
    expect(view.container.querySelector("img")?.getAttribute("src")).toBe("/wordmark.png")
  })

  it("prints the name then the code when there is no wordmark", async () => {
    view = await mount(<HighSchoolMark school="Nowhere Academy (TX)" />)
    expect(view.container.querySelector("img")).toBeNull()
    expect(view.container.textContent).toBe("Nowhere AcademyTX")
  })

  it("prints just the name for a school with no known state", async () => {
    view = await mount(<HighSchoolMark school="Nowhere Academy" />)
    expect(view.container.textContent).toBe("Nowhere Academy")
    expect(stateSpans(view.container)).toEqual([])
  })

  it("falls back to the name while logos are off", async () => {
    setSchoolArtSetting("logos", false)
    view = await mount(<HighSchoolMark school="The Greenhill School (TX)" />)
    expect(view.container.querySelector("img")).toBeNull()
    expect(view.container.textContent).toBe("The Greenhill SchoolTX")
  })

  it("never draws a component-style logo as an image", async () => {
    m.wordmark = () => null
    view = await mount(<HighSchoolMark school="Greenhill School (TX)" />)
    expect(view.container.querySelector("img")).toBeNull()
    expect(view.container.textContent).toBe("Greenhill SchoolTX")
  })
})

describe("eliteResultCount", () => {
  it("counts the results from the given season on", () => {
    expect(eliteResultCount(chart.schools[0]!, 2021)).toBe(3)
    expect(eliteResultCount(chart.schools[0]!, 2020)).toBe(8)
    expect(eliteResultCount(chart.schools[0]!, 2030)).toBe(0)
  })
})

describe("EliteSchoolsBarChart", () => {
  it("draws nothing without schools", async () => {
    view = await mount(<EliteSchoolsBarChart chart={{ ...chart, schools: [] }} copy={copy} />)
    expect(view.container.innerHTML).toBe("")
  })

  it("draws one proportional bar per school, longest first, with points and results", async () => {
    view = await mount(<EliteSchoolsBarChart chart={chart} copy={copy} className="mine" />)
    const section = view.container.querySelector("section")!
    expect(section.getAttribute("aria-labelledby")).toBe("t-bars")
    expect(section.className).toContain("mine")
    expect(view.container.querySelector("h2")?.textContent).toBe("Program points of the top 2 LD programs, 2021–2022")
    const rows = [...view.container.querySelectorAll("li")]
    expect(rows.map((row) => row.querySelector(".tabular-nums")?.textContent)).toEqual(["1", "2"])
    expect(rows.map((row) => (row.querySelector("[data-elite-bar]") as HTMLElement).style.width)).toEqual(["100%", "25%"])
    expect(rows.map((row) => row.textContent)).toEqual([
      "1TXThe Greenhill School40 pts3 results",
      "2Nowhere Academy10 pts1 result",
    ])
    expect(rows.map((row) => row.querySelector("a")?.getAttribute("href"))).toEqual(["/@greenhill", "/@none"])
    expect(stateSpans(view.container)).toEqual(["TX"])
  })

  it("starts at the first season when the chart has no ranking window", async () => {
    view = await mount(
      <EliteSchoolsBarChart chart={{ ...chart, rankFromYear: undefined, schools: [chart.schools[0]!] }} copy={copy} />,
    )
    expect(view.container.querySelector("h2")?.textContent).toContain("2020–2022")
    expect(view.container.textContent).toContain("8 results")
  })

  it("keeps a bar visible for a school with no points", async () => {
    view = await mount(<EliteSchoolsBarChart chart={{ ...chart, schools: [school("Zero School", 1, 0, [0])] }} copy={copy} />)
    expect((view.container.querySelector("[data-elite-bar]") as HTMLElement).style.width).toBe("1%")
  })
})

async function settle(root: HTMLElement, selector: string) {
  for (let i = 0; i < 50 && !root.querySelector(selector); i++) {
    await flush(() => new Promise((resolve) => setTimeout(resolve, 10)))
  }
}

describe("the Top 20 sections", () => {
  it("LD: twenty ranked bars and wordmark-and-state chips", async () => {
    const body = { event: "Lincoln-Douglas", pending: 0, ...buildHsEliteSchools([], "Lincoln-Douglas", 2026) }
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(body)))
    view = await mount(<HsEliteSchoolsSection event="Lincoln-Douglas" className="mine" />)
    await settle(view.container, "[data-elite-bar]")
    expect((view.container.firstElementChild as HTMLElement).className).toContain("mine")
    expect(view.container.querySelectorAll("[data-elite-bar]")).toHaveLength(20)
    const heading = [...view.container.querySelectorAll("h2")].map((h) => h.textContent)
    expect(heading[0]).toContain("Top 20: the top high school LD programs of the last 20 years")
    expect(heading[1]).toMatch(/^Program points of the top 20 LD programs, 2007–2026$/)
    const chip = view.container.querySelector('[role="group"] button')!
    expect(chip.querySelector("img")).not.toBeNull()
    expect(chip.querySelector("[data-school-state]")?.textContent).toMatch(/^[A-Z]{2}$/)
    expect(chip.textContent).not.toMatch(/\(/)
  })

  it("Parli: twenty ranked bars over the published NPDL seasons", async () => {
    const built = buildNpdlEliteSchools(bundled as Record<string, NpdlSeasonRankings>, { lastYear: 2026 })
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () => new Response(JSON.stringify({ ...built, source: "snapshot" })),
    )
    view = await mount(<ParliEliteSchoolsSection className="mine" />)
    await settle(view.container, "[data-elite-bar]")
    expect((view.container.firstElementChild as HTMLElement).className).toContain("mine")
    expect(view.container.querySelectorAll("[data-elite-bar]")).toHaveLength(20)
    const headings = [...view.container.querySelectorAll("h2")].map((h) => h.textContent)
    expect(headings[1]).toBe("Program points of the top 20 parliamentary schools, 2018–2026")
  })
})
