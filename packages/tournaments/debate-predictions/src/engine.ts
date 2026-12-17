/**
 * @fileoverview Prediction market engine facade.
 *
 * Debate AI keeps Hanson's LMSR for continuous multi-outcome price discovery
 * and AMM fills. Order stake↔share micro-amounts and cents helpers come from
 * the vendored Kuest engine (`@debate-ai/kuest-prediction-market`), so play and
 * real-money markets share one order-math path.
 *
 * @module debate-predictions/engine
 */

import {
  ORDER_SIDE,
  ORDER_TYPE,
  calculateOrderAmounts,
  fromMicro,
  toCents,
  type CalculateOrderAmountsArgs,
} from "@debate-ai/kuest-prediction-market";

import {
  lmsrPrices,
  lmsrSharesForStake,
  quoteBet as quoteLmsrBet,
  type BetQuote,
} from "./lmsr";
import type { MarketCurrency } from "./types";

/** A filled market buy: LMSR shares plus Kuest maker/taker micro-amounts. */
export interface MarketBuyFill extends BetQuote {
  /** Stake locked as maker amount (micro-units of the market's currency). */
  makerAmount: bigint;
  /** Shares received as taker amount (micro-units). */
  takerAmount: bigint;
  /** Average fill price in cents (one decimal), from Kuest `toCents`. */
  averagePriceCents: number | null;
}

/**
 * Stake shown to Kuest `calculateOrderAmounts` as a decimal currency amount.
 * Play markets treat one point as one dollar of notional; USD markets store
 * whole cents, so we convert to dollars.
 */
export function stakeAsOrderAmount(stake: number, currency: MarketCurrency): string {
  if (!(stake > 0) || !Number.isFinite(stake)) return "0";
  if (currency === "usd") return (stake / 100).toFixed(2);
  return String(stake);
}

/** Kuest market-buy amounts at a unit price for the given stake/currency. */
export function marketBuyOrderAmounts(
  stake: number,
  unitPrice: number,
  currency: MarketCurrency,
  options?: { marketMinimumShares?: string | number },
): ReturnType<typeof calculateOrderAmounts> {
  const args: CalculateOrderAmountsArgs = {
    orderType: ORDER_TYPE.MARKET,
    side: ORDER_SIDE.BUY,
    amount: stakeAsOrderAmount(stake, currency),
    limitPrice: "0",
    limitShares: "0",
    marketPriceCents: toCents(unitPrice) ?? undefined,
    marketMinimumShares: options?.marketMinimumShares,
  };
  return calculateOrderAmounts(args);
}

/**
 * Quotes a bet with LMSR economics, attaching Kuest order amounts for the
 * average fill price so play and USD UIs share one engine path.
 */
export function quoteBet(
  shares: readonly number[],
  liquidity: number,
  outcome: number,
  stake: number,
  currency: MarketCurrency = "play",
): MarketBuyFill {
  const quote = quoteLmsrBet(shares, liquidity, outcome, stake);
  const order = marketBuyOrderAmounts(stake, quote.averagePrice || lmsrPrices(shares, liquidity)[outcome] || 0.5, currency);
  return {
    ...quote,
    makerAmount: order.makerAmount,
    takerAmount: order.takerAmount,
    averagePriceCents: toCents(quote.averagePrice),
  };
}

/**
 * Places the LMSR fill for `stake` on `outcome`, returning shares plus the
 * Kuest maker/taker amounts that describe the same fill.
 */
export function fillMarketBuy(
  shares: readonly number[],
  liquidity: number,
  outcome: number,
  stake: number,
  currency: MarketCurrency = "play",
): MarketBuyFill {
  const bought = lmsrSharesForStake(shares, liquidity, outcome, stake);
  const after = shares.slice();
  after[outcome] += bought;
  const averagePrice = bought > 0 ? stake / bought : 0;
  const order = marketBuyOrderAmounts(stake, averagePrice || lmsrPrices(shares, liquidity)[outcome] || 0.5, currency);
  return {
    shares: bought,
    averagePrice,
    priceAfter: lmsrPrices(after, liquidity)[outcome],
    payoutIfWin: Math.floor(bought),
    makerAmount: order.makerAmount,
    takerAmount: order.takerAmount,
    averagePriceCents: toCents(averagePrice),
  };
}

/** Human-readable share count from a Kuest taker micro-amount. */
export function sharesFromTakerAmount(takerAmount: bigint): number {
  return Number(fromMicro(takerAmount.toString(), 6));
}

export {
  ORDER_SIDE,
  ORDER_TYPE,
  calculateOrderAmounts,
  fromMicro,
  toCents,
};
