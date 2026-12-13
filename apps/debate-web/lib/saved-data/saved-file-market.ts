/**
 * @fileoverview The caller's File market (`/research/market`) in their
 * account downloads: their wallet balance (`wallets`), its ledger
 * (`wallet_transactions`), the files they list for sale (`file_listings`) and
 * the files they bought (`file_purchases`).
 *
 * Every one of those rows is linked to the account, yet none was in any
 * download. **Download everything** carries them under the top-level
 * `fileMarket` key (`{ wallet, transactions, listings, purchases }`), and the
 * File market header **Download** (`?export=fileMarket`, `TOOL_EXPORT_MODES`
 * in `debate-webview`) downloads them on their own.
 *
 * What of a sale belongs to whom: the file holds what the market already
 * shows the caller. A seller gets each listing's title, price, whether it is
 * on sale, its sales count and dates — never who bought it (the market never
 * names buyers). A buyer gets each purchase's title, the seller's display name
 * (as the listing shows it), the price paid and when. Ledger lines carry the
 * kind, amount, time and the listing's title, never the `ref` (it holds a
 * Stripe session id or the buyer's account id). Ids, emails, pictures and the
 * file contents are never written: a listing's contents are a snapshot of the
 * seller's own document, and a bought copy is saved to the buyer's documents,
 * so both are already in the documents download.
 *
 * Read-only: **Restore from export…** never writes these back (that would
 * mint money or purchases), so it reports them as staying in the file. The
 * tables ship as a D1 migration (`packages/debate-file-market/migrations`), so
 * each read answers "nothing saved" when its table doesn't exist yet rather
 * than failing the export.
 *
 * Kept free of imports from the other `saved-data` modules so they can import
 * it without a cycle.
 */

import { asc, eq, inArray } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { fileListings, filePurchases, user, wallets, walletTransactions } from "@/lib/database/schema";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** The key the file market uses in Export all and in its own download. */
export const FILE_MARKET_KEY = "fileMarket";

/** Listing ids per title lookup, well under D1's bound-parameter limit. */
const LISTING_ID_CHUNK = 50;

/** The caller's wallet; `null` in the export when they never opened one. */
export interface FileMarketWalletExport {
  balanceCents: number;
  updatedAt: string | null;
}

/** One wallet ledger line: `topup`, `purchase` (negative), `sale`, `referral_reward` or `referral_welcome`. */
export interface WalletTransactionExport {
  kind: string;
  amountCents: number;
  /** The listing a purchase or sale was for, by title; `null` for top-ups, referral credits and removed listings. */
  listing: string | null;
  at: string | null;
}

/** A file the caller lists (or listed) for sale. */
export interface FileListingExport {
  title: string;
  priceCents: number;
  /** Whether it is still for sale; a stopped sale stays readable by its buyers. */
  onSale: boolean;
  sales: number;
  listedAt: string | null;
  updatedAt: string | null;
}

/** A file the caller bought. */
export interface FilePurchaseExport {
  title: string;
  /** The seller's display name, as the listing shows it. */
  seller: string;
  priceCents: number;
  boughtAt: string | null;
}

export interface FileMarketExport {
  wallet: FileMarketWalletExport | null;
  transactions: WalletTransactionExport[];
  listings: FileListingExport[];
  purchases: FilePurchaseExport[];
}

/** Whether `error` says a file market table hasn't been created on this database yet. */
export function isMissingFileMarketTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?(wallets|wallet_transactions|file_listings|file_purchases)\b/i.test(message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

async function orEmpty<T>(read: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (isMissingFileMarketTable(error)) return empty;
    throw error;
  }
}

const iso = (value: unknown): string | null => (value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : null);

/** Keeps the first `max` rows of a list read with `limit(max + 1)`, saying whether more were left out. */
function capped<T>(rows: T[], max: number): { rows: T[]; truncated: boolean } {
  return rows.length > max ? { rows: rows.slice(0, max), truncated: true } : { rows, truncated: false };
}

/** Titles of the listings named by `ids` (a missing listing has none). */
async function listingTitles(db: AccountDB, ids: string[]): Promise<Map<string, string>> {
  const titles = new Map<string, string>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += LISTING_ID_CHUNK) {
    const chunk = unique.slice(i, i + LISTING_ID_CHUNK);
    const rows = await orEmpty(
      () => db.select({ id: fileListings.id, title: fileListings.title }).from(fileListings).where(inArray(fileListings.id, chunk)),
      [] as Array<{ id: string; title: string }>,
    );
    for (const row of rows) titles.set(row.id, row.title);
  }
  return titles;
}

/**
 * The caller's wallet, ledger, listings and purchases, each list oldest first
 * and holding at most `max` entries; `truncated` says whether any list left
 * entries out. Only rows the caller owns are read.
 */
export async function exportOwnFileMarketRows(db: AccountDB, userId: string, max: number): Promise<{ fileMarket: FileMarketExport; truncated: boolean }> {
  const [walletRow] = await orEmpty(
    () => db.select({ balanceCents: wallets.balanceCents, updatedAt: wallets.updatedAt }).from(wallets).where(eq(wallets.userId, userId)).limit(1),
    [] as Array<{ balanceCents: number; updatedAt: Date }>,
  );

  const ledger = capped(
    await orEmpty(
      () =>
        db
          .select({ kind: walletTransactions.kind, amountCents: walletTransactions.amountCents, listingId: walletTransactions.listingId, createdAt: walletTransactions.createdAt })
          .from(walletTransactions)
          .where(eq(walletTransactions.userId, userId))
          .orderBy(asc(walletTransactions.createdAt), asc(walletTransactions.id))
          .limit(max + 1),
      [] as Array<{ kind: string; amountCents: number; listingId: string | null; createdAt: Date }>,
    ),
    max,
  );

  const listings = capped(
    await orEmpty(
      () =>
        db
          .select({
            title: fileListings.title,
            priceCents: fileListings.priceCents,
            active: fileListings.active,
            sales: fileListings.sales,
            createdAt: fileListings.createdAt,
            updatedAt: fileListings.updatedAt,
          })
          .from(fileListings)
          .where(eq(fileListings.sellerId, userId))
          .orderBy(asc(fileListings.createdAt), asc(fileListings.id))
          .limit(max + 1),
      [] as Array<{ title: string; priceCents: number; active: boolean; sales: number; createdAt: Date; updatedAt: Date }>,
    ),
    max,
  );

  const purchases = capped(
    await orEmpty(
      () =>
        db
          .select({ title: fileListings.title, seller: user.name, priceCents: filePurchases.priceCents, createdAt: filePurchases.createdAt })
          .from(filePurchases)
          .innerJoin(fileListings, eq(fileListings.id, filePurchases.listingId))
          .leftJoin(user, eq(user.id, fileListings.sellerId))
          .where(eq(filePurchases.buyerId, userId))
          .orderBy(asc(filePurchases.createdAt), asc(filePurchases.listingId))
          .limit(max + 1),
      [] as Array<{ title: string; seller: string | null; priceCents: number; createdAt: Date }>,
    ),
    max,
  );

  const titles = await listingTitles(
    db,
    ledger.rows.flatMap((row) => (row.listingId ? [row.listingId] : [])),
  );

  return {
    fileMarket: {
      wallet: walletRow ? { balanceCents: walletRow.balanceCents, updatedAt: iso(walletRow.updatedAt) } : null,
      transactions: ledger.rows.map((row) => ({
        kind: row.kind,
        amountCents: row.amountCents,
        listing: row.listingId ? (titles.get(row.listingId) ?? null) : null,
        at: iso(row.createdAt),
      })),
      listings: listings.rows.map((row) => ({
        title: row.title,
        priceCents: row.priceCents,
        onSale: Boolean(row.active),
        sales: row.sales,
        listedAt: iso(row.createdAt),
        updatedAt: iso(row.updatedAt),
      })),
      purchases: purchases.rows.map((row) => ({ title: row.title, seller: row.seller ?? "Unknown", priceCents: row.priceCents, boughtAt: iso(row.createdAt) })),
    },
    truncated: ledger.truncated || listings.truncated || purchases.truncated,
  };
}

/** Whether an exported `fileMarket` value holds anything (used by Restore to explain a file-market-only file). */
export function hasFileMarketData(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const part = value as Record<string, unknown>;
  if (part.wallet && typeof part.wallet === "object") return true;
  return ["transactions", "listings", "purchases"].some((key) => Array.isArray(part[key]) && (part[key] as unknown[]).length > 0);
}

/**
 * The caller's file market data as one download for the File market header
 * (`?export=fileMarket`): `{ exportedAt, fileMarket: { wallet, transactions,
 * listings, purchases }, truncated, limitPerKind }`, the same `fileMarket`
 * part **Download everything** writes. Someone who never used the market still
 * gets a file (no wallet, empty lists).
 */
export async function exportOwnFileMarket(db: AccountDB, userId: string, now: Date, max: number): Promise<{ filename: string; body: string }> {
  const { fileMarket, truncated } = await exportOwnFileMarketRows(db, userId, max);
  const file = { exportedAt: now.toISOString(), [FILE_MARKET_KEY]: fileMarket, truncated: truncated ? [FILE_MARKET_KEY] : [], limitPerKind: max };
  return { filename: `debate-ai-file-market-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}
