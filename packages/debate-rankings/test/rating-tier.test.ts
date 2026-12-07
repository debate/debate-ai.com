/**
 * @fileoverview Boundaries of the rating badge tiers: none below a printed 6,
 * plain-text bronze "Elite" from 6 through 7, silver "Top" at 8, gold "Legend" at 9, diamond
 * "Perfect 10" at 10, and the tier always agrees with the printed digits.
 */

import { describe, expect, it } from "vitest";
import {
  ELITE_BRONZE_MIN,
  LEGEND_GOLD_MIN,
  PERFECT_DIAMOND_MIN,
  RATING_BADGE_LABEL,
  TOP_SILVER_MIN,
  displayedRating,
  formatSiteRating,
  ratingBadgeTier,
} from "../src/index";

describe("ratingBadgeTier", () => {
  it("has no tier below 6, bronze 6-7, silver 8, gold 9, diamond at 10", () => {
    expect(ratingBadgeTier(54)).toBeNull(); // 5
    expect(ratingBadgeTier(55)).toBe("bronze"); // 6, inclusive after rounding
    expect(ratingBadgeTier(74)).toBe("bronze"); // 7
    expect(ratingBadgeTier(75)).toBe("silver"); // 8, inclusive
    expect(ratingBadgeTier(84)).toBe("silver"); // 8
    expect(ratingBadgeTier(85)).toBe("gold"); // 9
    expect(ratingBadgeTier(90)).toBe("gold"); // 9
    expect(ratingBadgeTier(99)).toBe("gold"); // 9
    expect(ratingBadgeTier(100)).toBe("diamond"); // 10
  });

  it("agrees with the printed value when a rating rounds across a boundary", () => {
    expect(formatSiteRating(74.96)).toBe("7");
    expect(ratingBadgeTier(74.96)).toBe("bronze");
    expect(formatSiteRating(75)).toBe("8");
    expect(ratingBadgeTier(75)).toBe("silver");
    expect(formatSiteRating(74.4)).toBe("7");
    expect(ratingBadgeTier(74.4)).toBe("bronze");
    expect(formatSiteRating(54.4)).toBe("5");
    expect(ratingBadgeTier(54.4)).toBeNull();
    expect(formatSiteRating(55)).toBe("6");
    expect(ratingBadgeTier(55)).toBe("bronze");
    expect(formatSiteRating(79.96)).toBe("8");
    expect(ratingBadgeTier(79.96)).toBe("silver");
    expect(formatSiteRating(84.4)).toBe("8");
    expect(ratingBadgeTier(84.4)).toBe("silver");
    expect(formatSiteRating(85)).toBe("9");
    expect(ratingBadgeTier(85)).toBe("gold");
    expect(formatSiteRating(99.96)).toBe("9");
    expect(ratingBadgeTier(99.96)).toBe("gold");
    expect(ratingBadgeTier(99.6)).toBe("gold");
    expect(ratingBadgeTier(99.999)).toBe("gold");
  });

  it("is diamond above the cap too", () => {
    expect(ratingBadgeTier(100.0001)).toBe("diamond");
    expect(ratingBadgeTier(1000)).toBe("diamond");
  });

  it("has no tier for missing, NaN or negative ratings", () => {
    expect(ratingBadgeTier(undefined)).toBeNull();
    expect(ratingBadgeTier(null)).toBeNull();
    expect(ratingBadgeTier(Number.NaN)).toBeNull();
    expect(ratingBadgeTier(-5)).toBeNull();
    expect(ratingBadgeTier(0)).toBeNull();
  });

  it("derives every tier from the printed number", () => {
    for (let r = 0; r <= 105; r += 0.05) {
      const shown = displayedRating(r);
      expect(shown).toBe(Number(formatSiteRating(r)));
      const expected =
        shown >= PERFECT_DIAMOND_MIN ? "diamond" : shown >= LEGEND_GOLD_MIN ? "gold" : shown >= TOP_SILVER_MIN ? "silver" : shown >= ELITE_BRONZE_MIN ? "bronze" : null;
      expect(ratingBadgeTier(r), String(r)).toBe(expected);
    }
  });

  it("exposes the thresholds and the labels", () => {
    expect(ELITE_BRONZE_MIN).toBe(6);
    expect(TOP_SILVER_MIN).toBe(8);
    expect(LEGEND_GOLD_MIN).toBe(9);
    expect(PERFECT_DIAMOND_MIN).toBe(10);
    expect(RATING_BADGE_LABEL).toEqual({ bronze: "Elite", silver: "Top", gold: "Legend", diamond: "Perfect 10" });
  });
});
