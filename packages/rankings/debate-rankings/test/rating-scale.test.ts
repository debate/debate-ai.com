/**
 * @fileoverview Pins the 0–10 site scale: linear up to 9.0, half as steep above it,
 * so the 10.0 cap takes twice the Elo above 9.0 that the old 9.9 cap did, and
 * the printed value that only a team at the cap can reach 10.0 with.
 */

import { describe, expect, it } from "vite-plus/test";
import {
  LEGACY_RATING_MAX,
  RATING_DIVISOR,
  RATING_KNEE,
  RATING_KNEE_ELO,
  RATING_MAX,
  RATING_OFFSET,
  RATING_TOP_DIVISOR,
  RATING_TOP_HARDNESS,
  eloFromSiteRating,
  formatSiteRating,
  siteRatingUnclamped,
  toSiteRating,
} from "../src/index";

/** The scale before the rescale: one line, capped at 99. */
const oldScale = (elo: number) => Math.min(99, Math.max(0, (elo - 1000) / (8.2 / 1.2)));

describe("two-piece site scale", () => {
  it("has the documented constants", () => {
    expect(RATING_MAX).toBe(100);
    expect(RATING_KNEE).toBe(90);
    expect(RATING_TOP_HARDNESS).toBe(2);
    expect(LEGACY_RATING_MAX).toBe(99);
    expect(RATING_KNEE_ELO).toBeCloseTo(1615, 9);
    expect(RATING_TOP_DIVISOR).toBeCloseTo(12.3, 9);
  });

  it("leaves every rating up to 9.0 exactly as before", () => {
    for (const elo of [900, 1000, 1152.56, 1406.18, 1500, 1614]) {
      expect(toSiteRating(elo)).toBe(oldScale(elo));
    }
    expect(toSiteRating(1615)).toBeCloseTo(90, 9);
  });

  it("takes twice the Elo above 9.0 to reach the 10 that it took to reach the old 9.9", () => {
    const oldCapElo = RATING_OFFSET + 99 * RATING_DIVISOR;
    const oldHeadroom = oldCapElo - RATING_KNEE_ELO;
    expect(oldHeadroom).toBeCloseTo(61.5, 9);
    const newCapElo = eloFromSiteRating(RATING_MAX);
    expect(newCapElo - RATING_KNEE_ELO).toBeCloseTo(2 * oldHeadroom, 9);
    expect(newCapElo).toBeCloseTo(1738, 9);
    expect(toSiteRating(newCapElo)).toBeCloseTo(100, 9);
    expect(toSiteRating(newCapElo - 1)).toBeLessThan(100);
  });

  it("reads the team that was 9.9 as 9.5", () => {
    expect(toSiteRating(RATING_OFFSET + 99 * RATING_DIVISOR)).toBeCloseTo(95, 9);
  });

  it("clamps at 0 and 100 but keeps the unclamped value for tie-breaks", () => {
    expect(toSiteRating(500)).toBe(0);
    expect(toSiteRating(5000)).toBe(100);
    expect(siteRatingUnclamped(1800)).toBeGreaterThan(100);
    expect(siteRatingUnclamped(1900)).toBeGreaterThan(siteRatingUnclamped(1800));
  });

  it("is continuous and increasing through the knee", () => {
    expect(siteRatingUnclamped(RATING_KNEE_ELO - 1e-6)).toBeCloseTo(siteRatingUnclamped(RATING_KNEE_ELO + 1e-6), 5);
    expect(siteRatingUnclamped(1700)).toBeGreaterThan(siteRatingUnclamped(1650));
  });

  it("inverts exactly below and above the knee", () => {
    for (const elo of [900, 1500, 1615, 1650, 1700, 1738, 1900]) {
      expect(eloFromSiteRating(siteRatingUnclamped(elo))).toBeCloseTo(elo, 9);
    }
  });
});

describe("formatSiteRating", () => {
  it("prints one decimal on the 0–10 scale", () => {
    expect(formatSiteRating(0)).toBe("0.0");
    expect(formatSiteRating(96)).toBe("9.6");
    expect(formatSiteRating(81.25)).toBe("8.1");
    expect(formatSiteRating(-4)).toBe("0.0");
  });

  it("prints 10.0 only for a rating at the cap", () => {
    expect(formatSiteRating(100)).toBe("10.0");
    expect(formatSiteRating(250)).toBe("10.0");
    expect(formatSiteRating(99.96)).toBe("9.9");
    expect(formatSiteRating(99.6)).toBe("9.9");
    expect(formatSiteRating(99.99999)).toBe("9.9");
    expect(formatSiteRating(99.4)).toBe("9.9");
  });
});
