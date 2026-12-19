import { describe, expect, it } from "vite-plus/test"
import {
  buildSourceBrowseHref,
  classifyCardSource,
  featuredSourceBrowseLinks,
  findKnownOutlet,
  hostFromSourceUrl,
  isSourceTypeAggregateSlug,
  normalizeSourceSlug,
  outletMatchTerms,
  resolveSourceBrowseTarget,
  sourceTypeMatchFragments,
} from "../src/lib/card-source-browse"

describe("normalizeSourceSlug", () => {
  it("maps known hosts and labels to stable outlet slugs", () => {
    expect(normalizeSourceSlug("nytimes")).toBe("nytimes")
    expect(normalizeSourceSlug("www.nytimes.com")).toBe("nytimes")
    expect(normalizeSourceSlug("https://www.nytimes.com/2024/01/01/us/story")).toBe("nytimes")
    expect(normalizeSourceSlug("slate.com")).toBe("slate")
    expect(normalizeSourceSlug("nyti.ms")).toBe("nytimes")
  })

  it("reduces unknown hosts to a second-level slug", () => {
    expect(normalizeSourceSlug("www.vox.com")).toBe("vox")
    expect(normalizeSourceSlug("edition.cnn.com")).toBe("cnn")
  })
})

describe("classifyCardSource", () => {
  it("flags New York Times cards as news/nytimes from the URL", () => {
    expect(
      classifyCardSource({
        sourceUrl: "https://www.nytimes.com/2023/04/01/opinion/example.html",
        cite: "Brooks 23",
      }),
    ).toMatchObject({
      sourceType: "news",
      sourceOutlet: "nytimes",
      label: "The New York Times",
      host: "nytimes.com",
    })
  })

  it("flags Slate cards from cite text when no URL is stored", () => {
    expect(
      classifyCardSource({
        cite: "Smith 21, Slate Magazine, https://slate.com/news/example",
      }),
    ).toMatchObject({
      sourceType: "news",
      sourceOutlet: "slate",
    })
  })

  it("flags DOI / journal hosts as journals", () => {
    expect(
      classifyCardSource({
        sourceUrl: "https://doi.org/10.1287/isre.2021.0615",
        cite: "Author 21",
      }),
    ).toMatchObject({
      sourceType: "journals",
      host: "doi.org",
    })
  })

  it("flags book retailers and ISBN cites as books", () => {
    expect(
      classifyCardSource({
        sourceUrl: "https://www.amazon.com/dp/0123456789",
        cite: "Author 18",
      }).sourceType,
    ).toBe("books")
    expect(
      classifyCardSource({
        cite: "Nye, Soft Power. Oxford University Press, 2004. ISBN 0-19-123456-7",
      }).sourceType,
    ).toBe("books")
  })

  it("uses journal cite heuristics without a URL", () => {
    expect(
      classifyCardSource({
        cite: "Smith, Jane. 2020. Warming Risks. Nature 580: 12-18.",
        fullcite: "vol. 580, pp. 12-18",
      }).sourceType,
    ).toBe("journals")
  })
})

describe("resolveSourceBrowseTarget", () => {
  it("resolves type aggregations and known outlets", () => {
    expect(resolveSourceBrowseTarget("books")).toMatchObject({
      kind: "type",
      slug: "books",
      sourceType: "books",
      label: "Books",
    })
    expect(resolveSourceBrowseTarget("journals")).toMatchObject({
      kind: "type",
      slug: "journals",
    })
    expect(resolveSourceBrowseTarget("nytimes")).toMatchObject({
      kind: "outlet",
      slug: "nytimes",
      label: "The New York Times",
      sourceType: "news",
    })
    expect(resolveSourceBrowseTarget("slate")).toMatchObject({
      kind: "outlet",
      slug: "slate",
    })
  })

  it("keeps unknown outlet slugs as outlet pages", () => {
    expect(resolveSourceBrowseTarget("vox")).toMatchObject({
      kind: "outlet",
      slug: "vox",
      outlet: null,
    })
  })

  it("rejects blank slugs", () => {
    expect(resolveSourceBrowseTarget("   ")).toBeNull()
  })
})

describe("helpers", () => {
  it("builds browse hrefs and match terms", () => {
    expect(buildSourceBrowseHref("NYTimes")).toBe("/source/nytimes")
    expect(isSourceTypeAggregateSlug("books")).toBe(true)
    expect(isSourceTypeAggregateSlug("nytimes")).toBe(false)
    expect(findKnownOutlet("slate")?.label).toBe("Slate")
    expect(outletMatchTerms("nytimes").domains).toContain("nytimes.com")
    expect(sourceTypeMatchFragments("journals")).toContain("doi.org")
    expect(hostFromSourceUrl("https://www.nytimes.com/a")).toBe("nytimes.com")
    expect(featuredSourceBrowseLinks().some((link) => link.href === "/source/books")).toBe(true)
  })
})
