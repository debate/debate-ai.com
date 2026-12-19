/**
 * @fileoverview Guards the per-category phrase sets behind the search dropdown:
 * each category resolves to its own set, and no phrase is shared between sets.
 * Also covers merging library keyword/tournament suggestions into that list.
 */

import { describe, it, expect } from "vite-plus/test";
import {
  ALL_PHRASE_SETS,
  buildAutocompletePhrases,
  getSearchPhrases,
} from "../src/components/videos/search/searchPhrases";
import type { VideoSuggestions } from "../src/types/videos";

describe("getSearchPhrases", () => {
  it("never repeats a phrase across categories", () => {
    const all = ALL_PHRASE_SETS.flat().map((p) => p.toLowerCase());
    expect(new Set(all).size).toBe(all.length);
  });

  it("gives each debate style a different set", () => {
    const pf = getSearchPhrases({ currentCategory: "rounds", selectedStyle: 2 });
    const ld = getSearchPhrases({ currentCategory: "rounds", selectedStyle: 3 });
    expect(pf.length).toBeGreaterThan(0);
    expect(pf).not.toEqual(ld);
  });

  it("resolves a lecture category by label or slug", () => {
    const byLabel = getSearchPhrases({ currentCategory: "lectures", selectedCategory: "Critique / Critical Theory" });
    const bySlug = getSearchPhrases({ currentCategory: "lectures", selectedCategory: "critique___critical_theory" });
    expect(byLabel).toContain("capitalism critique");
    expect(bySlug).toEqual(byLabel);
  });

  it("prefers the style over the lecture category and falls back to the view", () => {
    expect(getSearchPhrases({ currentCategory: "lectures", selectedStyle: 1, selectedCategory: "Disadvantages" }))
      .toContain("NDT finals");
    expect(getSearchPhrases({ currentCategory: "lectures", selectedCategory: "unknown" }))
      .toEqual(getSearchPhrases({ currentCategory: "lectures" }));
  });
});

describe("buildAutocompletePhrases", () => {
  const suggestions: VideoSuggestions = {
    keywords: [
      { label: "Final", count: 10, kind: "keyword" },
      { label: "Topicality", count: 5, kind: "keyword" },
    ],
    tournaments: [
      { label: "NDT", count: 100, kind: "tournament" },
      { label: "TOC", count: 50, kind: "tournament" },
    ],
  };

  it("lists library keywords then tournaments before curated phrases", () => {
    const phrases = buildAutocompletePhrases(suggestions, { currentCategory: "rounds" });
    expect(phrases.slice(0, 4)).toEqual(["Final", "Topicality", "NDT", "TOC"]);
    expect(phrases).toContain("finals round");
  });

  it("dedupes curated phrases that match a library label case-insensitively", () => {
    const withOverlap: VideoSuggestions = {
      keywords: [{ label: "finals round", count: 1, kind: "keyword" }],
      tournaments: [],
    };
    const phrases = buildAutocompletePhrases(withOverlap, { currentCategory: "rounds" });
    expect(phrases.filter((p) => p.toLowerCase() === "finals round")).toEqual(["finals round"]);
  });

  it("falls back to curated phrases when the library has nothing to suggest", () => {
    expect(buildAutocompletePhrases({ keywords: [], tournaments: [] }, { currentCategory: "lectures" }))
      .toEqual(getSearchPhrases({ currentCategory: "lectures" }));
    expect(buildAutocompletePhrases(null, { currentCategory: "lectures" }))
      .toEqual(getSearchPhrases({ currentCategory: "lectures" }));
  });
});
