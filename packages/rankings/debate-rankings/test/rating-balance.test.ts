/**
 * @fileoverview 10.0 needs a balanced team on top of the Elo: 9.9 stays reachable,
 * 10.0 needs both the higher threshold and balance, and a lopsided team stays
 * below 10.0 however strong it is.
 */

import { describe, expect, it } from "vite-plus/test";
import {
  BALANCE_MAX_PARTNER_GAP,
  BALANCE_MAX_SIDE_GAP,
  BALANCE_MIN_PARTNER_RATING,
  BALANCE_MIN_SIDE_WIN_RATE,
  RATING_MAX,
  UNBALANCED_RATING_MAX,
  addPartnerRatings,
  eloFromSiteRating,
  formatSiteRating,
  isBalanced,
  ratingBadgeTier,
  offsetEntryRatings,
  partnersBalanced,
  rankBySiteRating,
  sidesBalanced,
  toBalancedSiteRating,
  type RankingEntry,
} from "../src/index";

const entry = (over: Partial<RankingEntry> = {}): RankingEntry => ({
  rank: 1,
  school: "Harker",
  name: "Kim & Lee",
  adjustedRating: 0,
  deviation: 0,
  matches: 0,
  rating: 0,
  hash: "h",
  affWinRate: null,
  negWinRate: null,
  affElimWinRate: null,
  negElimWinRate: null,
  ...over,
});

/** An upstream Elo that lands at site rating `site`. */
const elo = eloFromSiteRating;

describe("sidesBalanced", () => {
  it("needs both sides strong and close", () => {
    expect(sidesBalanced(85, 90)).toBe(true);
    expect(sidesBalanced(BALANCE_MIN_SIDE_WIN_RATE, BALANCE_MIN_SIDE_WIN_RATE + BALANCE_MAX_SIDE_GAP)).toBe(true);
    expect(sidesBalanced(100, 70)).toBe(false);
    expect(sidesBalanced(90, 50)).toBe(false);
    expect(sidesBalanced(55, 60)).toBe(false);
  });

  it("does not hold an unknown side against a team", () => {
    expect(sidesBalanced(null, null)).toBe(true);
    expect(sidesBalanced(100, null)).toBe(true);
    expect(sidesBalanced(undefined, 20)).toBe(true);
  });
});

describe("partnersBalanced", () => {
  it("needs each known partner strong and the two close", () => {
    expect(partnersBalanced([95, 92])).toBe(true);
    expect(partnersBalanced([BALANCE_MIN_PARTNER_RATING, BALANCE_MIN_PARTNER_RATING + BALANCE_MAX_PARTNER_GAP])).toBe(true);
    expect(partnersBalanced([99, 75])).toBe(false);
    expect(partnersBalanced([100, 88])).toBe(false);
    expect(partnersBalanced([85])).toBe(false);
  });

  it("does not hold unknown partners against a team", () => {
    expect(partnersBalanced(undefined)).toBe(true);
    expect(partnersBalanced([])).toBe(true);
    expect(partnersBalanced([95])).toBe(true);
  });
});

describe("isBalanced", () => {
  it("is true only when sides and partners both pass", () => {
    expect(isBalanced({})).toBe(true);
    expect(isBalanced({ affWinRate: 88, negWinRate: 90, partnerRatings: [96, 94] })).toBe(true);
    expect(isBalanced({ affWinRate: 100, negWinRate: 60 })).toBe(false);
    expect(isBalanced({ affWinRate: 88, negWinRate: 90, partnerRatings: [99, 70] })).toBe(false);
  });
});

describe("10.0 needs balance and a higher threshold", () => {
  const top = elo(RATING_MAX + 5);
  const at99 = elo(99);
  const balancedSides = { affWinRate: 88, negWinRate: 90 };
  const lopsidedSides = { affWinRate: 100, negWinRate: 55 };

  it("keeps 9.9 reachable for a team that is not balanced", () => {
    expect(UNBALANCED_RATING_MAX).toBe(99);
    const e = offsetEntryRatings(entry({ rating: top, adjustedRating: top, ...lopsidedSides }));
    expect(e.balanced).toBe(false);
    expect(e.rating).toBe(UNBALANCED_RATING_MAX);
    expect(formatSiteRating(e.rating)).toBe("9.9");
    expect(ratingBadgeTier(e.rating)).toBe("gold");
  });

  it("gives a balanced team past the threshold a 10.0", () => {
    const e = offsetEntryRatings(entry({ rating: top, adjustedRating: top, ...balancedSides }));
    expect(e.balanced).toBe(true);
    expect(e.rating).toBe(RATING_MAX);
    expect(formatSiteRating(e.rating)).toBe("10.0");
    expect(ratingBadgeTier(e.rating)).toBe("diamond");
  });

  it("holds a balanced team just under the 10.0 threshold at 9.9", () => {
    const e = offsetEntryRatings(entry({ rating: elo(99.5), adjustedRating: elo(99.5), ...balancedSides }));
    expect(e.balanced).toBe(true);
    expect(e.rating).toBeLessThan(RATING_MAX);
    expect(formatSiteRating(e.rating)).toBe("9.9");
    expect(elo(RATING_MAX)).toBeGreaterThan(elo(98.5));
  });

  it("does not change anyone below 9.9, balanced or not", () => {
    for (const site of [50, 80, 90, 95, 98]) {
      expect(toBalancedSiteRating(elo(site), false)).toBeCloseTo(site, 9);
      expect(toBalancedSiteRating(elo(site), true)).toBeCloseTo(site, 9);
    }
  });

  it("keeps an unbalanced team's true Elo for tie-breaks", () => {
    const strong = offsetEntryRatings(entry({ rating: elo(104), adjustedRating: elo(104), ...lopsidedSides }));
    const stronger = offsetEntryRatings(entry({ rating: elo(108), adjustedRating: elo(108), ...lopsidedSides }));
    expect(strong.rating).toBe(stronger.rating);
    expect(stronger.originalRating!).toBeGreaterThan(strong.originalRating!);
  });

  it("holds back a top team whose partner is much weaker alone, but not one with two strong partners", () => {
    const base = { rating: top, adjustedRating: top };
    const carried = offsetEntryRatings(entry({ ...base, partnerRatings: [top, elo(70)] }));
    const even = offsetEntryRatings(entry({ ...base, partnerRatings: [elo(97), elo(94)] }));
    expect(carried.rating).toBe(UNBALANCED_RATING_MAX);
    expect(even.rating).toBe(RATING_MAX);
  });

  it("lets a top team with no side or partner data reach 10.0 (nothing shows it is lopsided)", () => {
    expect(offsetEntryRatings(entry({ rating: top, adjustedRating: top })).rating).toBe(RATING_MAX);
  });
});

describe("addPartnerRatings", () => {
  it("averages each debater's rating in their other entries and skips debaters with none", () => {
    const rows = [
      entry({ name: "A & B", debaters: ["Ann A", "Bo B"], rating: 2000 }),
      entry({ name: "A & C", debaters: ["Ann A", "Cy C"], rating: 1800 }),
      entry({ name: "A & D", debaters: ["ann  a", "Di D"], rating: 1600 }),
      entry({ name: "Solo", debaters: ["Eve E"], rating: 1900 }),
    ];
    const out = addPartnerRatings(rows);
    expect(out[0].partnerRatings).toEqual([1700]);
    expect(out[1].partnerRatings).toEqual([1800]);
    expect(out[2].partnerRatings).toEqual([1900]);
    expect(out[3].partnerRatings).toBeUndefined();
  });
});

describe("rankBySiteRating", () => {
  const at = (rank: number, rating: number) => entry({ rank, name: `T${rank}`, rating, adjustedRating: rating });

  it("never leaves a 9.9 above a 10.0: ranks follow the printed rating and are renumbered", () => {
    const ranked = rankBySiteRating([at(1, UNBALANCED_RATING_MAX), at(2, RATING_MAX), at(3, 97.4)]);
    expect(ranked.map((e) => [e.name, formatSiteRating(e.adjustedRating), e.rank])).toEqual([
      ["T2", "10.0", 1],
      ["T1", "9.9", 2],
      ["T3", "9.7", 3],
    ]);
  });

  it("keeps the upstream order between rows with the same rating", () => {
    const ranked = rankBySiteRating([at(1, UNBALANCED_RATING_MAX), at(2, UNBALANCED_RATING_MAX), at(3, RATING_MAX), at(4, RATING_MAX)]);
    expect(ranked.map((e) => e.name)).toEqual(["T3", "T4", "T1", "T2"]);
    expect(ranked.map((e) => e.rank)).toEqual([1, 2, 3, 4]);
  });

  it("leaves already-ordered rows untouched", () => {
    const rows = [at(1, 95), at(2, 80)];
    expect(rankBySiteRating(rows)).toEqual(rows);
  });
});
