import { describe, expect, it } from "vite-plus/test";
import {
  BALANCE_MAX_PARTNER_GAP,
  BALANCE_MAX_SIDE_GAP,
  BALANCE_MIN_PARTNER_RATING,
  BALANCE_MIN_SIDE_WIN_RATE,
  isBalanced,
  partnersBalanced,
  sidesBalanced,
} from "../src/rating-balance";

describe("sidesBalanced", () => {
  it("passes when either rate is unknown", () => {
    expect(sidesBalanced(undefined, undefined)).toBe(true);
    expect(sidesBalanced(null, 10)).toBe(true);
    expect(sidesBalanced(90, null)).toBe(true);
    expect(sidesBalanced(Number.NaN, 20)).toBe(true);
    expect(sidesBalanced(20, Number.NaN)).toBe(true);
  });

  it("accepts the boundary values exactly", () => {
    const lo = BALANCE_MIN_SIDE_WIN_RATE;
    expect(sidesBalanced(lo, lo)).toBe(true);
    expect(sidesBalanced(lo, lo + BALANCE_MAX_SIDE_GAP)).toBe(true);
    expect(sidesBalanced(lo + BALANCE_MAX_SIDE_GAP, lo)).toBe(true);
  });

  it("rejects a side under the floor or a gap over the limit", () => {
    expect(sidesBalanced(BALANCE_MIN_SIDE_WIN_RATE - 0.1, 70)).toBe(false);
    expect(sidesBalanced(70, BALANCE_MIN_SIDE_WIN_RATE - 0.1)).toBe(false);
    expect(sidesBalanced(60, 60 + BALANCE_MAX_SIDE_GAP + 0.1)).toBe(false);
  });

  it("treats a 0% record as lopsided rather than missing", () => {
    expect(sidesBalanced(0, 0)).toBe(false);
    expect(sidesBalanced(100, 0)).toBe(false);
  });

  it("is symmetric", () => {
    expect(sidesBalanced(65, 85)).toBe(sidesBalanced(85, 65));
  });
});

describe("partnersBalanced", () => {
  it("passes with no data", () => {
    expect(partnersBalanced(undefined)).toBe(true);
    expect(partnersBalanced([])).toBe(true);
  });

  it("ignores non-finite ratings", () => {
    expect(partnersBalanced([Number.NaN, Infinity, -Infinity])).toBe(true);
    expect(partnersBalanced([Number.NaN, 95])).toBe(true);
    expect(partnersBalanced([Number.NaN, 50])).toBe(false);
  });

  it("requires every known partner to meet the floor", () => {
    expect(partnersBalanced([BALANCE_MIN_PARTNER_RATING])).toBe(true);
    expect(partnersBalanced([BALANCE_MIN_PARTNER_RATING - 0.01])).toBe(false);
    expect(partnersBalanced([99, 89])).toBe(false);
  });

  it("limits the gap between two partners, inclusively", () => {
    expect(partnersBalanced([90, 90 + BALANCE_MAX_PARTNER_GAP])).toBe(true);
    expect(partnersBalanced([90, 90 + BALANCE_MAX_PARTNER_GAP + 0.1])).toBe(false);
  });

  it("accepts unclamped ratings above 100", () => {
    expect(partnersBalanced([105, 100])).toBe(true);
  });
});

describe("isBalanced", () => {
  it("is true for an empty input", () => {
    expect(isBalanced({})).toBe(true);
  });

  it("needs both sides and partners to pass", () => {
    expect(isBalanced({ affWinRate: 70, negWinRate: 75, partnerRatings: [92, 95] })).toBe(true);
    expect(isBalanced({ affWinRate: 70, negWinRate: 40, partnerRatings: [92, 95] })).toBe(false);
    expect(isBalanced({ affWinRate: 70, negWinRate: 75, partnerRatings: [92, 70] })).toBe(false);
  });

  it("does not hold a missing signal against the team", () => {
    expect(isBalanced({ affWinRate: 70, negWinRate: 72 })).toBe(true);
    expect(isBalanced({ partnerRatings: [95] })).toBe(true);
  });
});
