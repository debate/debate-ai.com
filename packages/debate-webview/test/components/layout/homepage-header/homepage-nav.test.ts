/**
 * @fileoverview Pins the homepage mega-menu destinations: Explore categories
 * (Debate / Research / Learn), Apps column, and that every href is a real
 * Debate route or outside link (not Spaceship product names).
 */

import { describe, expect, it } from "vitest"
import {
  HOMEPAGE_APPS_LINKS,
  HOMEPAGE_BAR,
  HOMEPAGE_MEGA_CATEGORIES,
  HOMEPAGE_NAV_HREFS,
} from "../../../../src/components/layout/homepage-header/homepage-nav"

describe("homepage-nav", () => {
  it("lists Explore, Pricing, and About in that order", () => {
    expect(HOMEPAGE_BAR.map((item) => item.label)).toEqual([
      "Explore",
      "Pricing",
      "About",
    ])
  })

  it("gives Pricing no dropdown links", () => {
    const pricing = HOMEPAGE_BAR.find((item) => item.id === "pricing")
    expect(pricing?.variant).toBe("none")
    expect(pricing?.links).toBeUndefined()
  })

  it("builds Debate / Research / Learn categories matching footer and sidebar", () => {
    expect(HOMEPAGE_MEGA_CATEGORIES.map((c) => c.label)).toEqual([
      "Debate",
      "Research",
      "Learn",
    ])
    const debate = HOMEPAGE_MEGA_CATEGORIES.find((c) => c.id === "debate")
    expect(debate?.links.map((l) => l.title)).toEqual([
      "Watch Debates",
      "Live Debate",
      "Practice",
      "Tournaments",
      "Rankings",
    ])
    const research = HOMEPAGE_MEGA_CATEGORIES.find((c) => c.id === "research")
    expect(research?.links.map((l) => [l.title, l.href])).toEqual([
      ["Researchers", "/research/agents"],
      ["Teamwork", "/research"],
      ["Shared Cites", "/research/cards"],
      ["My Outlines", "/reason-editor"],
      ["Topics", "/topics"],
    ])
    const learn = HOMEPAGE_MEGA_CATEGORIES.find((c) => c.id === "learn")
    expect(learn?.links.map((l) => l.title)).toContain("Introduction")
    expect(learn?.links.map((l) => l.title)).toContain("AI Journal")
    expect(learn?.links.map((l) => l.title)).toContain("Forums")
  })

  it("includes an Apps secondary column from dock destinations", () => {
    expect(HOMEPAGE_APPS_LINKS.map((l) => l.title)).toEqual([
      "Videos",
      "Shared",
      "Debate",
      "Research",
    ])
    expect(HOMEPAGE_APPS_LINKS.map((l) => l.href)).toEqual([
      "/videos",
      "/research/cards",
      "/debate",
      "/research/docs",
    ])
  })

  it("uses Debate destinations, not Spaceship product names", () => {
    const blob = JSON.stringify({
      bar: HOMEPAGE_BAR,
      categories: HOMEPAGE_MEGA_CATEGORIES,
      apps: HOMEPAGE_APPS_LINKS,
    })
    expect(blob).not.toMatch(/Spaceship/i)
    expect(blob).not.toMatch(/Spacemail/i)
    expect(blob).not.toMatch(/Untitled/i)
    for (const href of HOMEPAGE_NAV_HREFS) {
      expect(href.startsWith("/") || href.startsWith("http")).toBe(true)
    }
    expect(HOMEPAGE_NAV_HREFS).toContain("/docs")
    expect(HOMEPAGE_NAV_HREFS).toContain("/debate")
    expect(HOMEPAGE_NAV_HREFS).toContain("/about")
    expect(HOMEPAGE_NAV_HREFS).toContain("/journal")
    expect(HOMEPAGE_NAV_HREFS).toContain("/practice/debates")
  })

  it("marks docs and journal destinations for a full page load", () => {
    const learn = HOMEPAGE_MEGA_CATEGORIES.find((c) => c.id === "learn")
    const docs = learn?.links.find((l) => l.href === "/docs")
    const journal = learn?.links.find((l) => l.href === "/journal")
    expect(docs?.hardNavigate).toBe(true)
    expect(journal?.hardNavigate).toBe(true)
    expect(
      learn?.links
        .filter((l) => l.href.startsWith("/docs") || l.href === "/journal")
        .every((l) => l.hardNavigate),
    ).toBe(true)
  })
})
