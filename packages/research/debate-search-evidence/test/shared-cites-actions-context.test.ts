// @vitest-environment node
/**
 * @fileoverview Shared Cites → MDX page-tools context builders.
 */

import { describe, expect, it } from "vite-plus/test"
import {
  buildSharedCitesActionsContext,
  sharedCitesBreadcrumbs,
  sharedCitesCardMarkdown,
  sharedCitesPageKey,
} from "../src/lib/shared-cites-actions-context"

const card = {
  id: 42,
  category: "DA",
  researchField: "Energy",
  argBlock: "Warming",
  summary: "Warming is bad",
  cite_short: "Smith 24",
  cite: "Smith 2024, Prof",
  highlightLength: 10,
  textLength: 100,
  word_count: 20,
  html: "<p>Cut <mark>text</mark> here</p>",
  tag: "Warming causes extinction",
  year: "2024",
  sourceUrl: "https://example.com/a",
}

describe("sharedCitesCardMarkdown", () => {
  it("includes the tag, cite, and body", () => {
    const md = sharedCitesCardMarkdown(card)
    expect(md).toContain("# Warming causes extinction")
    expect(md).toContain("Smith 2024")
    expect(md).toMatch(/==text==|text/)
  })
})

describe("sharedCitesPageKey", () => {
  it("prefers a cite permalink when the slug can be built", () => {
    const key = sharedCitesPageKey(card)
    expect(key.startsWith("/cite/") || key.includes("card-42")).toBe(true)
  })

  it("falls back for an empty selection", () => {
    expect(sharedCitesPageKey(null)).toBe("/research/cards")
  })
})

describe("sharedCitesBreadcrumbs", () => {
  it("lists category through tag", () => {
    const crumbs = sharedCitesBreadcrumbs(card)
    expect(crumbs.map((c) => c.name)).toEqual([
      "DA",
      "Energy",
      "Warming",
      "Warming causes extinction",
    ])
  })
})

describe("buildSharedCitesActionsContext", () => {
  it("wires previous and next neighbours from the result list", () => {
    const a = { ...card, id: 1, tag: "A", cite_short: "Aaa 21", cite: "Aaa 2021" }
    const b = { ...card, id: 2, tag: "B", cite_short: "Bbb 22", cite: "Bbb 2022" }
    const c = { ...card, id: 3, tag: "C", cite_short: "Ccc 23", cite: "Ccc 2023" }
    const ctx = buildSharedCitesActionsContext({
      selectedResult: b,
      searchResults: [a, b, c],
      selectedIndex: 1,
      markdownUrl: "blob:test",
    })
    expect(ctx.card?.id).toBe(2)
    expect(ctx.markdownUrl).toBe("blob:test")
    expect(ctx.neighbours.previous?.name).toBe("A")
    expect(ctx.neighbours.next?.name).toBe("C")
    expect(ctx.neighbours.previous?.url).toMatch(/^\/cite\//)
    expect(ctx.outline).toEqual([])
  })

  it("passes through a compiled MDX outline for Navigation", () => {
    const outline = [{ title: "Evidence", url: "#evidence", depth: 2 }]
    const ctx = buildSharedCitesActionsContext({
      selectedResult: card,
      markdownUrl: "blob:test",
      outline,
    })
    expect(ctx.outline).toEqual(outline)
  })
})
