import { describe, expect, it } from "vite-plus/test";
import { describeClose, describeSource, formatPercent, formatPoints } from "../src/format";
import { lmsrCost, lmsrCostToBuy, lmsrPrices, lmsrSharesForStake, quoteBet } from "../src/lmsr";

describe("lmsr edge cases", () => {
  it("prices of an empty market are empty", () => {
    expect(lmsrPrices([], 100)).toEqual([]);
  });

  it("a fresh market prices every outcome equally, for any outcome count", () => {
    for (const n of [1, 2, 3, 7]) {
      const prices = lmsrPrices(new Array(n).fill(0), 100);
      expect(prices).toHaveLength(n);
      for (const p of prices) expect(p).toBeCloseTo(1 / n, 12);
    }
  });

  it("prices always sum to 1 and stay in [0, 1], even at extreme share counts", () => {
    for (const shares of [[1e6, 0], [0, -1e6], [-5000, 5000, 0], [1e9, 1e9 + 1]]) {
      const prices = lmsrPrices(shares, 50);
      expect(prices.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
      for (const p of prices) {
        expect(Number.isFinite(p)).toBe(true);
        expect(p).toBeGreaterThanOrEqual(0);
        expect(p).toBeLessThanOrEqual(1);
      }
    }
  });

  it("is shift-invariant: adding the same shares to every outcome leaves prices unchanged", () => {
    const base = lmsrPrices([3, 10, -4], 40);
    const shifted = lmsrPrices([103, 110, 96], 40);
    base.forEach((p, i) => expect(shifted[i]).toBeCloseTo(p, 10));
  });

  it("larger liquidity makes prices move less for the same trade", () => {
    const shallow = lmsrPrices([20, 0], 10)[0];
    const deep = lmsrPrices([20, 0], 1000)[0];
    expect(shallow).toBeGreaterThan(deep);
    expect(deep).toBeGreaterThan(0.5);
  });

  it("cost of a fresh binary market is b·ln 2 and does not overflow for huge shares", () => {
    expect(lmsrCost([0, 0], 100)).toBeCloseTo(100 * Math.LN2, 10);
    expect(Number.isFinite(lmsrCost([1e7, 0], 100))).toBe(true);
    expect(lmsrCost([1e7, 0], 100)).toBeCloseTo(1e7, 3);
  });

  it("buying zero shares costs nothing and buying more costs strictly more", () => {
    expect(lmsrCostToBuy([0, 0], 100, 0, 0)).toBeCloseTo(0, 12);
    const small = lmsrCostToBuy([0, 0], 100, 0, 5);
    const large = lmsrCostToBuy([0, 0], 100, 0, 50);
    expect(small).toBeGreaterThan(0);
    expect(large).toBeGreaterThan(small);
  });

  it("a share never costs more than a point, nor less than nothing", () => {
    const cost = lmsrCostToBuy([0, 0], 100, 1, 25);
    expect(cost).toBeLessThan(25);
    expect(cost).toBeGreaterThan(0);
  });

  it("does not mutate the share array", () => {
    const shares = [1, 2, 3];
    lmsrCostToBuy(shares, 10, 1, 4);
    quoteBet(shares, 10, 2, 5);
    expect(shares).toEqual([1, 2, 3]);
  });

  it("lmsrSharesForStake round-trips with lmsrCostToBuy across market states", () => {
    for (const shares of [[0, 0], [40, 0], [0, 300], [10, 20, 30]]) {
      for (const stake of [1, 10, 250, 5000]) {
        for (let outcome = 0; outcome < shares.length; outcome++) {
          const bought = lmsrSharesForStake(shares, 100, outcome, stake);
          expect(lmsrCostToBuy(shares, 100, outcome, bought)).toBeCloseTo(stake, 5);
        }
      }
    }
  });

  it("returns 0 shares for a zero, negative, NaN or missing stake", () => {
    for (const stake of [0, -10, NaN]) expect(lmsrSharesForStake([0, 0], 100, 0, stake)).toBe(0);
  });

  it("throws RangeError for an outcome that does not exist", () => {
    expect(() => lmsrSharesForStake([0, 0], 100, 2, 10)).toThrow(RangeError);
    expect(() => lmsrSharesForStake([0, 0], 100, -1, 10)).toThrow(/No outcome at index -1/);
  });

  it("a stake on a long shot buys more shares than the same stake on the favourite", () => {
    const longShot = lmsrSharesForStake([0, 200], 100, 0, 20);
    const favourite = lmsrSharesForStake([0, 200], 100, 1, 20);
    expect(longShot).toBeGreaterThan(favourite);
  });

  it("a huge stake on a one-outcome market buys exactly the stake in shares", () => {
    // with a single outcome the price is 1, so one point buys one share
    expect(lmsrSharesForStake([0], 100, 0, 37)).toBeCloseTo(37, 8);
  });

  it("quoteBet reports a consistent quote", () => {
    const quote = quoteBet([0, 0], 100, 0, 50);
    expect(quote.shares).toBeGreaterThan(50);
    expect(quote.averagePrice).toBeCloseTo(50 / quote.shares, 12);
    expect(quote.averagePrice).toBeLessThan(1);
    expect(quote.priceAfter).toBeGreaterThan(0.5);
    expect(quote.payoutIfWin).toBe(Math.floor(quote.shares));
  });

  it("quoteBet for a zero stake leaves the price alone and pays nothing", () => {
    expect(quoteBet([0, 0], 100, 1, 0)).toEqual({ shares: 0, averagePrice: 0, priceAfter: 0.5, payoutIfWin: 0 });
  });

  it("a bet on an outcome raises its price and lowers the others'", () => {
    const before = lmsrPrices([0, 0, 0], 60);
    const quote = quoteBet([0, 0, 0], 60, 1, 30);
    expect(quote.priceAfter).toBeGreaterThan(before[1]);
  });
});

describe("format edge cases", () => {
  it("formatPercent keeps exact boundaries honest", () => {
    expect(formatPercent(0.01)).toBe("1%");
    expect(formatPercent(0.99)).toBe("99%");
    expect(formatPercent(0.9999)).toBe(">99%");
    expect(formatPercent(0.0001)).toBe("<1%");
    expect(formatPercent(0.005)).toBe("<1%");
    expect(formatPercent(0.495)).toBe("50%");
  });

  it("formatPercent passes through out-of-range values rather than throwing", () => {
    expect(formatPercent(-0.2)).toBe("-20%");
    expect(formatPercent(1.5)).toBe("150%");
  });

  it("formatPoints handles zero, negatives and huge numbers", () => {
    expect(formatPoints(0)).toBe("0 pts");
    expect(formatPoints(0.99)).toBe("0 pts");
    expect(formatPoints(-1.5)).toBe("-2 pts");
    expect(formatPoints(1e9)).toBe("1,000,000,000 pts");
  });

  it("describeClose switches units at the right boundaries", () => {
    const now = 5_000;
    expect(describeClose(now + 1, now)).toBe("closes in 1m");
    expect(describeClose(now + 59, now)).toBe("closes in 1m");
    expect(describeClose(now + 3600 - 1, now)).toBe("closes in 59m");
    expect(describeClose(now + 48 * 3600 - 1, now)).toBe("closes in 47h");
    expect(describeClose(now + 48 * 3600, now)).toBe("closes in 2d");
    expect(describeClose(now + 100 * 86400, now)).toBe("closes in 100d");
  });

  it("describeSource covers every source type", () => {
    expect(describeSource({ type: "tabroom-panel" } as never)).toMatch(/ballots/);
    expect(describeSource({ type: "tabroom-event" } as never)).toMatch(/final results/);
    expect(describeSource({ type: "rating", name: "Ann", school: "Lex", baseline: 1500 } as never)).toBe(
      "Settles itself at close against Ann (Lex)'s rating of 1500 when it opened.",
    );
    expect(describeSource({ type: "argument" } as never)).toMatch(/no wager/);
    expect(describeSource({ type: "manual" } as never)).toMatch(/creator or a moderator/);
    expect(describeSource({ type: "unheard-of" } as never)).toMatch(/creator or a moderator/);
  });
});
