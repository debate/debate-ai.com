/**
 * Order amount calculation from kuest/prediction-market.
 *
 * Converts a market or limit order into maker/taker micro-amounts without
 * touching the chain or CLOB client.
 *
 * @module @debate-ai/kuest-prediction-market/orders
 */

import { MICRO_UNIT, ORDER_SIDE, ORDER_TYPE, type OrderSide, type OrderType } from "./constants";
import { toMicro } from "./formatters";

export interface CalculateOrderAmountsArgs {
  orderType: OrderType;
  side: OrderSide;
  amount: string;
  limitPrice: string;
  limitShares: string;
  marketPriceCents?: number;
  marketMinimumShares?: string | number;
}

/**
 * Maker/taker amounts for a buy or sell.
 *
 * - Market buy: maker = stake (USDC micro), taker = shares at `marketPriceCents`.
 * - Market sell: maker = shares, taker = proceeds at `marketPriceCents`.
 * - Limit: uses `limitPrice` (cents) and `limitShares`.
 */
export function calculateOrderAmounts({
  orderType,
  side,
  amount,
  limitPrice,
  limitShares,
  marketPriceCents,
  marketMinimumShares,
}: CalculateOrderAmountsArgs) {
  let makerAmount: bigint;
  let takerAmount: bigint;
  const normalizedMarketPrice =
    Number.isFinite(marketPriceCents) && (marketPriceCents ?? 0) > 0 ? Number(marketPriceCents) / 100 : 1;

  if (orderType === ORDER_TYPE.LIMIT) {
    const normalizedLimitPrice = (Number.parseFloat(limitPrice) || 0) / 100;
    const priceMicro = BigInt(toMicro(normalizedLimitPrice));
    const sharesMicro = BigInt(toMicro(limitShares));

    if (side === ORDER_SIDE.BUY) {
      makerAmount = (priceMicro * sharesMicro) / BigInt(MICRO_UNIT);
      takerAmount = sharesMicro;
    } else {
      makerAmount = sharesMicro;
      takerAmount = (priceMicro * sharesMicro) / BigInt(MICRO_UNIT);
    }
  } else {
    makerAmount = BigInt(toMicro(amount));
    if (side === ORDER_SIDE.BUY) {
      const priceMicro = BigInt(toMicro(normalizedMarketPrice));
      const explicitMinimumShares = BigInt(toMicro(marketMinimumShares ?? 0));
      if (explicitMinimumShares > 0n && priceMicro > 0n) {
        // A fixed-share FOK must retain the terminal book price as its cap.
        // Pairing the weighted book cost with all quoted shares would encode
        // the weighted-average price and reject later, more expensive levels.
        const scale = BigInt(MICRO_UNIT);
        makerAmount = (priceMicro * explicitMinimumShares + scale - 1n) / scale;
        takerAmount = explicitMinimumShares;
      } else {
        takerAmount = priceMicro > 0n ? (makerAmount * BigInt(MICRO_UNIT)) / priceMicro : makerAmount;
      }
    } else {
      const priceMicro = BigInt(toMicro(normalizedMarketPrice));
      takerAmount = priceMicro > 0n ? (priceMicro * makerAmount) / BigInt(MICRO_UNIT) : makerAmount;
    }
  }

  return { makerAmount, takerAmount };
}
