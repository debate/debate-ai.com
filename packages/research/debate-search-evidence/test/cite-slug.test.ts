import { describe, expect, it } from "vite-plus/test"

import {
  authorTokensMatch,
  buildCiteHref,
  buildCiteSlug,
  buildCiteSlugFromCard,
  findBestCiteMatch,
  firstAuthorLastName,
  parseCiteSlug,
  readCiteSlugFromPath,
  yearTokensMatch,
} from "../src/lib/cite-slug"

describe("parseCiteSlug", () => {
  it("splits name, year and optional source", () => {
    expect(parseCiteSlug("Brooks23nytimes")).toEqual({
      name: "Brooks",
      year: "23",
      source: "nytimes",
    })
    expect(parseCiteSlug("davidson4")).toEqual({
      name: "davidson",
      year: "4",
      source: "",
    })
  })

  it("rejects malformed slugs", () => {
    expect(parseCiteSlug("Brooks")).toBeNull()
    expect(parseCiteSlug("23nytimes")).toBeNull()
    expect(parseCiteSlug("")).toBeNull()
  })
})

describe("buildCiteSlug", () => {
  it("builds the compact permalink token", () => {
    expect(buildCiteSlug({ name: "Brooks", year: "23", source: "nytimes" })).toBe(
      "Brooks23nytimes",
    )
    expect(buildCiteSlug({ name: "davidson", year: 4 })).toBe("davidson4")
  })
})

describe("buildCiteHref / readCiteSlugFromPath", () => {
  it("round-trips a cite path", () => {
    expect(buildCiteHref("Brooks23nytimes")).toBe("/cite/Brooks23nytimes")
    expect(readCiteSlugFromPath("/cite/Brooks23nytimes")).toEqual({
      name: "Brooks",
      year: "23",
      source: "nytimes",
    })
    expect(readCiteSlugFromPath("/research/cards")).toBeNull()
  })
})

describe("firstAuthorLastName", () => {
  it("keeps the surname before et al. / and", () => {
    expect(firstAuthorLastName("Brooks")).toBe("Brooks")
    expect(firstAuthorLastName("Blum et al.")).toBe("Blum")
    expect(firstAuthorLastName("Smith and Jones")).toBe("Smith")
  })
})

describe("buildCiteSlugFromCard", () => {
  it("builds Brooks23nytimes from a cite with a nytimes URL", () => {
    const slug = buildCiteSlugFromCard({
      cite_short: "Brooks 23",
      cite: "Brooks 23 [David Brooks, 2023, New York Times, https://www.nytimes.com/2023/01/01/opinion/x.html]",
      year: "2026",
      sourceUrl: "https://www.nytimes.com/2023/01/01/opinion/x.html",
    })
    expect(slug).toBe("Brooks23nytimes")
  })

  it("omits source when the card has no outlet URL or label", () => {
    expect(
      buildCiteSlugFromCard({
        cite_short: "Davidson 14",
        cite: "Davidson 14",
        year: "2014",
      }),
    ).toBe("Davidson14")
  })

  it("uses the citation year, not the caselist season year", () => {
    const slug = buildCiteSlugFromCard({
      cite_short: "Hobbs 21",
      cite: "Hobbs 21 [Alice Hobbs, 2021, Foreign Affairs]",
      year: "2026",
    })
    expect(slug).toMatch(/^Hobbs21/)
  })
})

describe("authorTokensMatch / yearTokensMatch", () => {
  it("matches flexible author spellings", () => {
    expect(authorTokensMatch("Brooks", "Brooks")).toBe(true)
    expect(authorTokensMatch("brooks", "David Brooks")).toBe(true)
    expect(authorTokensMatch("Broks", "Brooks")).toBe(true)
  })

  it("matches partial years", () => {
    expect(yearTokensMatch("23", "2023")).toBe(true)
    expect(yearTokensMatch("23", "23")).toBe(true)
    expect(yearTokensMatch("4", "14")).toBe(true)
    expect(yearTokensMatch("4", "24")).toBe(true)
    expect(yearTokensMatch("21", "26")).toBe(false)
  })
})

describe("findBestCiteMatch", () => {
  it("picks the card whose cite year and source match the slug", () => {
    const cards = [
      {
        id: 1,
        cite_short: "Brooks 26",
        cite: "Brooks 26",
        year: "2026",
      },
      {
        id: 2,
        cite_short: "Brooks 23",
        cite: "Brooks 23 [David Brooks, 2023, New York Times, https://www.nytimes.com/2023/01/01/x.html]",
        year: "2026",
        sourceUrl: "https://www.nytimes.com/2023/01/01/x.html",
      },
    ]
    const match = findBestCiteMatch(parseCiteSlug("Brooks23nytimes")!, cards)
    expect(match?.id).toBe(2)
  })

  it("still matches when the source tail is omitted", () => {
    const cards = [
      { id: 1, cite_short: "Davidson 14", cite: "Davidson 14", year: "2014" },
      { id: 2, cite_short: "Smith 14", cite: "Smith 14", year: "2014" },
    ]
    expect(findBestCiteMatch(parseCiteSlug("davidson4")!, cards)?.id).toBe(1)
  })
})
