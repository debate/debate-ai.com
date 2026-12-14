/**
 * @fileoverview The caller's File market (`/research/market`) in their
 * account downloads: their wallet balance (`wallets`), its ledger
 * (`wallet_transactions`), the files they list for sale (`file_listings`) and
 * the files they bought (`file_purchases`), plus the research publishers they
 * run (`research_publishers`) and the publishers they subscribe to
 * (`research_publisher_subscriptions`), and their referral program
 * (`referral_codes`, `referrals`: Give $50, Get $50 credits land in this
 * wallet).
 *
 * Every one of those rows is linked to the account, yet none was in any
 * download. **Download everything** carries them under the top-level
 * `fileMarket` key (`{ wallet, transactions, listings, purchases, publishers,
 * subscriptions, referral }`), and the
 * File market header **Download** (`?export=fileMarket`, `TOOL_EXPORT_MODES`
 * in `debate-webview`) downloads them on their own.
 *
 * What of a sale belongs to whom: the file holds what the market already
 * shows the caller. A seller gets each listing's title, price, whether it is
 * on sale, its sales count and dates — never who bought it (the market never
 * names buyers). A buyer gets each purchase's title, the seller's display name
 * (as the listing shows it), the price paid and when. Ledger lines carry the
 * kind, amount, time and the listing's title, never the `ref` (it holds a
 * Stripe session id or the buyer's account id); a subscription line names the
 * publisher instead. A publisher's owner gets each publisher as its page shows
 * it, with the live subscriber count — never who subscribed. A subscriber gets
 * the publisher's name and page, the price paid, when the month started and
 * ends, and whether it is still live. The referral part holds what the
 * referral dialog shows: the caller's code and link, credits earned, how many
 * friends were rewarded or still wait on payment, and the code the caller
 * signed up with (and its status) — never which friends, and reading it never
 * mints a code. Ids, emails, pictures and the
 * file contents are never written: a listing's contents are a snapshot of the
 * seller's own document, and a bought copy is saved to the buyer's documents,
 * so both are already in the documents download.
 *
 * Read-only: **Restore from export…** never writes these back (that would
 * mint money or purchases), so it reports them as staying in the file. The
 * market tables ship as a D1 migration (`packages/debate-file-market/migrations`)
 * and the publisher tables are created on first use (`lib/market/publishers.ts`),
 * so each read answers "nothing saved" when its table doesn't exist yet rather
 * than failing the export.
 *
 * Kept free of imports from the other `saved-data` modules so they can import
 * it without a cycle.
 */

import { and, asc, count, eq, gt, inArray, sum } from "drizzle-orm";
import { publisherHref, readStudents } from "@debate-ai/file-market";
import type { getDBFromContext } from "@/lib/database/context";
import {
  fileListings,
  filePurchases,
  referralCodes,
  referrals,
  researchPublishers,
  researchPublisherSubscriptions,
  user,
  wallets,
  walletTransactions,
} from "@/lib/database/schema";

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

/**
 * One wallet ledger line: `topup`, `purchase` (negative), `sale`,
 * `subscription` (negative), `subscription_sale`, `referral_reward` or
 * `referral_welcome`.
 */
export interface WalletTransactionExport {
  kind: string;
  amountCents: number;
  /** The listing a purchase or sale was for, by title; `null` for top-ups, referral credits and removed listings. */
  listing: string | null;
  /** The research publisher a subscription payment was for, by name; `null` for every other line and removed publishers. */
  publisher: string | null;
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

/** A research publisher the caller runs, as its page shows it. */
export interface ResearchPublisherExport {
  name: string;
  /** Its page, `/research/publishers/<slug>`. */
  page: string;
  description: string;
  researchGroup: string;
  students: string[];
  years: string;
  website: string;
  /** Monthly subscription price; 0 is free. */
  priceCents: number;
  /** How many readers hold a live subscription right now (never who). */
  subscribers: number;
  createdAt: string | null;
  updatedAt: string | null;
}

/** A research publisher the caller subscribes (or subscribed) to. */
export interface PublisherSubscriptionExport {
  publisher: string;
  /** The publisher's page, `/research/publishers/<slug>`. */
  page: string;
  /** What the latest month cost; 0 for a free publisher. */
  priceCents: number;
  startedAt: string | null;
  /** When the paid month ends. */
  expiresAt: string | null;
  /** Whether the month is still running at export time. */
  active: boolean;
}

/**
 * The caller's referral program, as the referral dialog shows it; `null` when
 * they never opened it and never signed up with a code.
 */
export interface ReferralExport {
  /** Their shareable code; `null` when they never opened the referral dialog (exporting never mints one). */
  code: string | null;
  /** Their share link, `/?ref=<code>`; `null` without a code. */
  link: string | null;
  /** Total `referral_reward` credits on their ledger. */
  earnedCents: number;
  /** Friends whose first Pro charge earned the caller a reward (a count, never who). */
  rewardedFriends: number;
  /** Friends who used the code and still wait on their first Pro charge (a count, never who). */
  pendingFriends: number;
  /** The code the caller signed up with, and whether it paid out yet. */
  referredWith: { code: string; status: string } | null;
}

export interface FileMarketExport {
  wallet: FileMarketWalletExport | null;
  transactions: WalletTransactionExport[];
  listings: FileListingExport[];
  purchases: FilePurchaseExport[];
  publishers: ResearchPublisherExport[];
  subscriptions: PublisherSubscriptionExport[];
  referral: ReferralExport | null;
}

/** Whether `error` says a file market table hasn't been created on this database yet. */
export function isMissingFileMarketTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?(wallets|wallet_transactions|file_listings|file_purchases|research_publishers|research_publisher_subscriptions|referral_codes|referrals)\b/i.test(message)) return true;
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
 * The publisher a subscription ledger line paid for, read from its `ref`
 * (`subscription:<publisherId>:…` or `subscription-sale:<publisherId>:…`,
 * written by `subscribe` in `lib/market/publishers.ts`). The ref itself never
 * reaches the file.
 */
export function subscriptionPublisherId(kind: string, ref: string | null): string | null {
  if (!ref || (kind !== "subscription" && kind !== "subscription_sale")) return null;
  const match = /^subscription(?:-sale)?:([^:]+):/.exec(ref);
  return match ? match[1]! : null;
}

/** Names of the publishers named by `ids` (a removed publisher has none). */
async function publisherNames(db: AccountDB, ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += LISTING_ID_CHUNK) {
    const chunk = unique.slice(i, i + LISTING_ID_CHUNK);
    const rows = await orEmpty(
      () => db.select({ id: researchPublishers.id, name: researchPublishers.name }).from(researchPublishers).where(inArray(researchPublishers.id, chunk)),
      [] as Array<{ id: string; name: string }>,
    );
    for (const row of rows) names.set(row.id, row.name);
  }
  return names;
}

/** Live subscriber counts of the publishers named by `ids`, as their pages show them. */
async function liveSubscriberCounts(db: AccountDB, ids: string[], now: Date): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (let i = 0; i < ids.length; i += LISTING_ID_CHUNK) {
    const chunk = ids.slice(i, i + LISTING_ID_CHUNK);
    const rows = await orEmpty(
      () =>
        db
          .select({ id: researchPublisherSubscriptions.publisherId, n: count() })
          .from(researchPublisherSubscriptions)
          .where(and(inArray(researchPublisherSubscriptions.publisherId, chunk), gt(researchPublisherSubscriptions.expiresAt, now)))
          .groupBy(researchPublisherSubscriptions.publisherId),
      [] as Array<{ id: string; n: number }>,
    );
    for (const row of rows) counts.set(row.id, row.n);
  }
  return counts;
}

/**
 * The caller's referral program as the referral dialog shows it (code, link,
 * credits earned, rewarded and pending friend counts, the code they signed up
 * with). Read-only: unlike `getReferralSummary` it never mints a code, and it
 * never names a friend. `null` when there is nothing to show; a database
 * without the referral tables (they are created on first use) reads as `null`.
 */
export async function readOwnReferral(db: AccountDB, userId: string): Promise<ReferralExport | null> {
  const [codeRow] = await orEmpty(
    () => db.select({ code: referralCodes.code }).from(referralCodes).where(eq(referralCodes.userId, userId)).limit(1),
    [] as Array<{ code: string }>,
  );
  const [referredWith] = await orEmpty(
    () => db.select({ code: referrals.code, status: referrals.status }).from(referrals).where(eq(referrals.refereeUserId, userId)).limit(1),
    [] as Array<{ code: string; status: string }>,
  );
  const friends = await orEmpty(
    () =>
      db
        .select({ status: referrals.status, n: count() })
        .from(referrals)
        .where(eq(referrals.referrerUserId, userId))
        .groupBy(referrals.status),
    [] as Array<{ status: string; n: number }>,
  );
  const [earned] = await orEmpty(
    () =>
      db
        .select({ total: sum(walletTransactions.amountCents) })
        .from(walletTransactions)
        .where(and(eq(walletTransactions.userId, userId), eq(walletTransactions.kind, "referral_reward"))),
    [] as Array<{ total: string | number | null }>,
  );
  const friendCount = (status: string) => Number(friends.find((row) => row.status === status)?.n ?? 0);
  const referral: ReferralExport = {
    code: codeRow?.code ?? null,
    link: codeRow ? `/?ref=${encodeURIComponent(codeRow.code)}` : null,
    earnedCents: Number(earned?.total ?? 0),
    rewardedFriends: friendCount("rewarded"),
    pendingFriends: friendCount("pending"),
    referredWith: referredWith ? { code: referredWith.code, status: referredWith.status } : null,
  };
  const empty = !referral.code && !referral.referredWith && referral.earnedCents === 0 && referral.rewardedFriends === 0 && referral.pendingFriends === 0;
  return empty ? null : referral;
}

/**
 * The caller's wallet, ledger, listings, purchases, the publishers they run
 * and the publishers they subscribe to (each list oldest first and holding at
 * most `max` entries), and their referral program; `truncated` says whether any list left entries out. Only
 * rows the caller owns are read (a publisher's subscribers only as a count).
 */
export async function exportOwnFileMarketRows(
  db: AccountDB,
  userId: string,
  max: number,
  now: Date = new Date(),
): Promise<{ fileMarket: FileMarketExport; truncated: boolean }> {
  const [walletRow] = await orEmpty(
    () => db.select({ balanceCents: wallets.balanceCents, updatedAt: wallets.updatedAt }).from(wallets).where(eq(wallets.userId, userId)).limit(1),
    [] as Array<{ balanceCents: number; updatedAt: Date }>,
  );

  const ledger = capped(
    await orEmpty(
      () =>
        db
          .select({
            kind: walletTransactions.kind,
            amountCents: walletTransactions.amountCents,
            listingId: walletTransactions.listingId,
            ref: walletTransactions.ref,
            createdAt: walletTransactions.createdAt,
          })
          .from(walletTransactions)
          .where(eq(walletTransactions.userId, userId))
          .orderBy(asc(walletTransactions.createdAt), asc(walletTransactions.id))
          .limit(max + 1),
      [] as Array<{ kind: string; amountCents: number; listingId: string | null; ref: string | null; createdAt: Date }>,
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

  const publishers = capped(
    await orEmpty(
      () =>
        db
          .select({
            id: researchPublishers.id,
            slug: researchPublishers.slug,
            name: researchPublishers.name,
            description: researchPublishers.description,
            researchGroup: researchPublishers.researchGroup,
            students: researchPublishers.students,
            years: researchPublishers.years,
            website: researchPublishers.website,
            priceCents: researchPublishers.priceCents,
            createdAt: researchPublishers.createdAt,
            updatedAt: researchPublishers.updatedAt,
          })
          .from(researchPublishers)
          .where(eq(researchPublishers.ownerId, userId))
          .orderBy(asc(researchPublishers.createdAt), asc(researchPublishers.id))
          .limit(max + 1),
      [] as Array<{
        id: string;
        slug: string;
        name: string;
        description: string;
        researchGroup: string;
        students: string;
        years: string;
        website: string;
        priceCents: number;
        createdAt: Date;
        updatedAt: Date;
      }>,
    ),
    max,
  );

  const subscriptions = capped(
    await orEmpty(
      () =>
        db
          .select({
            name: researchPublishers.name,
            slug: researchPublishers.slug,
            priceCents: researchPublisherSubscriptions.priceCents,
            startedAt: researchPublisherSubscriptions.startedAt,
            expiresAt: researchPublisherSubscriptions.expiresAt,
          })
          .from(researchPublisherSubscriptions)
          .innerJoin(researchPublishers, eq(researchPublishers.id, researchPublisherSubscriptions.publisherId))
          .where(eq(researchPublisherSubscriptions.userId, userId))
          .orderBy(asc(researchPublisherSubscriptions.startedAt), asc(researchPublisherSubscriptions.publisherId))
          .limit(max + 1),
      [] as Array<{ name: string; slug: string; priceCents: number; startedAt: Date; expiresAt: Date }>,
    ),
    max,
  );

  const referral = await readOwnReferral(db, userId);

  const titles = await listingTitles(
    db,
    ledger.rows.flatMap((row) => (row.listingId ? [row.listingId] : [])),
  );
  const ledgerPublisherIds = ledger.rows.map((row) => subscriptionPublisherId(row.kind, row.ref));
  const names = await publisherNames(
    db,
    ledgerPublisherIds.filter((id): id is string => id !== null),
  );
  const subscriberCounts = await liveSubscriberCounts(
    db,
    publishers.rows.map((row) => row.id),
    now,
  );

  return {
    fileMarket: {
      wallet: walletRow ? { balanceCents: walletRow.balanceCents, updatedAt: iso(walletRow.updatedAt) } : null,
      transactions: ledger.rows.map((row, i) => {
        const publisherId = ledgerPublisherIds[i];
        return {
          kind: row.kind,
          amountCents: row.amountCents,
          listing: row.listingId ? (titles.get(row.listingId) ?? null) : null,
          publisher: publisherId ? (names.get(publisherId) ?? null) : null,
          at: iso(row.createdAt),
        };
      }),
      listings: listings.rows.map((row) => ({
        title: row.title,
        priceCents: row.priceCents,
        onSale: Boolean(row.active),
        sales: row.sales,
        listedAt: iso(row.createdAt),
        updatedAt: iso(row.updatedAt),
      })),
      purchases: purchases.rows.map((row) => ({ title: row.title, seller: row.seller ?? "Unknown", priceCents: row.priceCents, boughtAt: iso(row.createdAt) })),
      publishers: publishers.rows.map((row) => ({
        name: row.name,
        page: publisherHref(row.slug),
        description: row.description,
        researchGroup: row.researchGroup,
        students: readStudents(row.students),
        years: row.years,
        website: row.website,
        priceCents: row.priceCents,
        subscribers: subscriberCounts.get(row.id) ?? 0,
        createdAt: iso(row.createdAt),
        updatedAt: iso(row.updatedAt),
      })),
      subscriptions: subscriptions.rows.map((row) => ({
        publisher: row.name,
        page: publisherHref(row.slug),
        priceCents: row.priceCents,
        startedAt: iso(row.startedAt),
        expiresAt: iso(row.expiresAt),
        active: row.expiresAt instanceof Date && row.expiresAt.getTime() > now.getTime(),
      })),
      referral,
    },
    truncated: ledger.truncated || listings.truncated || purchases.truncated || publishers.truncated || subscriptions.truncated,
  };
}

/** Whether an exported `fileMarket` value holds anything (used by Restore to explain a file-market-only file). */
export function hasFileMarketData(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const part = value as Record<string, unknown>;
  if (part.wallet && typeof part.wallet === "object") return true;
  if (part.referral && typeof part.referral === "object" && !Array.isArray(part.referral)) return true;
  return ["transactions", "listings", "purchases", "publishers", "subscriptions"].some((key) => Array.isArray(part[key]) && (part[key] as unknown[]).length > 0);
}

/**
 * The caller's file market data as one download for the File market header
 * (`?export=fileMarket`): `{ exportedAt, fileMarket: { wallet, transactions,
 * listings, purchases, publishers, subscriptions, referral }, truncated, limitPerKind }`, the same `fileMarket`
 * part **Download everything** writes. Someone who never used the market still
 * gets a file (no wallet, empty lists).
 */
export async function exportOwnFileMarket(db: AccountDB, userId: string, now: Date, max: number): Promise<{ filename: string; body: string }> {
  const { fileMarket, truncated } = await exportOwnFileMarketRows(db, userId, max, now);
  const file = { exportedAt: now.toISOString(), [FILE_MARKET_KEY]: fileMarket, truncated: truncated ? [FILE_MARKET_KEY] : [], limitPerKind: max };
  return { filename: `debate-ai-file-market-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}
