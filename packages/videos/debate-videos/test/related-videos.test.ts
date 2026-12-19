/**
 * @fileoverview Category labels and passes for the watch page's related list.
 */

import { describe, expect, it } from "vite-plus/test";
import {
  isRelatedVideoCategoryKey,
  relatedCategoriesForVideo,
  relatedCategoryByVideoId,
  relatedPassesForVideo,
  type RelatedVideoEntry,
} from "../src/data/related-videos";
import type { VideoType } from "../src/types/videos";

const round = [
  "abc12345678",
  "Finals — Dartmouth vs Michigan",
  "2022-03-25",
  "NDT",
  100,
  "",
  1,
  "2022 NDT",
] as unknown as VideoType;

const lecture = [
  "lecKritik01",
  "Intro to Kritiks",
  "2023-01-01",
  "Lecture Channel",
  50,
  "",
  "Kritik",
] as unknown as VideoType;

describe("relatedPassesForVideo", () => {
  it("orders tournament, format, then more for a round", () => {
    const passes = relatedPassesForVideo(round);
    expect(passes.map((pass) => pass.key)).toEqual(["tournament", "format", "more"]);
    expect(passes[0]?.label).toBe("NDT");
    expect(passes[1]?.label).toBe("Policy");
    expect(passes[2]?.label).toBe("More videos");
    expect(passes[0]?.params.tournament).toBe("NDT");
    expect(passes[1]?.params.style).toBe(1);
  });

  it("uses the lecture category when there is no tournament", () => {
    const passes = relatedPassesForVideo(lecture);
    expect(passes.map((pass) => pass.key)).toEqual(["format", "more"]);
    expect(passes[0]?.label).toBe("Kritik");
    expect(passes[0]?.params.categoryKey).toBeTruthy();
  });
});

describe("relatedCategoriesForVideo", () => {
  it("drops the feed params and keeps labels", () => {
    expect(relatedCategoriesForVideo(round)).toEqual([
      { key: "tournament", label: "NDT" },
      { key: "format", label: "Policy" },
      { key: "more", label: "More videos" },
    ]);
  });
});

describe("isRelatedVideoCategoryKey", () => {
  it("accepts only the known passes", () => {
    expect(isRelatedVideoCategoryKey("tournament")).toBe(true);
    expect(isRelatedVideoCategoryKey("bogus")).toBe(false);
  });
});

describe("relatedCategoryByVideoId", () => {
  it("keeps the first pass that claimed each id", () => {
    const entries = [
      { video: ["a", "A"] as unknown as VideoType, category: "tournament" },
      { video: ["b", "B"] as unknown as VideoType, category: "format" },
      { video: ["a", "A again"] as unknown as VideoType, category: "more" },
    ] as RelatedVideoEntry[];
    expect(relatedCategoryByVideoId(entries)).toEqual({ a: "tournament", b: "format" });
  });
});
