/**
 * @fileoverview Pins the homepage mega-menu destinations: top-level labels,
 * Resources featured posts, and that every href is a real Debate route or
 * outside link (not Untitled UI product names).
 */

import { describe, expect, it } from "vitest"
import {
  HOMEPAGE_NAV,
  HOMEPAGE_NAV_HREFS,
} from "../../../../src/components/layout/homepage-header/homepage-nav"

describe("homepage-nav", () => {
  it("lists Products, Services, Pricing, Resources, and About in that order", () => {
    expect(HOMEPAGE_NAV.map((item) => item.label)).toEqual([
      "Products",
      "Services",
      "Pricing",
      "Resources",
      "About",
    ])
  })

  it("gives Pricing no dropdown links", () => {
    const pricing = HOMEPAGE_NAV.find((item) => item.id === "pricing")
    expect(pricing?.variant).toBe("none")
    expect(pricing?.links).toBeUndefined()
  })

  it("builds a Resources mega menu with icon links and featured posts", () => {
    const resources = HOMEPAGE_NAV.find((item) => item.id === "resources")
    expect(resources?.variant).toBe("resources")
    expect(resources?.links?.length).toBeGreaterThan(3)
    expect(resources?.featured?.heading).toBe("Latest from Debate")
    expect(resources?.featured?.posts.length).toBeGreaterThan(1)
    expect(resources?.featured?.posts.every((p) => p.href.startsWith("/"))).toBe(true)
  })

  it("uses Debate destinations, not Untitled product names", () => {
    const blob = JSON.stringify(HOMEPAGE_NAV)
    expect(blob).not.toMatch(/Untitled/i)
    expect(blob).not.toMatch(/Untitled UI/i)
    for (const href of HOMEPAGE_NAV_HREFS) {
      expect(href.startsWith("/") || href.startsWith("http")).toBe(true)
    }
    expect(HOMEPAGE_NAV_HREFS).toContain("/docs")
    expect(HOMEPAGE_NAV_HREFS).toContain("/debate")
    expect(HOMEPAGE_NAV_HREFS).toContain("/about")
    expect(HOMEPAGE_NAV_HREFS).toContain("/journal/critiques")
  })

  it("marks docs and journal destinations for a full page load", () => {
    const resources = HOMEPAGE_NAV.find((item) => item.id === "resources")
    const docs = resources?.links?.find((l) => l.href === "/docs")
    expect(docs?.hardNavigate).toBe(true)
    expect(resources?.featured?.viewAllHardNavigate).toBe(true)
    expect(resources?.featured?.posts.every((p) => p.hardNavigate)).toBe(true)
  })
})
