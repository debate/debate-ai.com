/**
 * Order and money constants from kuest/prediction-market.
 *
 * @module @debate-ai/kuest-prediction-market/constants
 */

export const ORDER_SIDE = {
  BUY: 0,
  SELL: 1,
} as const;

export type OrderSide = (typeof ORDER_SIDE)[keyof typeof ORDER_SIDE];

export const ORDER_TYPE = {
  MARKET: "MARKET",
  LIMIT: "LIMIT",
} as const;

export type OrderType = (typeof ORDER_TYPE)[keyof typeof ORDER_TYPE];

export const OUTCOME_INDEX = {
  YES: 0,
  NO: 1,
} as const;

/** One dollar / one share in micro-units (6 decimal places). */
export const MICRO_UNIT = 1_000_000;
