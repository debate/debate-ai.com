/**
 * @fileoverview Boundaries of the rating badge tiers: none below a printed 6.0,
 * plain-text bronze "Master" from 6.0 through 7.4, silver "Elite" from 7.5 through 8.9, gold "Legend" from 9.0 through 9.9, diamond
 * "Perfect 10" at 10.0, and the tier always agrees with the printed digits.
 */

import { describe, expect, it } from "vitest";
import {
  ELITE_SILVER_MIN,
  LEGEND_GOLD_MIN,
  MASTER_BRONZE_MIN,
  PERFECT_DIAMOND_MIN,
  RATING_BADGE_LABEL,
  displayedRating,
  formatSiteRating,
  ratingBadgeTier,
} from "../src/index";

describe("ratingBadgeTier", () => {
  it("has no tier below 6.0, bronze 6.0-7.4, silver 7.5-8.9, gold 9.0-9.9, diamond at 10.0", () => {
    expect(ratingBadgeTier(59)).toBeNull(); // 5.9
    expect(ratingBadgeTier(60)).toBe("bronze"); // 6.0, inclusive
    expect(ratingBadgeTier(74)).toBe("bronze"); // 7.4
    expect(ratingBadgeTier(75)).toBe("silver"); // 7.5, inclusive
    expect(ratingBadgeTier(79)).toBe("silver"); // 7.9
    expect(ratingBadgeTier(80)).toBe("silver"); // 8.0
    expect(ratingBadgeTier(89)).toBe("silver"); // 8.9
    expect(ratingBadgeTier(90)).toBe("gold"); // 9.0, inclusive
    expect(ratingBadgeTier(99)).toBe("gold"); // 9.9
    expect(ratingBadgeTier(100)).toBe("diamond"); // 10.0
  });

  it("agrees with the printed value when a rating rounds across a boundary", () => {
    expect(formatSiteRating(74.96)).toBe("7.5");
    expect(ratingBadgeTier(74.96)).toBe("silver");
    expect(formatSiteRating(74.9)).toBe("7.5"); // a 7.49 prints as 7.5
    expect(ratingBadgeTier(74.9)).toBe("silver");
    expect(formatSiteRating(74.4)).toBe("7.4");
    expect(ratingBadgeTier(74.4)).toBe("bronze");
    expect(ratingBadgeTier(74.49)).toBe("bronze");
    expect(formatSiteRating(59.96)).toBe("6.0");
    expect(ratingBadgeTier(59.96)).toBe("bronze");
    expect(formatSiteRating(59.4)).toBe("5.9");
    expect(ratingBadgeTier(59.4)).toBeNull();
    expect(formatSiteRating(79.96)).toBe("8.0");
    expect(ratingBadgeTier(79.96)).toBe("silver");
    expect(ratingBadgeTier(79.4)).toBe("silver");
    expect(formatSiteRating(89.96)).toBe("9.0");
    expect(ratingBadgeTier(89.96)).toBe("gold");
    expect(formatSiteRating(89.4)).toBe("8.9");
    expect(ratingBadgeTier(89.4)).toBe("silver");
    expect(formatSiteRating(99.96)).toBe("9.9");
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
        shown >= PERFECT_DIAMOND_MIN ? "diamond" : shown >= LEGEND_GOLD_MIN ? "gold" : shown >= ELITE_SILVER_MIN ? "silver" : shown >= MASTER_BRONZE_MIN ? "bronze" : null;
      expect(ratingBadgeTier(r), String(r)).toBe(expected);
    }
  });

  it("exposes the thresholds and the labels", () => {
    expect(MASTER_BRONZE_MIN).toBe(6);
    expect(ELITE_SILVER_MIN).toBe(7.5);
    expect(LEGEND_GOLD_MIN).toBe(9);
    expect(PERFECT_DIAMOND_MIN).toBe(10);
    expect(RATING_BADGE_LABEL).toEqual({ bronze: "Master", silver: "Elite", gold: "Legend", diamond: "Perfect 10" });
  });
});
