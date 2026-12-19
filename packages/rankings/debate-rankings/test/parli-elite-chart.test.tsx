// @vitest-environment jsdom
/**
 * @fileoverview The Parli Top 20 section: twenty numbered chips from the
 * `/api/rankings/npdl/top-20` response, the metric spelled out, and nothing
 * drawn when the chart is unavailable.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import bundled from "../data/npdl-rankings.json"
import { ParliEliteSchoolsSection, parliEliteCopy } from "../src/leaderboard/profile/ParliEliteSchoolsChart"
import { buildNpdlEliteSchools, NPDL_ELITE_PATH, type NpdlEliteResponse } from "../src/sync/npdl-elite"
import type { NpdlSeasonRankings } from "../src/sync/sync-npdl-rankings"
import { flush, mount, type Mounted } from "./helpers/mount"

const built = buildNpdlEliteSchools(bundled as Record<string, NpdlSeasonRankings>, { lastYear: 2026 })
const body: NpdlEliteResponse = { ...built, source: "database" }

async function settle(root: HTMLElement, selector: string) {
  for (let i = 0; i < 50 && !root.querySelector(selector); i++) {
    await flush(() => new Promise((resolve) => setTimeout(resolve, 10)))
  }
}

let view: Mounted | null = null
afterEach(() => {
  view?.unmount()
  view = null
  vi.restoreAllMocks()
})

describe("ParliEliteSchoolsSection", () => {
  it("draws twenty numbered chips and documents the metric and seasons", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(body)))
    view = await mount(<ParliEliteSchoolsSection />)
    await settle(view.container, '[role="group"]')
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe(NPDL_ELITE_PATH)
    const chips = [...view.container.querySelectorAll('[role="group"] button')]
    expect(chips.map((chip) => chip.querySelector(".tabular-nums")?.textContent)).toEqual(
      [...Array(20)].map((_, i) => String(i + 1)),
    )
    const text = view.container.textContent ?? ""
    expect(text).toContain("Top 20: the top high school parliamentary programs")
    expect(text).toContain("(101 - rank) / 20")
    expect(text).toContain("2017-18 to 2025-26")
  })

  it("renders nothing when the chart is unavailable", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("boom", { status: 502 }))
    view = await mount(<ParliEliteSchoolsSection />)
    await flush(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(view.container.textContent).toBe("")
  })
})

describe("parliEliteCopy", () => {
  it("names the number of seasons the chart covers", () => {
    expect(parliEliteCopy({ firstYear: 2018, lastYear: 2026, schools: [] }).title).toBe(
      "Top 20: the top high school parliamentary programs of the last 9 seasons",
    )
  })
})
