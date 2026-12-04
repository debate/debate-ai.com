/**
 * @fileoverview Referral-program reads and writes: mint a shareable code,
 * attach a friend who signed up with it, and credit both wallets once that
 * friend's card is charged past any trial (Stripe status `active`).
 *
 * Credits go through the file-market wallet helpers so the ledger stays one
 * place (`wallet_transactions`). Each award is idempotent on `ref`. Caps:
 * at most {@link REFERRAL_MAX_REWARDS_PER_REFERRER} successful rewards per
 * referrer, and at most {@link REFERRAL_MONTHLY_DISTRIBUTION_CAP_CENTS} of
 * referral credits distributed globally per UTC calendar month.
 *
 * @module lib/referrals/queries
 */

import { and, count, eq, gte, inArray, sum } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import {
  referralCodes,
  referrals,
  user,
  walletTransactions,
} from "@/lib/database/schema";
import { credit } from "@/lib/market/queries";
import { getActiveSubscription } from "@/lib/stripe/store";
import {
  REFERRAL_CODE_LENGTH,
  REFERRAL_DISTRIBUTION_PER_SUCCESS_CENTS,
  REFERRAL_MAX_REWARDS_PER_REFERRER,
  REFERRAL_MONTHLY_DISTRIBUTION_CAP_CENTS,
  REFERRAL_REWARD_CENTS,
  REFERRAL_WELCOME_CENTS,
} from "./constants";
import { ensureReferralTables } from "./ensure-tables";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

/**
 * Stripe subscription statuses that mean the friend's card was charged past
 * any trial. `trialing` never qualifies; `past_due` is a failed charge.
 */
export const REFERRAL_REWARD_STATUSES: ReadonlySet<string> = new Set(["active"]);

/** A referral action the API refused, with the status the route should answer. */
export class ReferralActionError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Alphabet without ambiguous I/O/0/1 so codes stay easy to read aloud. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(length = REFERRAL_CODE_LENGTH): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (const byte of bytes) out += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return out;
}

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Start of the current UTC calendar month (for the global monthly cap). */
export function startOfUtcMonth(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** The caller's account, or `null` when the id names no (or a guest) user. */
async function getRealUser(db: Db, userId: string) {
  const [row] = await db
    .select({ id: user.id, isAnonymous: user.isAnonymous })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!row || row.isAnonymous) return null;
  return row;
}

async function countRewardedForReferrer(db: Db, referrerUserId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(referrals)
    .where(and(eq(referrals.referrerUserId, referrerUserId), eq(referrals.status, "rewarded")));
  return Number(row?.n ?? 0);
}

/** Sum of referral_reward + referral_welcome cents credited since `since`. */
async function referralCreditsDistributedSince(db: Db, since: Date): Promise<number> {
  const [row] = await db
    .select({ total: sum(walletTransactions.amountCents) })
    .from(walletTransactions)
    .where(
      and(
        inArray(walletTransactions.kind, ["referral_reward", "referral_welcome"]),
        gte(walletTransactions.createdAt, since),
      ),
    );
  return Number(row?.total ?? 0);
}

/**
 * The account's shareable referral code, minting one the first time it is
 * asked for. Retries a few times if a newly drawn code collides.
 */
export async function getOrCreateReferralCode(db: Db, userId: string): Promise<string> {
  await ensureReferralTables(db);
  const account = await getRealUser(db, userId);
  if (!account) throw new ReferralActionError("Sign in with an account to get a referral link.", 401);

  const [existing] = await db
    .select({ code: referralCodes.code })
    .from(referralCodes)
    .where(eq(referralCodes.userId, userId))
    .limit(1);
  if (existing) return existing.code;

  for (let attempt = 0; attempt < 8; attempt++) {
    const code = randomCode();
    try {
      await db.insert(referralCodes).values({ userId, code, createdAt: new Date() });
      return code;
    } catch {
      const [raced] = await db
        .select({ code: referralCodes.code })
        .from(referralCodes)
        .where(eq(referralCodes.userId, userId))
        .limit(1);
      if (raced) return raced.code;
    }
  }
  throw new ReferralActionError("Could not mint a referral code. Try again.", 500);
}

/**
 * Attaches the signed-in user as the friend of whoever owns `code`. Idempotent
 * when they already claimed that same code; refuses self-referral and a second
 * referrer.
 */
export async function claimReferralCode(db: Db, refereeUserId: string, rawCode: string): Promise<{ code: string; status: string }> {
  await ensureReferralTables(db);
  const code = normalizeCode(rawCode);
  if (code.length < 4 || code.length > 32) {
    throw new ReferralActionError("That referral code does not look valid.", 400);
  }

  const referee = await getRealUser(db, refereeUserId);
  if (!referee) throw new ReferralActionError("Sign in with an account to use a referral code.", 401);

  const [owner] = await db
    .select({ userId: referralCodes.userId, code: referralCodes.code })
    .from(referralCodes)
    .where(eq(referralCodes.code, code))
    .limit(1);
  if (!owner) throw new ReferralActionError("No account uses that referral code.", 404);
  if (owner.userId === refereeUserId) {
    throw new ReferralActionError("You cannot use your own referral code.", 400);
  }

  const [existing] = await db
    .select()
    .from(referrals)
    .where(eq(referrals.refereeUserId, refereeUserId))
    .limit(1);
  if (existing) {
    if (existing.code === owner.code) return { code: existing.code, status: existing.status };
    throw new ReferralActionError("This account already used a referral code.", 409);
  }

  const id = crypto.randomUUID();
  await db.insert(referrals).values({
    id,
    referrerUserId: owner.userId,
    refereeUserId,
    code: owner.code,
    status: "pending",
    createdAt: new Date(),
  });

  // Award immediately only when the friend is already past trial with an
  // active (charged) subscription — never while trialing.
  const sub = await getActiveSubscription(db, refereeUserId);
  if (sub?.status && REFERRAL_REWARD_STATUSES.has(sub.status)) {
    await redeemReferralOnSubscribe(db, refereeUserId);
    const [after] = await db
      .select({ status: referrals.status })
      .from(referrals)
      .where(eq(referrals.refereeUserId, refereeUserId))
      .limit(1);
    return { code: owner.code, status: after?.status ?? "pending" };
  }

  return { code: owner.code, status: "pending" };
}

async function creditOnce(
  db: Db,
  userId: string,
  amountCents: number,
  kind: "referral_reward" | "referral_welcome",
  ref: string,
): Promise<boolean> {
  const claimed = await db
    .insert(walletTransactions)
    .values({
      id: crypto.randomUUID(),
      userId,
      kind,
      amountCents,
      ref,
      createdAt: new Date(),
    })
    .onConflictDoNothing()
    .returning({ id: walletTransactions.id });
  if (claimed.length === 0) return false;
  try {
    await credit(db, userId, amountCents);
  } catch (error) {
    await db.delete(walletTransactions).where(eq(walletTransactions.id, claimed[0].id));
    throw error;
  }
  return true;
}

/**
 * When a referred friend's subscription is past trial and charged (`active`),
 * credit both wallets once: $10 to the referrer (`referral_reward`) and $10
 * welcome to the friend (`referral_welcome`). No-ops while trialing, when the
 * referrer already hit the 5-reward cap, or when the global monthly
 * distribution cap would be exceeded. Safe to call on every subscription
 * webhook; pending rows stay pending until a later call succeeds.
 */
export async function redeemReferralOnSubscribe(db: Db, refereeUserId: string): Promise<boolean> {
  await ensureReferralTables(db);

  const [row] = await db
    .select()
    .from(referrals)
    .where(and(eq(referrals.refereeUserId, refereeUserId), eq(referrals.status, "pending")))
    .limit(1);
  if (!row) return false;

  const sub = await getActiveSubscription(db, refereeUserId);
  if (!sub?.status || !REFERRAL_REWARD_STATUSES.has(sub.status)) {
    return false;
  }

  const rewardedCount = await countRewardedForReferrer(db, row.referrerUserId);
  if (rewardedCount >= REFERRAL_MAX_REWARDS_PER_REFERRER) {
    return false;
  }

  const distributedThisMonth = await referralCreditsDistributedSince(db, startOfUtcMonth());
  if (distributedThisMonth + REFERRAL_DISTRIBUTION_PER_SUCCESS_CENTS > REFERRAL_MONTHLY_DISTRIBUTION_CAP_CENTS) {
    return false;
  }

  // Mark rewarded first so a concurrent webhook doesn't double-award; credit
  // refs are still unique if the mark races.
  const marked = await db
    .update(referrals)
    .set({ status: "rewarded", rewardedAt: new Date() })
    .where(and(eq(referrals.id, row.id), eq(referrals.status, "pending")))
    .returning({ id: referrals.id });
  if (marked.length === 0) return false;

  await creditOnce(db, row.referrerUserId, REFERRAL_REWARD_CENTS, "referral_reward", `referral-reward:${row.id}`);
  await creditOnce(db, row.refereeUserId, REFERRAL_WELCOME_CENTS, "referral_welcome", `referral-welcome:${row.id}`);
  return true;
}

export interface ReferralSummary {
  code: string;
  linkPath: string;
  rewardCents: number;
  welcomeCents: number;
  /** Total `$` the caller has earned as a referrer (wallet ledger). */
  earnedCents: number;
  pendingCount: number;
  rewardedCount: number;
  /** Max successful rewards this account can still earn as a referrer. */
  maxRewardsPerReferrer: number;
  /** Whether this account itself was referred (and that referral's status). */
  claimedAsReferee: { code: string; status: string } | null;
}

/** Dashboard numbers for the referral modal. */
export async function getReferralSummary(db: Db, userId: string): Promise<ReferralSummary> {
  await ensureReferralTables(db);
  const code = await getOrCreateReferralCode(db, userId);

  const [earnedRow] = await db
    .select({ total: sum(walletTransactions.amountCents) })
    .from(walletTransactions)
    .where(and(eq(walletTransactions.userId, userId), eq(walletTransactions.kind, "referral_reward")));

  const [pendingRow] = await db
    .select({ n: count() })
    .from(referrals)
    .where(and(eq(referrals.referrerUserId, userId), eq(referrals.status, "pending")));

  const [rewardedRow] = await db
    .select({ n: count() })
    .from(referrals)
    .where(and(eq(referrals.referrerUserId, userId), eq(referrals.status, "rewarded")));

  const [asReferee] = await db
    .select({ code: referrals.code, status: referrals.status })
    .from(referrals)
    .where(eq(referrals.refereeUserId, userId))
    .limit(1);

  return {
    code,
    linkPath: `/?ref=${encodeURIComponent(code)}`,
    rewardCents: REFERRAL_REWARD_CENTS,
    welcomeCents: REFERRAL_WELCOME_CENTS,
    earnedCents: Number(earnedRow?.total ?? 0),
    pendingCount: Number(pendingRow?.n ?? 0),
    rewardedCount: Number(rewardedRow?.n ?? 0),
    maxRewardsPerReferrer: REFERRAL_MAX_REWARDS_PER_REFERRER,
    claimedAsReferee: asReferee ?? null,
  };
}
