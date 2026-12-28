/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const nav = vi.hoisted(() => ({ pathname: "/research", section: null as string | null, query: "" }))

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.query || (nav.section ? `section=${nav.section}` : "")),
}))

import { TeamworkSidebarNav } from "../../../src/components/layout/app-sidebar/TeamworkSidebarNav"
import { TEAMWORK_SIDEBAR_SECTIONS } from "../../../src/components/layout/app-sidebar/teamwork-sidebar-sections"
import { cleanup, installDomShims, mount } from "../../helpers/dom"

beforeAll(installDomShims)
beforeEach(() => {
  nav.pathname = "/research"
  nav.section = null
  nav.query = ""
})
afterEach(cleanup)

describe("TeamworkSidebarNav", () => {
  it("renders every Teamwork section under its group heading (without Practice)", () => {
    mount(<TeamworkSidebarNav />)
    const navEl = document.querySelector("[data-teamwork-sidebar]")
    expect(navEl?.getAttribute("aria-label")).toBe("Teamwork sections")
    expect(document.querySelectorAll("[data-teamwork-group]")).toHaveLength(4)
    expect(document.querySelector('[data-teamwork-group="Team & Research"]')).not.toBeNull()
    expect(document.querySelector('[data-teamwork-group="Round Prep"]')).not.toBeNull()
    expect(document.querySelector('[data-teamwork-group="Coaching"]')).not.toBeNull()
    expect(document.querySelector('[data-teamwork-group="Practice"]')).toBeNull()
    expect(document.querySelector('[data-teamwork-group="Progress & Rewards"]')).not.toBeNull()
    for (const section of TEAMWORK_SIDEBAR_SECTIONS) {
      const link = document.querySelector<HTMLAnchorElement>(`[data-teamwork-section="${section.id}"]`)
      expect(link, section.id).not.toBeNull()
      expect(link!.getAttribute("href")).toBe(section.href)
      expect(link!.textContent).toContain(section.label)
    }
  })

  it("marks the active section from ?section=", () => {
    nav.section = "judges"
    mount(<TeamworkSidebarNav />)
    const active = document.querySelector('[data-teamwork-section="judges"]')
    expect(active?.getAttribute("aria-current")).toBe("page")
    expect(document.querySelector('[data-teamwork-section="sprint"]')?.getAttribute("aria-current")).toBeNull()
  })

  it("defaults the active row to the first section when the URL names none", () => {
    mount(<TeamworkSidebarNav />)
    expect(document.querySelector('[data-teamwork-section="sprint"]')?.getAttribute("aria-current")).toBe(
      "page",
    )
  })

  // Practice moved to its own sidebar; ResearchHub redirects these links there.
  it("has no Practice row, even for an old Practice-stage link", () => {
    nav.query = "section=workspace&stage=practice"
    mount(<TeamworkSidebarNav />)
    expect(document.querySelector('[data-teamwork-section="practice"]')).toBeNull()
    // The hub redirects this link to the Practice sidebar; until then the row it names is current.
    expect(document.querySelector('[data-teamwork-section="workspace"]')?.getAttribute("aria-current")).toBe("page")
  })

  it("renders Outlines Market under Team & Research and highlights it on /research/market routes", () => {
    nav.pathname = "/research/market"
    mount(<TeamworkSidebarNav />)
    const group = document.querySelector('[data-teamwork-group="Team & Research"]')
    const link = group?.querySelector<HTMLAnchorElement>('[data-teamwork-section="market"]')
    expect(link).not.toBeNull()
    expect(link?.getAttribute("href")).toBe("/research/market")
    expect(link?.textContent).toContain("Outlines Market")
    expect(link?.getAttribute("aria-current")).toBe("page")
    expect(document.querySelector('[data-teamwork-section="sprint"]')?.getAttribute("aria-current")).toBeNull()
  })
})
