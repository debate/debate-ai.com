import { describe, expect, it } from "vite-plus/test"

import {
  canonicalizeSourceSlug,
  normalizeSourceSlugToken,
  resolveSourceSlug,
  sourceSlugFromHostname,
  sourceSlugFromLabel,
  sourceSlugFromUrl,
  sourceTokensMatch,
} from "../src/lib/source-slug"

describe("normalizeSourceSlugToken", () => {
  it("keeps letters only", () => {
    expect(normalizeSourceSlugToken("New York Times!")).toBe("newyorktimes")
  })
})

describe("sourceSlugFromHostname", () => {
  it("strips www and the TLD", () => {
    expect(sourceSlugFromHostname("www.nytimes.com")).toBe("nytimes")
    expect(sourceSlugFromHostname("slate.com")).toBe("slate")
  })

  it("keeps the left-most label on multi-part hosts", () => {
    expect(sourceSlugFromHostname("books.google.com")).toBe("books")
  })
})

describe("sourceSlugFromUrl", () => {
  it("reads the hostname from an article URL", () => {
    expect(sourceSlugFromUrl("https://www.nytimes.com/2023/01/01/world/example.html")).toBe(
      "nytimes",
    )
  })

  it("returns empty for a bad URL", () => {
    expect(sourceSlugFromUrl("not a url")).toBe("")
  })
})

describe("sourceSlugFromLabel", () => {
  it("aliases common outlets", () => {
    expect(sourceSlugFromLabel("New York Times")).toBe("nytimes")
    expect(sourceSlugFromLabel("The Washington Post")).toBe("washingtonpost")
  })

  it("maps book and journal labels to type buckets", () => {
    expect(sourceSlugFromLabel("Oxford University Press")).toBe("books")
    expect(sourceSlugFromLabel("American Political Science Review")).toBe("journals")
  })
})

describe("resolveSourceSlug", () => {
  it("prefers the URL over the free-text source", () => {
    expect(
      resolveSourceSlug({
        url: "https://www.slate.com/articles/x",
        source: "New York Times",
      }),
    ).toBe("slate")
  })
})

describe("sourceTokensMatch", () => {
  it("treats an empty slug source as a wildcard", () => {
    expect(sourceTokensMatch("", "nytimes")).toBe(true)
  })

  it("matches aliases flexibly", () => {
    expect(sourceTokensMatch("nytimes", "New York Times")).toBe(true)
    expect(sourceTokensMatch("nytimes", canonicalizeSourceSlug("newyorktimes"))).toBe(true)
  })
})
