/**
 * @fileoverview Pins the homepage mega-menu destinations: topbar categories
 * (Research / Learn / Debate), Apps column, and that every href is a real
 * Debate route or outside link (not Spaceship product names).
 */

import { describe, expect, it } from "vite-plus/test"
import {
  HOMEPAGE_APPS_LINKS,
  HOMEPAGE_BAR,
  HOMEPAGE_MEGA_CATEGORIES,
  HOMEPAGE_MEGA_SIDE_IMAGES,
  HOMEPAGE_NAV_HREFS,
} from "../../../../src/components/layout/homepage-header/homepage-nav"
import { README_SHOWCASE } from "../../../../src/lib/ui/features/readme-media"

describe("homepage-nav", () => {
  it("lists Research, Learn, Debate, then About without Pricing", () => {
    expect(HOMEPAGE_BAR.map((item) => item.label)).toEqual([
      "Research",
      "Learn",
      "Debate",
      "About",
    ])
    expect(HOMEPAGE_BAR.find((item) => item.id === "pricing")).toBeUndefined()
    expect(HOMEPAGE_BAR.find((item) => item.id === "explore")).toBeUndefined()
  })

  it("builds Research / Learn / Debate categories matching footer and sidebar", () => {
    expect(HOMEPAGE_MEGA_CATEGORIES.map((c) => c.label)).toEqual([
      "Research",
      "Learn",
      "Debate",
    ])
    const research = HOMEPAGE_MEGA_CATEGORIES.find((c) => c.id === "research")
    expect(research?.links.map((l) => [l.title, l.href])).toEqual([
      ["My Outlines", "/reason-editor"],
      ["Researchers", "/research/agents"],
      ["Teamwork", "/research"],
      ["Shared Cites", "/research/cards"],
      ["Topics", "/topics"],
    ])
    const learn = HOMEPAGE_MEGA_CATEGORIES.find((c) => c.id === "learn")
    expect(learn?.links.map((l) => l.title)).toContain("Introduction")
    expect(learn?.links.map((l) => l.title)).toContain("AI Journal")
    expect(learn?.links.map((l) => l.title)).toContain("Blog")
    expect(learn?.links.map((l) => l.title)).toContain("Forums")
    const debate = HOMEPAGE_MEGA_CATEGORIES.find((c) => c.id === "debate")
    expect(debate?.links.map((l) => l.title)).toEqual([
      "Watch Debates",
      "Live Debate",
      "Practice",
      "Tournaments",
      "Rankings",
    ])
  })

  it("wires each mega topbar item to its category panel", () => {
    for (const item of HOMEPAGE_BAR.filter((i) => i.variant === "mega")) {
      expect(item.categoryId).toBe(item.id)
      expect(HOMEPAGE_MEGA_CATEGORIES.some((c) => c.id === item.categoryId)).toBe(true)
    }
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

  it("reuses the four homepage workspace Imgur screenshots in the mega side area", () => {
    expect(HOMEPAGE_MEGA_SIDE_IMAGES.map((image) => image.src)).toEqual(
      README_SHOWCASE.map((workspace) => workspace.image),
    )
    expect(HOMEPAGE_MEGA_SIDE_IMAGES.map((image) => image.src)).toEqual([
      "https://i.imgur.com/eIQB4Sp.png",
      "https://i.imgur.com/VbJF0Bx.png",
      "https://i.imgur.com/6GGd87d.png",
      "https://i.imgur.com/aTwWxWz.png",
    ])
    expect(HOMEPAGE_MEGA_SIDE_IMAGES.map((image) => [image.title, image.href])).toEqual(
      HOMEPAGE_APPS_LINKS.map((link) => [link.title, link.href]),
    )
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
    expect(HOMEPAGE_NAV_HREFS).toContain("/blog")
    expect(HOMEPAGE_NAV_HREFS).toContain("/practice/debates")
  })

  it("marks docs and journal destinations for a full page load", () => {
    const learn = HOMEPAGE_MEGA_CATEGORIES.find((c) => c.id === "learn")
    const docs = learn?.links.find((l) => l.href === "/docs")
    const journal = learn?.links.find((l) => l.href === "/journal")
    const blog = learn?.links.find((l) => l.href === "/blog")
    expect(docs?.hardNavigate).toBe(true)
    expect(journal?.hardNavigate).toBe(true)
    expect(blog?.hardNavigate).toBe(true)
    expect(
      learn?.links
        .filter((l) => l.href.startsWith("/docs") || l.href === "/journal" || l.href === "/blog")
        .every((l) => l.hardNavigate),
    ).toBe(true)
  })
})
