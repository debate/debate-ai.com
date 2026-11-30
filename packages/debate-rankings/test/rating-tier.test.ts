/**
 * @fileoverview Boundaries of LEGEND STATUS: none below a printed 8.0, silver from
 * 8.0 through 9.9, gold at 10.0, and the tier always agrees with the printed digits.
 */

import { describe, expect, it } from "vitest";
import {
  LEGEND_GOLD_MIN,
  LEGEND_SILVER_MIN,
  LEGEND_STATUS_LABEL,
  displayedRating,
  formatSiteRating,
  legendTier,
} from "../src/index";

describe("legendTier", () => {
  it("has no tier below 8.0, silver from 8.0 through 9.9, gold at 10.0", () => {
    expect(legendTier(79)).toBeNull(); // 7.9
    expect(legendTier(80)).toBe("silver"); // 8.0, inclusive
    expect(legendTier(89)).toBe("silver"); // 8.9
    expect(legendTier(90)).toBe("silver"); // 9.0
    expect(legendTier(99)).toBe("silver"); // 9.9
    expect(legendTier(100)).toBe("gold"); // 10.0
  });

  it("agrees with the printed value when a rating rounds across a boundary", () => {
    expect(formatSiteRating(79.96)).toBe("8.0");
    expect(legendTier(79.96)).toBe("silver");
    expect(formatSiteRating(79.4)).toBe("7.9");
    expect(legendTier(79.4)).toBeNull();
    expect(formatSiteRating(99.96)).toBe("9.9");
    expect(legendTier(99.96)).toBe("silver");
    expect(legendTier(99.6)).toBe("silver");
    expect(legendTier(99.999)).toBe("silver");
  });

  it("is gold above the cap too", () => {
    expect(legendTier(100.0001)).toBe("gold");
    expect(legendTier(1000)).toBe("gold");
  });

  it("has no tier for missing, NaN or negative ratings", () => {
    expect(legendTier(undefined)).toBeNull();
    expect(legendTier(null)).toBeNull();
    expect(legendTier(Number.NaN)).toBeNull();
    expect(legendTier(-5)).toBeNull();
    expect(legendTier(0)).toBeNull();
  });

  it("derives every tier from the printed number", () => {
    for (let r = 0; r <= 105; r += 0.05) {
      const shown = displayedRating(r);
      expect(shown).toBe(Number(formatSiteRating(r)));
      const expected = shown >= LEGEND_GOLD_MIN ? "gold" : shown >= LEGEND_SILVER_MIN ? "silver" : null;
      expect(legendTier(r), String(r)).toBe(expected);
    }
  });

  it("exposes the thresholds and the label", () => {
    expect(LEGEND_SILVER_MIN).toBe(8);
    expect(LEGEND_GOLD_MIN).toBe(10);
    expect(LEGEND_STATUS_LABEL).toBe("LEGEND STATUS");
  });
});
