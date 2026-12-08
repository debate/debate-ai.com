/**
 * @fileoverview Covers the 700 philosophical resolutions data, its search /
 * grouping helpers and the explorer section on the Topics & Statistics page.
 */

import { describe, it, expect } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { createElement } from "react"
import {
  VALUE_CATEGORIES,
  VALUE_RESOLUTIONS,
  countValueResolutions,
  groupValueResolutions,
  resolutionPrefix,
  searchValueResolutions,
} from "../src/lib/value-resolutions/value-resolutions"
import {
  TOPIC_RESOLUTIONS,
  groupTopicResolutions,
  searchTopicResolutions,
} from "../src/lib/topic-areas/topic-areas"
import {
  PAGE_SIZE,
  ValueResolutionsExplorer,
  valueResolutionSignupHref,
} from "../src/components/topic-explorer/ValueResolutionsExplorer"

describe("value resolutions data", () => {
  it("has all 700 resolutions with unique ids and source numbers, a Pro and a Con", () => {
    expect(VALUE_RESOLUTIONS).toHaveLength(700)
    expect(new Set(VALUE_RESOLUTIONS.map((r) => r.id)).size).toBe(700)
    expect(new Set(VALUE_RESOLUTIONS.map((r) => r.source)).size).toBe(700)
    for (const r of VALUE_RESOLUTIONS) {
      expect(r.id).toMatch(/^[A-Za-z]+\.\d+$/)
      expect(r.title).toBeTruthy()
      expect(r.resolution).toMatch(/\.$/)
      expect(r.resolution).not.toMatch(/should to /)
      expect(r.pro).toBeTruthy()
      expect(r.con).toBeTruthy()
    }
  })

  it("numbers each category from 1 under one prefix", () => {
    for (const { resolutions } of groupValueResolutions(VALUE_RESOLUTIONS)) {
      const prefixes = new Set(resolutions.map(resolutionPrefix))
      expect(prefixes.size).toBe(1)
      expect(resolutions.map((r) => Number(r.id.split(".")[1]))).toEqual(resolutions.map((_, i) => i + 1))
    }
  })

  it("lists the 28 categories, Nuclear first", () => {
    expect(VALUE_CATEGORIES).toHaveLength(28)
    expect(VALUE_CATEGORIES[0]).toBe("Nuclear Ethics, Energy, and Security")
    const counts = countValueResolutions()
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(700)
    expect(counts["Knowledge, Truth, and the Purposes of Education"]).toBe(69)
  })
})

describe("searchValueResolutions", () => {
  it("needs every word to match", () => {
    expect(searchValueResolutions("nuclear waste").map((r) => r.id)).toContain("Nuke.2")
    expect(searchValueResolutions("nuclear zzzz")).toHaveLength(0)
  })

  it("finds a resolution by its id", () => {
    expect(searchValueResolutions("nuke.3").map((r) => r.id)).toContain("Nuke.3")
  })

  it("searches the Con text too", () => {
    expect(searchValueResolutions("duties to future generations").length).toBeGreaterThan(0)
  })

  it("filters by category", () => {
    const category = VALUE_CATEGORIES[1]
    const hits = searchValueResolutions("", category)
    expect(hits).toHaveLength(countValueResolutions()[category])
    expect(hits.every((r) => r.category === category)).toBe(true)
  })

  it("returns everything for an empty query", () => {
    expect(searchValueResolutions("   ")).toHaveLength(700)
  })
})

describe("topic-area resolutions in the combined list", () => {
  it("keeps all 636 topic-area resolutions, grouped under their research domain", () => {
    expect(TOPIC_RESOLUTIONS).toHaveLength(636)
    const groups = groupTopicResolutions(TOPIC_RESOLUTIONS)
    expect(groups.reduce((n, g) => n + g.resolutions.length, 0)).toBe(636)
    for (const g of groups) {
      expect(g.resolutions.every((r) => r.area === g.area.name)).toBe(true)
      const years = g.resolutions.map((r) => r.year)
      expect(years).toEqual([...years].sort((a, b) => b - a))
    }
  })

  it("searches the resolution, area, year and format label", () => {
    const sample = TOPIC_RESOLUTIONS[TOPIC_RESOLUTIONS.length - 1]
    expect(searchTopicResolutions(String(sample.year)).length).toBeGreaterThan(0)
    expect(searchTopicResolutions("public forum").every((r) => r.format === "pf")).toBe(true)
    expect(searchTopicResolutions("", sample.area).every((r) => r.area === sample.area)).toBe(true)
    expect(searchTopicResolutions("zzzzzz")).toHaveLength(0)
  })

  it("shows a research domain's resolutions under its heading once its chip is chosen", () => {
    const html = renderToStaticMarkup(createElement(ValueResolutionsExplorer))
    const first = groupTopicResolutions(TOPIC_RESOLUTIONS)[0]
    expect(html).toContain(first.resolutions[0].topic.replace(/&/g, "&amp;").replace(/'/g, "&#x27;").replace(/"/g, "&quot;"))
  })
})

describe("ValueResolutionsExplorer", () => {
  it("renders the first page with ids and sign-up links, without Pro / Con body text", () => {
    const html = renderToStaticMarkup(createElement(ValueResolutionsExplorer))
    expect(html).toContain("Nuke.1")
    expect(html).toContain("Resolved: Society should go nuclear.")
    expect(html).toContain("Debate this topic")
    expect(html).toContain("/practice/debates?section=topics")
    expect(html).not.toContain("protection against catastrophic harm")
    expect(html).not.toMatch(/>Pro</)
    expect(html).not.toMatch(/>Con</)
    expect(html).toContain(`Show more (${700 + TOPIC_RESOLUTIONS.length - 2 * PAGE_SIZE} left)`)
    expect(html).toContain("700 philosophical and 636 topic-area resolutions")
    expect(html.toLowerCase()).not.toContain("idebate")
  })

  it("links a resolution to its Practice Debates sign-up", () => {
    const href = valueResolutionSignupHref(VALUE_RESOLUTIONS[0])
    const params = new URL(href, "https://x.test").searchParams
    expect(params.get("section")).toBe("topics")
    expect(params.get("topic")).toBe("Society should go nuclear.")
    expect(params.get("source")).toBe("Value resolution Nuke.1")
  })
})
