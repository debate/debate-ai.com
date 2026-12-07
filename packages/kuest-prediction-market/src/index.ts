/**
 * Vendored Kuest prediction-market engine surface for Debate AI.
 *
 * @module @debate-ai/kuest-prediction-market
 */

export {
  MICRO_UNIT,
  ORDER_SIDE,
  ORDER_TYPE,
  OUTCOME_INDEX,
  type OrderSide,
  type OrderType,
} from "./constants";

export { formatUsdCents, fromMicro, toCents, toMicro } from "./formatters";

export { calculateOrderAmounts, type CalculateOrderAmountsArgs } from "./orders";

export { clampUnitPrice, resolveBinaryPriceCents, resolveBinaryUnitPrice } from "./pricing";

export {
  hasEqualPositiveBinaryPayout,
  resolveUniqueBinaryWinningOutcomeIndexFromPayoutNumerators,
  type BinaryOutcomeIndex,
  type OutcomeNumerator,
} from "./binary-outcome-resolution";
