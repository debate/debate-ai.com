/**
 * Extra pricing / order / payout edge cases that the base suites leave thin.
 */
import { describe, expect, it } from "vite-plus/test";

import { ORDER_SIDE, ORDER_TYPE, OUTCOME_INDEX } from "../src/constants";
import { formatUsdCents, toCents, toMicro } from "../src/formatters";
import { calculateOrderAmounts } from "../src/orders";
import { clampUnitPrice, resolveBinaryPriceCents, resolveBinaryUnitPrice } from "../src/pricing";
import {
  hasEqualPositiveBinaryPayout,
  resolveUniqueBinaryWinningOutcomeIndexFromPayoutNumerators,
} from "../src/binary-outcome-resolution";

describe("clampUnitPrice", () => {
  it("returns null for nullish or non-finite input", () => {
    expect(clampUnitPrice(null)).toBeNull();
    expect(clampUnitPrice(undefined)).toBeNull();
    expect(clampUnitPrice(Number.NaN)).toBeNull();
    expect(clampUnitPrice(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("clamps below 0 and above 1", () => {
    expect(clampUnitPrice(-0.5)).toBe(0);
    expect(clampUnitPrice(1.5)).toBe(1);
    expect(clampUnitPrice(0.42)).toBe(0.42);
  });
});

describe("resolveBinaryUnitPrice / resolveBinaryPriceCents", () => {
  it("treats values above 1 as percents", () => {
    expect(resolveBinaryUnitPrice(40, OUTCOME_INDEX.YES)).toBe(0.4);
    expect(resolveBinaryUnitPrice(40, OUTCOME_INDEX.NO)).toBe(0.6);
    expect(resolveBinaryPriceCents(40, OUTCOME_INDEX.NO)).toBe(60);
  });

  it("returns null when the market price is missing", () => {
    expect(resolveBinaryUnitPrice(null, OUTCOME_INDEX.YES)).toBeNull();
    expect(resolveBinaryPriceCents(undefined, OUTCOME_INDEX.NO)).toBeNull();
  });
});

describe("formatUsdCents / toCents / toMicro edges", () => {
  it("formats whole US cents with a dollar sign", () => {
    expect(formatUsdCents(1250)).toBe("$12.50");
    expect(formatUsdCents(-5)).toBe("-$0.05");
    expect(formatUsdCents(0)).toBe("$0.00");
  });

  it("toCents treats non-finite strings as the midpoint", () => {
    expect(toCents("not-a-number")).toBe(50);
  });

  it("toMicro returns 0 for non-finite numbers and garbage strings", () => {
    expect(toMicro(Number.NaN)).toBe("0");
    expect(toMicro("not-a-number")).toBe("0");
    expect(toMicro("1e999")).toBe("0");
  });
});

describe("calculateOrderAmounts edges", () => {
  it("computes market sell proceeds at the market price", () => {
    const result = calculateOrderAmounts({
      orderType: ORDER_TYPE.MARKET,
      side: ORDER_SIDE.SELL,
      amount: "10",
      limitPrice: "0",
      limitShares: "0",
      marketPriceCents: 25,
    });
    expect(result.makerAmount).toBe(10000000n);
    expect(result.takerAmount).toBe(2500000n);
  });

  it("falls back to a unit market price when cents are missing or zero", () => {
    const result = calculateOrderAmounts({
      orderType: ORDER_TYPE.MARKET,
      side: ORDER_SIDE.BUY,
      amount: "2",
      limitPrice: "0",
      limitShares: "0",
      marketPriceCents: 0,
    });
    expect(result.makerAmount).toBe(2000000n);
    expect(result.takerAmount).toBe(2000000n);
  });

  it("parses a zero/invalid limit price as free shares for a limit buy", () => {
    const result = calculateOrderAmounts({
      orderType: ORDER_TYPE.LIMIT,
      side: ORDER_SIDE.BUY,
      amount: "0",
      limitPrice: "",
      limitShares: "5",
    });
    expect(result.makerAmount).toBe(0n);
    expect(result.takerAmount).toBe(5000000n);
  });
});

describe("binary outcome resolution edges", () => {
  it("rejects malformed payout arrays", () => {
    expect(resolveUniqueBinaryWinningOutcomeIndexFromPayoutNumerators(null)).toBeNull();
    expect(resolveUniqueBinaryWinningOutcomeIndexFromPayoutNumerators([1])).toBeNull();
    expect(resolveUniqueBinaryWinningOutcomeIndexFromPayoutNumerators([1, " ", 3] as never)).toBeNull();
    expect(resolveUniqueBinaryWinningOutcomeIndexFromPayoutNumerators(["", 1])).toBeNull();
    expect(resolveUniqueBinaryWinningOutcomeIndexFromPayoutNumerators([0, 0])).toBeNull();
    expect(hasEqualPositiveBinaryPayout([0, 0])).toBe(false);
    expect(hasEqualPositiveBinaryPayout([2, "2"])).toBe(true);
  });

  it("accepts string numerators for a unique winner", () => {
    expect(resolveUniqueBinaryWinningOutcomeIndexFromPayoutNumerators(["3", "0"])).toBe(OUTCOME_INDEX.YES);
    expect(resolveUniqueBinaryWinningOutcomeIndexFromPayoutNumerators([0, "9"])).toBe(OUTCOME_INDEX.NO);
  });
});
