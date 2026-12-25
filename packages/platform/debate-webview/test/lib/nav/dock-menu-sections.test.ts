/**
 * @fileoverview The mobile-coverage guard: every destination the desktop
 * sidebar links to is reachable from the app dock's Settings menu.
 *
 * Below `md` the sidebar does not render at all, so that menu is the whole
 * navigation. It used to be a hand-kept list, which is how the sidebar's
 * Debates section and its glossary/rankings pair ended up on desktop only.
 * These tests fail if a link is ever added to the sidebar tree without
 * reaching the menu.
 *
 * They also pin what the menu deliberately does *not* carry: no "Apps"
 * section restating the dock's icons and the whole feature catalog, with
 * `/practice/features` and `/docs` reached as single rows instead.
 */

import { describe, it, expect } from "vite-plus/test"
import {
  SIDEBAR_TOOL_SECTIONS,
  TOOLS_ROOT_HREF,
  VIDEOS_SECTION_DEBATE_LINKS,
} from "@debate-ai/videos/src/components/navigation/sidebar-nav/sidebar-tool-sections"
import {
  SIDEBAR_VIDEO_LINKS,
  VIDEO_REFERENCE_LINKS,
} from "@debate-ai/videos/src/components/navigation/sidebar-nav/sidebar-video-links"
import { FOOTER_LINKS } from "@debate-ai/videos/src/ui/layout/footer-links"
import {
  DOCK_MENU_HREFS,
  SIDEBAR_MENU_SECTIONS,
  SITE_LINKS,
} from "../../../src/lib/nav/dock-menu-sections"

describe("SIDEBAR_MENU_SECTIONS", () => {
  it("mirrors the sidebar's sections, in tree order", () => {
    expect(SIDEBAR_MENU_SECTIONS.map((section) => section.id)).toEqual([
      "videos",
      ...SIDEBAR_TOOL_SECTIONS.map((section) => section.id),
      "learning",
    ])
    expect(SIDEBAR_MENU_SECTIONS.some((section) => section.id === "coaching")).toBe(false)
  })

  it("lists Lectures, Forums, Homepage, Formats & Rules and Glossary under Learn, in that order", () => {
    const learning = SIDEBAR_MENU_SECTIONS.find((section) => section.id === "learning")!
    expect(learning.links.map((link) => [link.title, link.href])).toEqual([
      ["Lectures", "/lectures"],
      ["Forums", "/news"],
      ["Homepage", "/practice/features"],
      ["Formats & Rules", "/docs/debate-basics/formats-rules"],
      ["Glossary", "/docs/debate-basics/glossary"],
    ])
    expect(learning.links.find((link) => link.href === "/docs/debate-basics/formats-rules")?.hardNavigate).toBe(true)
    expect(learning.links.find((link) => link.href === "/docs/debate-basics/glossary")?.hardNavigate).toBe(true)
    expect(learning.links.some((link) => link.title === "Introduction" || link.href === "/docs")).toBe(false)
    const videos = SIDEBAR_MENU_SECTIONS.find((section) => section.id === "videos")!
    expect(videos.links.map((link) => link.href)).not.toContain("/docs/debate-basics/formats-rules")
    expect(videos.links.map((link) => link.href)).not.toContain("/practice/features")
    expect(videos.links.map((link) => link.href)).not.toContain("/lectures")
  })

  it("reaches every videos destination the sidebar links to", () => {
    for (const link of SIDEBAR_VIDEO_LINKS) {
      expect(DOCK_MENU_HREFS.has(link.href)).toBe(true)
    }
    for (const link of VIDEOS_SECTION_DEBATE_LINKS) {
      expect(DOCK_MENU_HREFS.has(link.href)).toBe(true)
    }
  })

  it("lists the former Debates tools under Debate, Watch Debates first", () => {
    const videos = SIDEBAR_MENU_SECTIONS.find((section) => section.id === "videos")!
    expect(videos.title).toBe("Debate")
    expect(videos.links.map((link) => [link.title, link.href])).toEqual([
      ...SIDEBAR_VIDEO_LINKS.map((link) => [link.title, link.href]),
      ...VIDEOS_SECTION_DEBATE_LINKS.map((link) => [link.title, link.href]),
    ])
    expect(videos.links[0]).toMatchObject({ title: "Watch Debates", href: "/videos/rounds" })
    for (const link of VIDEO_REFERENCE_LINKS) {
      expect(videos.links.map((row) => row.href)).not.toContain(link.href)
      const research = SIDEBAR_MENU_SECTIONS.find((section) => section.id === "research")!
      expect(research.links.map((row) => row.href)).not.toContain(link.href)
      expect(videos.links.map((row) => row.href)).toContain("/practice/debates")
    }
  })

  it("reaches every tool the nav tree links to", () => {
    for (const section of SIDEBAR_TOOL_SECTIONS) {
      // The section's flagship tool is always listed inside it as well.
      expect(DOCK_MENU_HREFS.has(section.href)).toBe(true)
      for (const tool of section.tools) {
        expect(DOCK_MENU_HREFS.has(tool.href)).toBe(true)
      }
    }
  })

  it("carries no Apps section restating the dock and the feature catalog", () => {
    // The dock's own four icons sit right beside this menu, and the catalog
    // they belonged to is reached from the command palette now — not a
    // submenu of per-category submenus inside the Settings menu.
    expect(SIDEBAR_MENU_SECTIONS.some((section) => section.id === "apps")).toBe(false)
    expect(SIDEBAR_MENU_SECTIONS.some((section) => section.title === "Apps")).toBe(false)
  })

  it("leaves the feature catalog out of Site Links", () => {
    // The footer's "Features" row was retired; the catalog is reached from
    // the command palette's "All Features" entry instead.
    expect(SITE_LINKS.map((link) => link.url)).not.toContain("/practice/features")
  })

  it("reaches the help docs", () => {
    // `/docs/features` is the help site's features index, rendered without the
    // app shell — the menu reaches it with a full page load, like an external
    // link.
    expect(SITE_LINKS.map((link) => link.url)).toContain("/docs/features")
    expect(DOCK_MENU_HREFS.has("/docs/features")).toBe(true)
  })

  it("drops the rows the menu deliberately no longer carries", () => {
    // `/tools` and its groups: the menu is navigation, and every tool it used
    // to list is already under Debates or Research.
    expect(DOCK_MENU_HREFS.has(TOOLS_ROOT_HREF)).toBe(false)
  })

  it("carries every footer link in one Site Links category", () => {
    // Site and debate-community links are not split into two submenus.
    expect(SITE_LINKS).toEqual(FOOTER_LINKS)
    for (const link of FOOTER_LINKS) {
      expect(DOCK_MENU_HREFS.has(link.url)).toBe(true)
    }
  })

  it("gives every section and every link a title and an icon", () => {
    for (const section of SIDEBAR_MENU_SECTIONS) {
      expect(section.title.length).toBeGreaterThan(0)
      expect(section.icon).toBeTruthy()
      expect(section.links.length).toBeGreaterThan(0)
      for (const link of section.links) {
        expect(link.href.startsWith("/")).toBe(true)
        expect(link.title.length).toBeGreaterThan(0)
        expect(link.icon).toBeTruthy()
      }
    }
  })

  it("does not repeat a destination inside one section's rows", () => {
    for (const section of SIDEBAR_MENU_SECTIONS) {
      const hrefs = section.links.map((link) => link.href)
      expect(new Set(hrefs).size).toBe(hrefs.length)
    }
  })
})
