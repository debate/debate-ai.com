/**
 * @fileoverview The caller's Prediction Markets data (`/practice/predictions`)
 * in their account downloads: their play-money wallet (`prediction_wallets`)
 * and every bet they placed (`prediction_bets`), each with the market it was
 * placed on.
 *
 * Before this, neither table was in any download, although every bet is a row
 * linked to the user. **Download everything** carries them under the top-level
 * `predictions` key (`{ wallet, bets }`), and the Prediction Markets header
 * **Download** (`?export=predictions`, `TOOL_EXPORT_MODES` in `debate-webview`)
 * downloads them on their own.
 *
 * A bet carries a copy of its market's public fields (title, kind, status,
 * currency, outcome label, resolution) so the file reads on its own; the
 * market's share vector, liquidity and creator are left out. The real-money
 * balance (`wallets`, cents) belongs to the file market and is not in here.
 *
 * Read-only: **Restore from export…** never writes bets or balances back (a
 * restored bet would mint points), so it reports them as staying in the file.
 * The tables ship as `debate-predictions` migrations, so every read answers
 * "nothing saved" when one doesn't exist yet rather than failing the export.
 *
 * Kept free of imports from the other `saved-data` modules so they can import
 * it without a cycle.
 */

import { and, asc, eq, gt, or } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { predictionBets, predictionMarkets, predictionWallets, type PredictionBetRow, type PredictionMarketRow } from "@/lib/database/schema";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** The key predictions use in Export all and in their own download. */
export const PREDICTIONS_KEY = "predictions";

/** Bets read per query while exporting. */
export const PREDICTION_EXPORT_PAGE_SIZE = 200;

/** The caller's play-money wallet as exported; `null` when they never opened Prediction Markets. */
export interface PredictionWalletExport {
  balance: number;
  grantedAt: string | null;
  updatedAt: string | null;
}

/** One bet as exported, with the public fields of the market it was placed on. */
export interface PredictionBetExport {
  id: string;
  marketId: string;
  market: {
    title: string;
    kind: string;
    status: string;
    /** `play` (points) or `usd` (cents). */
    currency: string;
    closesAt: string | null;
    resolvedOutcome: string | null;
    resolvedAt: string | null;
  };
  outcomeId: string;
  /** The outcome's text on the market, or `null` when the market no longer lists it. */
  outcomeLabel: string | null;
  stake: number;
  shares: number;
  /** Filled when the market settled (0 for a losing bet); `null` while open. */
  payout: number | null;
  createdAt: string | null;
}

export interface PredictionsExport {
  wallet: PredictionWalletExport | null;
  bets: PredictionBetExport[];
}

/** Whether `error` says a prediction table hasn't been created on this database yet. */
export function isMissingPredictionTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?prediction_(wallets|bets|markets)/i.test(message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

async function orEmpty<T>(read: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (isMissingPredictionTable(error)) return empty;
    throw error;
  }
}

const iso = (value: unknown): string | null => (value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : null);

/** The label of `outcomeId` in a market's stored `outcomes` JSON, or `null` when it can't be found. */
export function outcomeLabelOf(outcomesJson: string, outcomeId: string): string | null {
  try {
    const outcomes: unknown = JSON.parse(outcomesJson);
    if (!Array.isArray(outcomes)) return null;
    for (const outcome of outcomes) {
      if (outcome && typeof outcome === "object" && (outcome as { id?: unknown }).id === outcomeId) {
        const label = (outcome as { label?: unknown }).label;
        return typeof label === "string" ? label : null;
      }
    }
  } catch {
    // A malformed outcome list leaves the label out; the bet keeps its outcome id.
  }
  return null;
}

/**
 * The caller's wallet and bets, oldest bet first (then by id), up to `maxBets`
 * bets; `truncated` says whether more were left out. Only the caller's rows
 * are read, and `user_id` is never written to the file.
 */
export async function exportOwnPredictionRows(db: AccountDB, userId: string, maxBets: number): Promise<{ predictions: PredictionsExport; truncated: boolean }> {
  const wallet = await orEmpty(async () => {
    const [row] = await db.select().from(predictionWallets).where(eq(predictionWallets.userId, userId)).limit(1);
    return row ? { balance: row.balance, grantedAt: iso(row.grantedAt), updatedAt: iso(row.updatedAt) } : null;
  }, null as PredictionWalletExport | null);

  const bets: PredictionBetExport[] = [];
  let truncated = false;
  await orEmpty(async () => {
    let after: { createdAt: Date; id: string } | null = null;
    for (;;) {
      const limit = Math.min(PREDICTION_EXPORT_PAGE_SIZE, maxBets - bets.length + 1);
      if (limit <= 0) break;
      const page: Array<{ bet: PredictionBetRow; market: PredictionMarketRow }> = await db
        .select({ bet: predictionBets, market: predictionMarkets })
        .from(predictionBets)
        .innerJoin(predictionMarkets, eq(predictionMarkets.id, predictionBets.marketId))
        .where(
          and(
            eq(predictionBets.userId, userId),
            after
              ? or(gt(predictionBets.createdAt, after.createdAt), and(eq(predictionBets.createdAt, after.createdAt), gt(predictionBets.id, after.id)))
              : undefined,
          ),
        )
        .orderBy(asc(predictionBets.createdAt), asc(predictionBets.id))
        .limit(limit);
      for (const { bet, market } of page) {
        if (bets.length >= maxBets) {
          truncated = true;
          return;
        }
        bets.push({
          id: bet.id,
          marketId: bet.marketId,
          market: {
            title: market.title,
            kind: market.kind,
            status: market.status,
            currency: market.currency,
            closesAt: iso(market.closesAt),
            resolvedOutcome: market.resolvedOutcome ?? null,
            resolvedAt: iso(market.resolvedAt),
          },
          outcomeId: bet.outcomeId,
          outcomeLabel: outcomeLabelOf(market.outcomes, bet.outcomeId),
          stake: bet.stake,
          shares: bet.shares,
          payout: bet.payout ?? null,
          createdAt: iso(bet.createdAt),
        });
        after = { createdAt: bet.createdAt, id: bet.id };
      }
      if (page.length < limit) return;
    }
  }, undefined);

  return { predictions: { wallet, bets }, truncated };
}

/**
 * The caller's predictions as one download for the Prediction Markets header
 * (`?export=predictions`): `{ exportedAt, predictions: { wallet, bets },
 * truncated, limitPerKind }`, the same `predictions` part **Download
 * everything** writes. Someone who never opened the markets still gets a file
 * (`wallet: null`, no bets).
 */
export async function exportOwnPredictions(db: AccountDB, userId: string, now: Date, maxBets: number): Promise<{ filename: string; body: string }> {
  const { predictions, truncated } = await exportOwnPredictionRows(db, userId, maxBets);
  const file = { exportedAt: now.toISOString(), [PREDICTIONS_KEY]: predictions, truncated: truncated ? [PREDICTIONS_KEY] : [], limitPerKind: maxBets };
  return { filename: `debate-ai-predictions-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}

/** Whether an export file's `predictions` part holds anything (a wallet or at least one bet). */
export function hasPredictionData(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const { wallet, bets } = value as { wallet?: unknown; bets?: unknown };
  return (wallet !== null && wallet !== undefined) || (Array.isArray(bets) && bets.length > 0);
}
