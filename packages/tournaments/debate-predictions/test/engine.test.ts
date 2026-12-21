import { describe, expect, it } from "vite-plus/test";

import {
  fillMarketBuy,
  marketBuyOrderAmounts,
  quoteBet,
  stakeAsOrderAmount,
} from "../src/engine";
import { lmsrSharesForStake } from "../src/lmsr";

describe("stakeAsOrderAmount", () => {
  it("passes play stakes through and converts usd cents to dollars", () => {
    expect(stakeAsOrderAmount(50, "play")).toBe("50");
    expect(stakeAsOrderAmount(1050, "usd")).toBe("10.50");
    expect(stakeAsOrderAmount(0, "usd")).toBe("0");
  });
});

describe("quoteBet / fillMarketBuy", () => {
  it("matches LMSR shares and attaches Kuest order amounts", () => {
    const shares = [0, 0];
    const stake = 50;
    const quote = quoteBet(shares, 100, 0, stake, "play");
    const bought = lmsrSharesForStake(shares, 100, 0, stake);

    expect(quote.shares).toBeCloseTo(bought, 10);
    expect(quote.makerAmount).toBeGreaterThan(0n);
    expect(quote.takerAmount).toBeGreaterThan(0n);
    expect(quote.averagePriceCents).not.toBeNull();

    const fill = fillMarketBuy(shares, 100, 0, stake, "play");
    expect(fill.shares).toBeCloseTo(bought, 10);
    expect(fill.makerAmount).toBe(quote.makerAmount);
  });

  it("sizes USD market buys from cents via Kuest", () => {
    const order = marketBuyOrderAmounts(100, 0.5, "usd");
    // $1.00 at 50¢ → 2 shares
    expect(order.makerAmount).toBe(1000000n);
    expect(order.takerAmount).toBe(2000000n);
  });
});
