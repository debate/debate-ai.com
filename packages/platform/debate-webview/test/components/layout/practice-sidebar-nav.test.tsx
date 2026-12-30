/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const nav = vi.hoisted(() => ({ section: null as string | null, query: "" }))

vi.mock("next/navigation", () => ({
  usePathname: () => "/practice/debates",
  useSearchParams: () => new URLSearchParams(nav.query || (nav.section ? `section=${nav.section}` : "")),
}))

import { PracticeSidebarNav } from "../../../src/components/layout/app-sidebar/PracticeSidebarNav"
import { PRACTICE_SIDEBAR_SECTIONS } from "../../../src/components/layout/app-sidebar/practice-sidebar-sections"
import { cleanup, installDomShims, mount } from "../../helpers/dom"

beforeAll(installDomShims)
beforeEach(() => {
  nav.section = null
  nav.query = ""
})
afterEach(cleanup)

describe("PracticeSidebarNav", () => {
  it("renders every Practice section under its group heading", () => {
    mount(<PracticeSidebarNav />)
    const navEl = document.querySelector("[data-practice-sidebar]")
    expect(navEl?.getAttribute("aria-label")).toBe("Practice sections")
    expect(document.querySelectorAll("[data-practice-group]")).toHaveLength(2)
    expect(document.querySelector('[data-practice-group="Practice"]')).not.toBeNull()
    expect(document.querySelector('[data-practice-group="Practice Debates"]')).not.toBeNull()
    for (const section of PRACTICE_SIDEBAR_SECTIONS) {
      const link = document.querySelector<HTMLAnchorElement>(`[data-practice-section="${section.id}"]`)
      expect(link, section.id).not.toBeNull()
      expect(link!.getAttribute("href")).toBe(section.href)
      expect(link!.textContent).toContain(section.label)
    }
  })

  it("marks the active section from ?section=", () => {
    nav.section = "statistics"
    mount(<PracticeSidebarNav />)
    expect(document.querySelector('[data-practice-section="statistics"]')?.getAttribute("aria-current")).toBe("page")
    expect(document.querySelector('[data-practice-section="practice"]')?.getAttribute("aria-current")).toBeNull()
  })

  it("defaults the active row to Online Challenges when the URL names none", () => {
    mount(<PracticeSidebarNav />)
    expect(document.querySelector('[data-practice-section="challenges"]')?.getAttribute("aria-current")).toBe("page")
    expect(document.querySelector('[data-practice-section="practice"]')?.getAttribute("aria-current")).toBeNull()
  })

  it("lists Practice immediately after Topics", () => {
    mount(<PracticeSidebarNav />)
    const ids = [...document.querySelectorAll("[data-practice-section]")].map((el) =>
      el.getAttribute("data-practice-section"),
    )
    expect(ids).toEqual(["challenges", "drills", "partners", "topics", "judges", "statistics", "practice"])
    expect(ids.indexOf("practice")).toBe(ids.indexOf("statistics") + 1)
  })

  it("uses fallbackActiveId when ?section= is absent", () => {
    mount(<PracticeSidebarNav fallbackActiveId="drills" />)
    expect(document.querySelector('[data-practice-section="drills"]')?.getAttribute("aria-current")).toBe("page")
  })
})
