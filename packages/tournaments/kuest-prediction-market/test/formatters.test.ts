import { describe, expect, it } from "vite-plus/test";

import { fromMicro, toCents, toMicro } from "../src/formatters";
import { OUTCOME_INDEX } from "../src/constants";
import { resolveBinaryPriceCents, resolveBinaryUnitPrice } from "../src/pricing";
import {
  hasEqualPositiveBinaryPayout,
  resolveUniqueBinaryWinningOutcomeIndexFromPayoutNumerators,
} from "../src/binary-outcome-resolution";

describe("money formatters", () => {
  it("toMicro rounds to nearest micro", () => {
    expect(toMicro(0)).toBe("0");
    expect(toMicro(1)).toBe("1000000");
    expect(toMicro(0.0000004)).toBe("0");
    expect(toMicro(0.0000005)).toBe("1");
    expect(toMicro("12.3456789")).toBe("12345679");
    expect(toMicro("0.07483805618869868")).toBe("74838");
  });

  it("fromMicro formats with precision", () => {
    expect(fromMicro("0")).toBe("0.0");
    expect(fromMicro("1000000")).toBe("1.0");
    expect(fromMicro("1234567", 6)).toBe("1.234567");
    expect(fromMicro("not-a-number", 2)).toBe("0.00");
  });

  it("toCents clamps numeric 0..1 and returns null for nullish", () => {
    expect(toCents(null)).toBeNull();
    expect(toCents(undefined)).toBeNull();
    expect(toCents(-10)).toBe(0);
    expect(toCents(0.3333)).toBe(33.3);
    expect(toCents(10)).toBe(100);
  });
});

describe("pricing", () => {
  it("resolves binary yes/no from a unit price", () => {
    expect(resolveBinaryUnitPrice(0.4, OUTCOME_INDEX.YES)).toBe(0.4);
    expect(resolveBinaryUnitPrice(0.4, OUTCOME_INDEX.NO)).toBe(0.6);
    expect(resolveBinaryPriceCents(0.4, OUTCOME_INDEX.YES)).toBe(40);
  });
});

describe("binary outcome resolution", () => {
  it("finds a unique winner from payout numerators", () => {
    expect(resolveUniqueBinaryWinningOutcomeIndexFromPayoutNumerators([1, 0])).toBe(OUTCOME_INDEX.YES);
    expect(resolveUniqueBinaryWinningOutcomeIndexFromPayoutNumerators([0, 1])).toBe(OUTCOME_INDEX.NO);
    expect(resolveUniqueBinaryWinningOutcomeIndexFromPayoutNumerators([1, 1])).toBeNull();
    expect(hasEqualPositiveBinaryPayout([1, 1])).toBe(true);
  });
});
