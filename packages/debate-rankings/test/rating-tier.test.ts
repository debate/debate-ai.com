/**
 * @fileoverview Boundaries of the rating badge tiers: none below a printed 8.0,
 * silver "Elite" from 8.0 through 8.9, gold "Legend" from 9.0 through 9.9, diamond
 * "Perfect 10" at 10.0, and the tier always agrees with the printed digits.
 */

import { describe, expect, it } from "vitest";
import {
  ELITE_SILVER_MIN,
  LEGEND_GOLD_MIN,
  PERFECT_DIAMOND_MIN,
  RATING_BADGE_LABEL,
  displayedRating,
  formatSiteRating,
  ratingBadgeTier,
} from "../src/index";

describe("ratingBadgeTier", () => {
  it("has no tier below 8.0, silver 8.0-8.9, gold 9.0-9.9, diamond at 10.0", () => {
    expect(ratingBadgeTier(79)).toBeNull(); // 7.9
    expect(ratingBadgeTier(80)).toBe("silver"); // 8.0, inclusive
    expect(ratingBadgeTier(89)).toBe("silver"); // 8.9
    expect(ratingBadgeTier(90)).toBe("gold"); // 9.0, inclusive
    expect(ratingBadgeTier(99)).toBe("gold"); // 9.9
    expect(ratingBadgeTier(100)).toBe("diamond"); // 10.0
  });

  it("agrees with the printed value when a rating rounds across a boundary", () => {
    expect(formatSiteRating(79.96)).toBe("8.0");
    expect(ratingBadgeTier(79.96)).toBe("silver");
    expect(formatSiteRating(79.4)).toBe("7.9");
    expect(ratingBadgeTier(79.4)).toBeNull();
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
        shown >= PERFECT_DIAMOND_MIN ? "diamond" : shown >= LEGEND_GOLD_MIN ? "gold" : shown >= ELITE_SILVER_MIN ? "silver" : null;
      expect(ratingBadgeTier(r), String(r)).toBe(expected);
    }
  });

  it("exposes the thresholds and the labels", () => {
    expect(ELITE_SILVER_MIN).toBe(8);
    expect(LEGEND_GOLD_MIN).toBe(9);
    expect(PERFECT_DIAMOND_MIN).toBe(10);
    expect(RATING_BADGE_LABEL).toEqual({ silver: "Elite", gold: "Legend", diamond: "Perfect 10" });
  });
});
