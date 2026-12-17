/**
 * @fileoverview Play-money and real-money prediction markets on debates,
 * tournament winners and team rating moves.
 *
 * This package is the framework-free core: LMSR price discovery, the
 * Kuest-backed order engine facade (`engine`), payout and settlement rules,
 * request validation and wire types, plus the D1 migration in `migrations/`.
 * The routes and queries live in `apps/debate-ai.com` (`app/api/predictions`,
 * `lib/predictions`); the page is `debate-webview`'s `/practice/predictions`.
 * The browser calls are exported separately from `debate-predictions/client`.
 *
 * @module debate-predictions
 */

export * from "./types";
export {
  lmsrCost,
  lmsrCostToBuy,
  lmsrPrices,
  lmsrSharesForStake,
  type BetQuote,
} from "./lmsr";
export * from "./engine";
export * from "./settle";
export * from "./validation";
export * from "./format";
export * from "./presets";
export * from "./related-markets";
