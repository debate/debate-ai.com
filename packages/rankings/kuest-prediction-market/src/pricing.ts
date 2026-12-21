/**
 * Price helpers adapted from kuest/prediction-market market-pricing,
 * without order-book dependencies.
 *
 * @module @debate-ai/kuest-prediction-market/pricing
 */

import { OUTCOME_INDEX } from "./constants";
import { toCents } from "./formatters";

/** Clamp a unit price into [0, 1], or null when missing/non-finite. */
export function clampUnitPrice(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) {
    return null;
  }

  if (value < 0) {
    return 0;
  }

  if (value > 1) {
    return 1;
  }

  return value;
}

/**
 * Resolve a binary outcome's unit price from a market-level probability
 * (0–1) or percent (0–100), flipping for NO when needed.
 */
export function resolveBinaryUnitPrice(
  marketPrice: number | null | undefined,
  outcomeIndex: typeof OUTCOME_INDEX.YES | typeof OUTCOME_INDEX.NO,
): number | null {
  const unit = clampUnitPrice(
    marketPrice == null
      ? null
      : marketPrice > 1
        ? marketPrice / 100
        : marketPrice,
  );
  if (unit == null) {
    return null;
  }

  return outcomeIndex === OUTCOME_INDEX.NO ? clampUnitPrice(1 - unit) : unit;
}

/** Binary outcome unit price as cents (one decimal), or null. */
export function resolveBinaryPriceCents(
  marketPrice: number | null | undefined,
  outcomeIndex: typeof OUTCOME_INDEX.YES | typeof OUTCOME_INDEX.NO,
): number | null {
  return toCents(resolveBinaryUnitPrice(marketPrice, outcomeIndex));
}
