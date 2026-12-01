// @vitest-environment jsdom
/**
 * @fileoverview The high school Top 20 charts (LD and Parli): high school
 * wordmark then the bare state code, and the chips of the bump chart marked the
 * same way.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import bundled from "../data/npdl-rankings.json"
import { setSchoolArtSetting } from "../src/leaderboard/lib/school-art-settings"
import { HighSchoolMark } from "../src/leaderboard/profile/HighSchoolMark"
import { HsEliteSchoolsSection } from "../src/leaderboard/profile/NdtEliteSchoolsChart"
import { ParliEliteSchoolsSection } from "../src/leaderboard/profile/ParliEliteSchoolsChart"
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

async function settle(root: HTMLElement, selector: string) {
  for (let i = 0; i < 50 && !root.querySelector(selector); i++) {
    await flush(() => new Promise((resolve) => setTimeout(resolve, 10)))
  }
}

describe("the Top 20 sections", () => {
  it("LD: wordmark-and-state chips", async () => {
    const body = { event: "Lincoln-Douglas", pending: 0, ...buildHsEliteSchools([], "Lincoln-Douglas", 2026) }
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(body)))
    view = await mount(<HsEliteSchoolsSection event="Lincoln-Douglas" className="mine" />)
    await settle(view.container, '[role="group"] button')
    expect((view.container.firstElementChild as HTMLElement).className).toContain("mine")
    const heading = [...view.container.querySelectorAll("h2")].map((h) => h.textContent)
    expect(heading).toHaveLength(1)
    expect(heading[0]).toContain("Top 20: the top high school LD programs of the last 20 years")
    expect(view.container.querySelector("[data-elite-bar]")).toBeNull()
    const chip = view.container.querySelector('[role="group"] button')!
    expect(chip.querySelector("img")).not.toBeNull()
    expect(chip.querySelector("[data-school-state]")?.textContent).toMatch(/^[A-Z]{2}$/)
    expect(chip.textContent).not.toMatch(/\(/)
  })

  it("Parli: the bump chart over the published NPDL seasons", async () => {
    const built = buildNpdlEliteSchools(bundled as Record<string, NpdlSeasonRankings>, { lastYear: 2026 })
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () => new Response(JSON.stringify({ ...built, source: "snapshot" })),
    )
    view = await mount(<ParliEliteSchoolsSection className="mine" />)
    await settle(view.container, "h2")
    expect((view.container.firstElementChild as HTMLElement).className).toContain("mine")
    const headings = [...view.container.querySelectorAll("h2")].map((h) => h.textContent)
    expect(headings).toHaveLength(1)
    expect(view.container.querySelector("[data-elite-bar]")).toBeNull()
  })
})
