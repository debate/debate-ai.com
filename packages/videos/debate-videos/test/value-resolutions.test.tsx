/**
 * @fileoverview Covers the 700 philosophical resolutions data, its search /
 * grouping helpers and the explorer section on the Topics page — including
 * critique and public-policy sets filed under research domains.
 */

import { describe, it, expect } from "vite-plus/test"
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
  CRITIQUE_RESOLUTIONS,
  CRITIQUE_SECTIONS,
  groupCritiqueResolutions,
  searchCritiqueResolutions,
} from "../src/lib/critique-resolutions/critique-resolutions"
import {
  POLICY_AREAS,
  POLICY_RESOLUTIONS,
  groupPolicyResolutions,
  searchPolicyResolutions,
} from "../src/lib/policy-resolutions/policy-resolutions"
import {
  TOPIC_RESOLUTIONS,
  groupTopicResolutions,
  searchTopicResolutions,
} from "../src/lib/topic-areas/topic-areas"
import {
  countResolutionsByResearchDomain,
  researchDomainForValue,
  researchDomainsWithResolutions,
} from "../src/lib/topic-areas/research-domain-map"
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

describe("critique and policy resolutions from the docs pages", () => {
  it("has 20 critique belief resolutions across their sections", () => {
    expect(CRITIQUE_RESOLUTIONS).toHaveLength(20)
    expect(CRITIQUE_SECTIONS.length).toBeGreaterThan(0)
    expect(CRITIQUE_RESOLUTIONS[0]?.id).toBe("Crit.1")
    expect(CRITIQUE_RESOLUTIONS[0]?.resolution).toContain("Liberation requires transforming power")
    expect(groupCritiqueResolutions(CRITIQUE_RESOLUTIONS).reduce((n, g) => n + g.resolutions.length, 0)).toBe(20)
  })

  it("has 32 public policy resolutions across their areas", () => {
    expect(POLICY_RESOLUTIONS).toHaveLength(32)
    expect(POLICY_AREAS).toContain("Nuclear Policy")
    expect(POLICY_RESOLUTIONS[0]?.id).toBe("Pol.1")
    expect(groupPolicyResolutions(POLICY_RESOLUTIONS).reduce((n, g) => n + g.resolutions.length, 0)).toBe(32)
  })

  it("searches critique Affirmative / Negative text and policy Pro / Con text", () => {
    expect(searchCritiqueResolutions("contestable").map((r) => r.id)).toContain("Crit.1")
    expect(searchPolicyResolutions("Ambiguity about first use").map((r) => r.id)).toContain("Pol.1")
  })
})

describe("topic-area resolutions in the combined list", () => {
  it("keeps all 642 topic-area resolutions, grouped under their research domain", () => {
    expect(TOPIC_RESOLUTIONS).toHaveLength(642)
    const groups = groupTopicResolutions(TOPIC_RESOLUTIONS)
    expect(groups.reduce((n, g) => n + g.resolutions.length, 0)).toBe(642)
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

  it("shows a research domain's resolutions under its heading once listed", () => {
    const html = renderToStaticMarkup(createElement(ValueResolutionsExplorer))
    const first = researchDomainsWithResolutions()[0]
    expect(html).toContain(first.name.replace(/&/g, "&amp;"))
    expect(html).toContain(`${first.emoji} ${first.name}`.replace(/&/g, "&amp;"))
  })
})

describe("ValueResolutionsExplorer", () => {
  it("renders research-domain chips only, with ids and sign-up links, without Pro / Con body text", () => {
    const html = renderToStaticMarkup(createElement(ValueResolutionsExplorer))
    const total = 700 + 20 + 32 + TOPIC_RESOLUTIONS.length
    const domains = researchDomainsWithResolutions()
    const firstDomains = domains.slice(0, PAGE_SIZE)
    const shownCount = firstDomains.reduce((n, d) => n + (countResolutionsByResearchDomain()[d.name] ?? 0), 0)
    const remaining = total - shownCount
    const remainingDomains = domains.length - PAGE_SIZE

    expect(html).toContain("Research domains")
    expect(html).not.toContain("Philosophical categories")
    expect(html).not.toContain("Critique questions")
    expect(html).not.toContain(">Public policy<")
    expect(html).toContain("Edu.1")
    expect(html).toContain("Debate this topic")
    expect(html).toContain("/practice/debates?section=topics")
    expect(html).not.toContain("protection against catastrophic harm")
    expect(html).not.toMatch(/>Pro</)
    expect(html).not.toMatch(/>Con</)
    expect(html).not.toMatch(/>Affirmative</)
    expect(html).not.toMatch(/>Negative</)
    expect(html).toContain(`Show more (${remaining} left across ${remainingDomains} domains)`)
    expect(html).toContain(`${total} resolutions across ${domains.length} research domains`)
    expect(html.toLowerCase()).not.toContain("idebate")
    expect(researchDomainForValue(VALUE_RESOLUTIONS[0]!)).toBe("Nuclear Policy")
  })

  it("links a resolution to its Practice Debates sign-up", () => {
    const href = valueResolutionSignupHref(VALUE_RESOLUTIONS[0])
    const params = new URL(href, "https://x.test").searchParams
    expect(params.get("section")).toBe("topics")
    expect(params.get("topic")).toBe("Society should go nuclear.")
    expect(params.get("source")).toBe("Value resolution Nuke.1")
  })
})
