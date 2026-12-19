/**
 * @fileoverview Pure ranking helpers for Response AI caselist grounding.
 */
import { describe, expect, it } from "vite-plus/test"
import {
  buildSimilarAffEvidence,
  isAffCiteTitle,
  isOffcaseCiteTitle,
  keywordMatchScore,
} from "../similar-aff-responses"

describe("cite title classifiers", () => {
  it("recognizes aff and offcase wiki titles", () => {
    expect(isAffCiteTitle("1AC - Space Col")).toBe(true)
    expect(isAffCiteTitle("AC - Healthcare")).toBe(true)
    expect(isOffcaseCiteTitle("Politics DA")).toBe(true)
    expect(isOffcaseCiteTitle("States CP")).toBe(true)
    expect(isOffcaseCiteTitle("1AC - Space")).toBe(false)
  })
})

describe("keywordMatchScore", () => {
  it("counts overlapping keywords", () => {
    expect(keywordMatchScore("Space colonization aff", ["space", "politics"])).toBe(1)
    expect(keywordMatchScore("Space colonization politics", ["space", "politics"])).toBe(2)
  })
})

describe("buildSimilarAffEvidence", () => {
  it("ranks similar affs, paired offcases, and cards", () => {
    const evidence = buildSimilarAffEvidence({
      seasonYear: 2026,
      keywords: ["space", "colonization"],
      topN: 5,
      includeOffcases: true,
      includeCards: true,
      affCites: [
        {
          citeId: 1,
          title: "1AC - Space Col",
          cites: "asteroid colonization",
          side: "A",
          roundId: 10,
          pageId: "hspolicy26/Emory/GaYo",
          school: "Emory",
          team: "GY",
          year: 2026,
        },
      ],
      negCites: [
        {
          citeId: 2,
          title: "Politics DA",
          cites: "midterms",
          side: "N",
          roundId: 11,
          pageId: "hspolicy26/Westwood/GoLe",
          school: "Westwood",
          team: "GL",
          year: 2026,
          similarAff: "1AC - Space Col",
        },
        {
          citeId: 3,
          title: "States CP",
          cites: "federalism",
          side: "N",
          roundId: 11,
          pageId: "hspolicy26/Westwood/GoLe",
          school: "Westwood",
          team: "GL",
          year: 2026,
          similarAff: "1AC - Space Col",
        },
      ],
      cardHits: [
        {
          kind: "card",
          title: "DA > Politics > Link",
          score: 8,
          count: 5,
          detail: "Space spending link",
        },
      ],
    })

    expect(evidence.seasonYear).toBe(2026)
    expect(evidence.similarAffs[0].title).toBe("1AC - Space Col")
    expect(evidence.offcases.map((hit) => hit.title)).toEqual(
      expect.arrayContaining(["Politics DA", "States CP"]),
    )
    expect(evidence.offcases[0].similarAff).toBe("1AC - Space Col")
    expect(evidence.cards[0].title).toBe("DA > Politics > Link")
  })

  it("respects include flags", () => {
    const evidence = buildSimilarAffEvidence({
      seasonYear: 2026,
      keywords: ["space"],
      topN: 5,
      includeOffcases: false,
      includeCards: false,
      affCites: [
        {
          citeId: 1,
          title: "1AC - Space",
          cites: "",
          side: "A",
          roundId: 1,
          pageId: "p",
          school: "A",
          team: "B",
          year: 2026,
        },
      ],
      negCites: [
        {
          citeId: 2,
          title: "Politics DA",
          cites: "",
          side: "N",
          roundId: 2,
          pageId: "p2",
          school: "C",
          team: "D",
          year: 2026,
        },
      ],
      cardHits: [{ kind: "card", title: "DA > Politics", score: 1, count: 1 }],
    })
    expect(evidence.offcases).toEqual([])
    expect(evidence.cards).toEqual([])
    expect(evidence.similarAffs).toHaveLength(1)
  })
})
