import { describe, expect, it } from "vite-plus/test";

import { ORDER_SIDE, ORDER_TYPE } from "../src/constants";
import { calculateOrderAmounts } from "../src/orders";

describe("calculateOrderAmounts", () => {
  it("computes market buy amounts", () => {
    const result = calculateOrderAmounts({
      orderType: ORDER_TYPE.MARKET,
      side: ORDER_SIDE.BUY,
      amount: "12.34",
      limitPrice: "0",
      limitShares: "0",
      marketPriceCents: 40,
    });

    expect(result.makerAmount).toBe(12340000n);
    expect(result.takerAmount).toBe(30850000n);
  });

  it("uses the terminal price cap with an explicit share quantity for MARKET BUY orders", () => {
    const result = calculateOrderAmounts({
      orderType: ORDER_TYPE.MARKET,
      side: ORDER_SIDE.BUY,
      amount: "4.50",
      limitPrice: "0",
      limitShares: "0",
      marketPriceCents: 50,
      marketMinimumShares: 10,
    });

    expect(result.makerAmount).toBe(5000000n);
    expect(result.takerAmount).toBe(10000000n);
  });

  it("computes limit sell amounts using percent-based price input", () => {
    const result = calculateOrderAmounts({
      orderType: ORDER_TYPE.LIMIT,
      side: ORDER_SIDE.SELL,
      amount: "0",
      limitPrice: "55.5",
      limitShares: "10",
    });

    expect(result.makerAmount).toBe(10000000n);
    expect(result.takerAmount).toBe(5550000n);
  });

  it("computes limit buy amounts using percent-based price input", () => {
    const result = calculateOrderAmounts({
      orderType: ORDER_TYPE.LIMIT,
      side: ORDER_SIDE.BUY,
      amount: "0",
      limitPrice: "1.3",
      limitShares: "10",
    });

    expect(result.makerAmount).toBe(130000n);
    expect(result.takerAmount).toBe(10000000n);
  });

  it("computes market buy amounts when derived prices have more than 15 significant digits", () => {
    const result = calculateOrderAmounts({
      orderType: ORDER_TYPE.MARKET,
      side: ORDER_SIDE.BUY,
      amount: "1",
      limitPrice: "0",
      limitShares: "0",
      marketPriceCents: 7.483805618869868,
    });

    expect(result.makerAmount).toBe(1000000n);
    expect(result.takerAmount).toBe(13362195n);
  });
});
