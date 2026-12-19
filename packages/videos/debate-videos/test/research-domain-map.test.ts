/**
 * @fileoverview Covers the merge of philosophical / critique / public-policy
 * taxonomies into research domains: every source label maps, no resolution is
 * dropped, and new domains only appear when needed.
 */

import { describe, expect, it } from "vite-plus/test"

import { CRITIQUE_RESOLUTIONS } from "../src/lib/critique-resolutions/critique-resolutions"
import { POLICY_RESOLUTIONS } from "../src/lib/policy-resolutions/policy-resolutions"
import { TOPIC_AREAS, TOPIC_RESOLUTIONS } from "../src/lib/topic-areas/topic-areas"
import {
  CRITIQUE_SECTION_TO_DOMAIN,
  POLICY_AREA_TO_DOMAIN,
  VALUE_CATEGORY_TO_DOMAIN,
  assertResearchDomainCoverage,
  countResolutionsByResearchDomain,
  researchDomainForCritique,
  researchDomainForPolicy,
  researchDomainForValue,
  researchDomainsWithResolutions,
} from "../src/lib/topic-areas/research-domain-map"
import { VALUE_RESOLUTIONS } from "../src/lib/value-resolutions/value-resolutions"

describe("research-domain-map", () => {
  it("maps every philosophical, critique and policy label onto a known domain", () => {
    expect(() => assertResearchDomainCoverage()).not.toThrow()
    expect(Object.keys(VALUE_CATEGORY_TO_DOMAIN)).toHaveLength(28)
    expect(Object.keys(CRITIQUE_SECTION_TO_DOMAIN)).toHaveLength(5)
    expect(Object.keys(POLICY_AREA_TO_DOMAIN)).toHaveLength(11)
  })

  it("preserves every resolution in the combined domain counts", () => {
    const counts = countResolutionsByResearchDomain()
    const total = Object.values(counts).reduce((a, b) => a + b, 0)
    expect(total).toBe(
      VALUE_RESOLUTIONS.length +
        CRITIQUE_RESOLUTIONS.length +
        POLICY_RESOLUTIONS.length +
        TOPIC_RESOLUTIONS.length,
    )
    expect(total).toBe(700 + 20 + 32 + 642)
  })

  it("files overlapping lists into existing domains and only adds Animal, Religion and Culture", () => {
    expect(VALUE_CATEGORY_TO_DOMAIN["Nuclear Ethics, Energy, and Security"]).toBe("Nuclear Policy")
    expect(POLICY_AREA_TO_DOMAIN["Nuclear Policy"]).toBe("Nuclear Policy")
    expect(VALUE_CATEGORY_TO_DOMAIN["Animal Ethics and the Moral Community"]).toBe(
      "Animal Rights & Moral Status",
    )
    expect(VALUE_CATEGORY_TO_DOMAIN["Religion, Reason, and Secular Authority"]).toBe(
      "Religion, Faith & Secular Society",
    )
    expect(VALUE_CATEGORY_TO_DOMAIN["Culture, Sport, and Shared Goods"]).toBe(
      "Culture, Sport & Shared Goods",
    )
    expect(CRITIQUE_SECTION_TO_DOMAIN["The State, Sovereignty, and Political Authority"]).toBe(
      "Political & Civic Philosophy",
    )
    const promoted = ["Animal Rights & Moral Status", "Religion, Faith & Secular Society", "Culture, Sport & Shared Goods"]
    for (const name of promoted) {
      expect(TOPIC_AREAS.some((a) => a.name === name), name).toBe(true)
    }
  })

  it("exposes emoji-titled domains that actually hold resolutions", () => {
    const domains = researchDomainsWithResolutions()
    expect(domains.length).toBeGreaterThanOrEqual(40)
    expect(domains.every((d) => d.emoji && d.name)).toBe(true)
    expect(researchDomainForValue(VALUE_RESOLUTIONS[0]!)).toBe("Nuclear Policy")
    expect(researchDomainForCritique(CRITIQUE_RESOLUTIONS[0]!)).toBe("Civil Liberties & Human Rights")
    expect(researchDomainForPolicy(POLICY_RESOLUTIONS[0]!)).toBe("Nuclear Policy")
  })
})
