/**
 * @fileoverview Edge cases for the citation heuristics: year pivots, ND dates,
 * quote-only bold fragments, noisy authors and URL cleanup.
 */

import { describe, expect, it } from "vite-plus/test";

import { cleanUrl, extractCiteInfo, recalculateAuthor } from "../src/extractors/citation-extractor";

describe("extractCiteInfo two-digit year pivot", () => {
  it.each([
    ["Smith 00 (x)", 2000],
    ["Smith 30 (x)", 2030],
    ["Smith 31 (x)", 1931],
    ["Smith 99 (x)", 1999],
  ])("%s -> %i", (cite, year) => {
    expect(extractCiteInfo(cite, "Smith").year).toBe(year);
  });

  it("keeps a three-digit or four-digit year as written", () => {
    expect(extractCiteInfo("Smith 1999 (x)", "Smith").year).toBe(1999);
    expect(extractCiteInfo("Smith 2024 (x)", "Smith").year).toBe(2024);
  });

  it("reads hyphenated and apostrophe surnames in the fast path", () => {
    expect(extractCiteInfo("O'Brien 22 (x)", "O'Brien 22")).toMatchObject({ author: "O'Brien", year: 2022 });
    expect(extractCiteInfo("Smith-Jones 19 (x)", "Smith-Jones 19")).toMatchObject({ author: "Smith-Jones", year: 2019 });
  });
});

describe("extractCiteInfo year fallbacks", () => {
  it("prefers a 20xx year over a 19xx year when both appear", () => {
    expect(extractCiteInfo("Jane Smith, Reuters, 1999 reprinted 2021", "Jane Smith").year).toBe(2021);
  });

  it("falls back to 19xx when there is no 20xx", () => {
    expect(extractCiteInfo("Jane Smith, Journal, 1987", "Jane Smith").year).toBe(1987);
  });

  it("reads an apostrophe year from the bold text", () => {
    expect(extractCiteInfo("Jane Smith '19, Brookings", "Jane Smith '19").year).toBe(2019);
    expect(extractCiteInfo("Jane Smith '85, Brookings", "Jane Smith '85").year).toBe(1985);
  });

  it.each(["Jane Smith, ND", "Jane Smith, no date", "Jane Smith, No Date", "Jane Smith, nd"])(
    "marks a dateless cite %j as ND",
    (cite) => {
      expect(extractCiteInfo(cite, "Jane Smith").year).toBe("ND");
    },
  );

  it("marks ND even with no bold text", () => {
    expect(extractCiteInfo("Smith, no date", "").year).toBe("ND");
  });

  it("a real year beats ND", () => {
    expect(extractCiteInfo("Jane Smith, ND, updated 2020", "Jane Smith").year).toBe(2020);
  });

  it("returns a null year when nothing looks like one", () => {
    expect(extractCiteInfo("Jane Smith, Brookings Institution", "Jane Smith").year).toBeNull();
  });
});

describe("extractCiteInfo bold-fragment recovery", () => {
  it("recovers a surname when only a quote mark was bolded", () => {
    expect(extractCiteInfo("Jane Smith '21, Brookings", "'").author).toBe("Smith");
    expect(extractCiteInfo("Jane Smith '21, Brookings", "''").author).toBe("Smith");
  });

  it("recovers a surname from a short quote-bearing bold fragment", () => {
    const info = extractCiteInfo("Jane Smith '21, Brookings", "'2");
    expect(info.author).toBe("Smith");
  });

  it("returns no author when the quote fragment has no name context", () => {
    expect(extractCiteInfo("'", "'").author).toBeNull();
  });
});

describe("extractCiteInfo noisy authors", () => {
  it("strips titles from the bold text", () => {
    for (const bold of ["Jane Smith, Director of X", "Jane Smith, PhD", "Jane Smith, Professor of Y"]) {
      expect(extractCiteInfo(`${bold}, 2020`, bold)).toMatchObject({ author: "Smith", year: 2020 });
    }
  });

  it("handles et al.", () => {
    const info = extractCiteInfo("Smith et al. 2020", "Smith et al. 2020");
    expect(info.year).toBe(2020);
    expect(info.author).toBeTruthy();
  });

  it("never returns a single-character or punctuation-only author", () => {
    for (const [cite, bold] of [["' 21", "'"], [". 2020", "."], ["A 2020", "A"]] as const) {
      const { author } = extractCiteInfo(cite, bold);
      if (author !== null) {
        expect(author.trim().length).toBeGreaterThan(1);
        expect(author).not.toMatch(/^['".,;:!?()]+$/);
      }
    }
  });

  it("is deterministic and does not throw on odd input", () => {
    for (const [cite, bold] of [
      ["", "x"],
      ["   ", "   "],
      ["2020", "2020"],
      ["💥 Smith 20", "Smith"],
      ["(((", "((("],
      ["a".repeat(5000), "a"],
    ] as const) {
      expect(() => extractCiteInfo(cite, bold)).not.toThrow();
      expect(extractCiteInfo(cite, bold)).toEqual(extractCiteInfo(cite, bold));
    }
  });

  it("replaces a phrase-like author by re-running inference", () => {
    const info = extractCiteInfo("Smith, John the director of the thing, 2020", "the director of the thing 2020");
    expect(info.year).toBe(2020);
    expect(info.author?.split(/\s+/).length ?? 0).toBeLessThanOrEqual(3);
  });
});

describe("recalculateAuthor", () => {
  it("prefers an explicit Last, First form", () => {
    expect(recalculateAuthor("see Nguyen, Linh for details", "")).toBe("Nguyen");
  });

  it("uses the last of two leading capitalised words", () => {
    expect(recalculateAuthor("Jane Smith wrote this", "")).toBe("Smith");
  });

  it("reads a bracketed name and skips common words in brackets", () => {
    expect(recalculateAuthor("as noted [Jane Smith] later", "")).toBe("Smith");
    expect(recalculateAuthor("in (The Will) we see (Maria Lopez) here", "")).toBe("Lopez");
  });

  it("rejects a bracketed name with more than three parts", () => {
    expect(recalculateAuthor("x (Aa Bb Cc Dd) y", "")).not.toBe("Dd");
  });

  it("finds adjacent capitalised tokens, skipping common words and et al", () => {
    expect(recalculateAuthor("the report by Maria Lopez says", "")).toBe("Lopez");
    expect(recalculateAuthor("lower Et Al. only", "")).not.toBe("Al");
  });

  it("returns null when there is no name-like signal", () => {
    expect(recalculateAuthor("", "")).toBeNull();
    expect(recalculateAuthor("nothing here at all", "")).toBeNull();
  });
});

describe("cleanUrl", () => {
  it.each([
    ["https://a.co/x.", "https://a.co/x"],
    ["https://a.co/x),", "https://a.co/x"],
    ["https://a.co/x]>;:", "https://a.co/x"],
    ["https://a.co/x}", "https://a.co/x"],
    ["https://a.co/x", "https://a.co/x"],
    ["https://a.co/a.b/c", "https://a.co/a.b/c"],
    ["https://a.co/(x)y", "https://a.co/(x)y"],
    ["", ""],
    ["...", ""],
  ])("cleanUrl(%j) -> %j", (input, expected) => {
    expect(cleanUrl(input)).toBe(expected);
  });
});
