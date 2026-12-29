import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { BUSY_RETRY_AFTER_SECONDS } from "@/lib/api/route-errors";
import { describeError } from "@/lib/database/errors";
import { usageCounters } from "@/lib/database/schema";
import { DAILY_LIMIT_KEY, PLAN_LIMIT_HEADER, limitsFor, tierForPlan, type DailyMetric, type TierId, type TierLimits } from "@debate-ai/webview/lib/stripe/limits";
import { getActiveSubscription } from "./store";

/**
 * Enforcement side of the plan tiers in `limits.ts`: which tier a caller is
 * on, and the per-day counters in `usage_counters`.
 *
 * Every helper here fails open when the tables don't exist yet (a deploy
 * whose migrations haven't run), so a schema lag degrades to "unmetered"
 * rather than locking everyone out of search and AI. Any other failed plan
 * read means "unknown", never "free": see {@link getMeteredPlan}.
 */

/** Whether a query failed for lack of its table. Drizzle keeps the driver's message on `cause`, so the whole chain is read. */
export const isMissingTable = (error: unknown) => /no such table/i.test(describeError(error));

/** Today's UTC date as `YYYY-MM-DD`, the key daily counters are bucketed by. */
export function utcDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** The usage subject for a caller: their user id, or `ip:<address>` when signed out. */
export function usageSubject(userId: string | null | undefined, request: Request): string {
  if (userId) return userId;
  const ip =
    request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  return `ip:${ip}`;
}

/**
 * The tier the user's active subscription grants; `free` when signed out,
 * unsubscribed, or the billing table hasn't been migrated yet.
 *
 * @throws When the subscription can't be read, so a caller never takes a
 *   subscriber's plan features away because the database was busy.
 */
export async function getUserTier(db: any, userId: string | null | undefined): Promise<TierId> {
  if (!userId) return "free";
  try {
    const row = await getActiveSubscription(db, userId);
    return tierForPlan(row?.plan);
  } catch (error) {
    if (!isMissingTable(error)) throw error;
    return "free";
  }
}

export interface MeteredPlan {
  tier: TierId;
  /** False when the subscription couldn't be read and `tier` is only the free-tier floor. */
  known: boolean;
}

/**
 * {@link getUserTier} for a metered route, which can still serve a caller whose
 * plan it couldn't read: every plan allows at least what the free tier does. A
 * use past that floor has to be refused with {@link refusedUseResponse}, which
 * asks an unknown plan to try again instead of telling it to upgrade.
 */
export async function getMeteredPlan(db: any, userId: string | null | undefined): Promise<MeteredPlan> {
  try {
    return { tier: await getUserTier(db, userId), known: true };
  } catch (error) {
    console.warn("Failed to resolve plan tier", describeError(error));
    return { tier: "free", known: false };
  }
}

export interface UsageCheck {
  allowed: boolean;
  /** Uses counted today, including this one when allowed. */
  used: number;
  /** Today's limit, or `null` for unlimited. */
  limit: number | null;
}

/**
 * Counts one use of `metric` for `subject` today and reports whether it fit
 * under `limits`. An unlimited metric is still counted, so the settings page
 * can report usage. A refused use is not counted.
 */
export async function consumeDailyUsage(
  db: any,
  subject: string,
  metric: DailyMetric,
  limits: TierLimits,
  now: Date = new Date(),
): Promise<UsageCheck> {
  const limit = limits[DAILY_LIMIT_KEY[metric]] as number | null;
  const day = utcDay(now);
  try {
    const [row] = await db
      .insert(usageCounters)
      .values({ subject, metric, day, count: 1 })
      .onConflictDoUpdate({
        target: [usageCounters.subject, usageCounters.metric, usageCounters.day],
        set: { count: sql`${usageCounters.count} + 1` },
      })
      .returning({ count: usageCounters.count });
    const used = Number(row?.count ?? 1);
    if (limit !== null && used > limit) {
      await db
        .update(usageCounters)
        .set({ count: sql`${usageCounters.count} - 1` })
        .where(and(eq(usageCounters.subject, subject), eq(usageCounters.metric, metric), eq(usageCounters.day, day)));
      return { allowed: false, used: used - 1, limit };
    }
    return { allowed: true, used, limit };
  } catch (error) {
    if (!isMissingTable(error)) console.warn(`Failed to meter ${metric}`, error);
    return { allowed: true, used: 0, limit };
  }
}

/**
 * Gives back one use counted by `consumeDailyUsage` when the work it paid for
 * never happened — the model call failed, timed out or answered empty. A
 * failed analysis is not an analysis, and charging for it locked users out of
 * the feature on days the provider was down. Never drops below zero.
 */
export async function refundDailyUsage(
  db: any,
  subject: string,
  metric: DailyMetric,
  now: Date = new Date(),
): Promise<void> {
  try {
    await db
      .update(usageCounters)
      .set({ count: sql`max(${usageCounters.count} - 1, 0)` })
      .where(and(eq(usageCounters.subject, subject), eq(usageCounters.metric, metric), eq(usageCounters.day, utcDay(now))));
  } catch (error) {
    if (!isMissingTable(error)) console.warn(`Failed to refund ${metric}`, error);
  }
}

/**
 * Today's count for each daily metric; zeros when the table doesn't exist yet.
 *
 * @throws When the counts can't be read, so a caller never reports "0 used"
 *   for usage it doesn't know.
 */
export async function getDailyUsage(
  db: any,
  subject: string,
  now: Date = new Date(),
): Promise<Record<DailyMetric, number>> {
  const usage: Record<DailyMetric, number> = { llmRequests: 0, cardAiAnalyses: 0, cardSearches: 0 };
  try {
    const rows = await db
      .select({ metric: usageCounters.metric, count: usageCounters.count })
      .from(usageCounters)
      .where(and(eq(usageCounters.subject, subject), eq(usageCounters.day, utcDay(now))));
    for (const row of rows as { metric: string; count: number }[]) {
      if (row.metric in usage) usage[row.metric as DailyMetric] = row.count;
    }
  } catch (error) {
    if (!isMissingTable(error)) throw error;
  }
  return usage;
}

const METRIC_NAMES: Record<DailyMetric, string> = {
  llmRequests: "AI requests",
  cardAiAnalyses: "card AI analyses",
  cardSearches: "card searches",
};

/**
 * The 429 message for a refused use, pointing at the upgrade and, for the AI
 * metrics, at the user's own key: a request carrying one skips the daily
 * limits (`lib/ai/provider-key.ts`), so it is always a way to keep going.
 */
export function limitMessage(metric: DailyMetric, check: UsageCheck, tier: TierId): string {
  const upgrade = tier === "research-team" ? "" : " Upgrade your plan for a higher limit.";
  const ownKey =
    metric === "cardSearches"
      ? ""
      : " Or add your own OpenRouter key in Settings → General → Your own AI key to skip the daily limit.";
  return `You've used all ${check.limit} of today's ${METRIC_NAMES[metric]} on your plan.${upgrade}${ownKey}`;
}

/**
 * The answer to a use `consumeDailyUsage` refused. A known plan gets the `429`
 * whose header opens the client's plan-limit modal; an unknown one gets a
 * `503 busy` to retry, since the caller may be a subscriber well under their
 * real limit. `extra` is merged into either body.
 */
export function refusedUseResponse(
  metric: DailyMetric,
  check: UsageCheck,
  plan: MeteredPlan,
  extra: Record<string, unknown> = {},
): NextResponse {
  if (!plan.known) {
    return NextResponse.json(
      { ...extra, error: "We couldn't check your plan just now. Try again in a few seconds.", busy: true },
      { status: 503, headers: { "Retry-After": String(BUSY_RETRY_AFTER_SECONDS) } },
    );
  }
  return NextResponse.json(
    { ...extra, error: limitMessage(metric, check, plan.tier), limit: check.limit, tier: plan.tier },
    { status: 429, headers: { [PLAN_LIMIT_HEADER]: metric } },
  );
}
