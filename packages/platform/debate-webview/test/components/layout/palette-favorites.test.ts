import { describe, expect, it } from "vite-plus/test"
import { MAX_FAVORITE_TOOLS } from "@debate-ai/round"
import {
  favoriteToggleMessage,
  favoriteToggleOutcome,
  isFavoriteShortcut,
  starrableToolHrefs,
  toolHrefFromPaletteValue,
} from "../../../src/components/layout/command-palette/palette-favorites"
import { ALL_TOOLS } from "../../../src/routes/tools/tool-groups"

const key = (k: string, mods: Partial<Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey", boolean>> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
})

describe("starrableToolHrefs", () => {
  it("keeps plain paths and section tools, and drops other queries and URLs", () => {
    const set = starrableToolHrefs([
      "/rank",
      "/research?section=programs",
      "/research/docs",
      "/research?tab=programs",
      "/research?section=programs&x=1",
      "https://x.test/a",
    ])
    expect([...set]).toEqual(["/rank", "/research?section=programs", "/research/docs"])
  })

  it("lets every catalog tool be starred, the section tools included", () => {
    const hrefs = ALL_TOOLS.map((t) => t.href)
    const set = starrableToolHrefs(hrefs)
    expect(hrefs.filter((href) => !set.has(href))).toEqual([])
    expect(set.has("/research?section=ai-coach")).toBe(true)
  })

  it("covers the catalog tools whose pages have no ToolPageHeader", () => {
    const set = starrableToolHrefs(ALL_TOOLS.map((t) => t.href))
    for (const href of [
      "/rank",
      "/news",
      "/research",
      "/practice/debates",
      "/reason-editor",
      "/research/docs",
      "/research/agents",
      "/research/market",
    ]) {
      expect(set.has(href)).toBe(true)
    }
  })
})

describe("toolHrefFromPaletteValue", () => {
  const starrable = new Set(["/research", "/research/docs", "/rank"])

  it("reads a search result, whose value is the href", () => {
    expect(toolHrefFromPaletteValue("/research/docs", starrable)).toBe("/research/docs")
  })

  it("reads a section tool's row, whose href carries ?section=", () => {
    const withSection = new Set([...starrable, "/research?section=ai-coach"])
    expect(toolHrefFromPaletteValue("/research?section=ai-coach", withSection)).toBe("/research?section=ai-coach")
    expect(toolHrefFromPaletteValue("fav-/research?section=ai-coach", withSection)).toBe("/research?section=ai-coach")
  })

  it("strips a browse row's group prefix", () => {
    expect(toolHrefFromPaletteValue("fav-/research", starrable)).toBe("/research")
    expect(toolHrefFromPaletteValue("recent-/rank", starrable)).toBe("/rank")
    expect(toolHrefFromPaletteValue("Research & Prep-/research/docs", starrable)).toBe("/research/docs")
  })

  it("returns null for rows that aren't starrable tools", () => {
    expect(toolHrefFromPaletteValue("go-/settings", starrable)).toBeNull()
    expect(toolHrefFromPaletteValue("/settings", starrable)).toBeNull()
    expect(toolHrefFromPaletteValue("saved-doc-42", starrable)).toBeNull()
    expect(toolHrefFromPaletteValue("video-abc", starrable)).toBeNull()
    expect(toolHrefFromPaletteValue("", starrable)).toBeNull()
    expect(toolHrefFromPaletteValue("-/rank", starrable)).toBeNull()
  })
})

describe("isFavoriteShortcut", () => {
  it("matches Ctrl-D and Cmd-D, either case", () => {
    expect(isFavoriteShortcut(key("d", { ctrlKey: true }))).toBe(true)
    expect(isFavoriteShortcut(key("D", { metaKey: true }))).toBe(true)
  })

  it("ignores plain D and other modifier combinations", () => {
    expect(isFavoriteShortcut(key("d"))).toBe(false)
    expect(isFavoriteShortcut(key("d", { ctrlKey: true, shiftKey: true }))).toBe(false)
    expect(isFavoriteShortcut(key("d", { metaKey: true, altKey: true }))).toBe(false)
    expect(isFavoriteShortcut(key("k", { ctrlKey: true }))).toBe(false)
  })
})

describe("favoriteToggleOutcome / favoriteToggleMessage", () => {
  it("adds, removes, and refuses when the list is full", () => {
    expect(favoriteToggleOutcome([], "/rank")).toBe("added")
    expect(favoriteToggleOutcome(["/rank"], "/rank")).toBe("removed")
    const full = Array.from({ length: MAX_FAVORITE_TOOLS }, (_, i) => `/t${i}`)
    expect(favoriteToggleOutcome(full, "/rank")).toBe("full")
    // A full list can still lose a star.
    expect(favoriteToggleOutcome(full, "/t3")).toBe("removed")
  })

  it("says what happened", () => {
    expect(favoriteToggleMessage("Rankings", "added")).toBe("Added Rankings to favorites")
    expect(favoriteToggleMessage("Rankings", "removed")).toBe("Removed Rankings from favorites")
    expect(favoriteToggleMessage("Rankings", "full")).toContain(`${MAX_FAVORITE_TOOLS} tools`)
  })
})
