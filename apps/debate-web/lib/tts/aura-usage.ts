/**
 * @fileoverview The per-account daily cap on Deepgram Aura read-aloud through
 * Cloudflare Workers AI (`/api/tts`). Kokoro is the default voice; an account
 * may make `AURA_DAILY_LIMIT` Aura calls per UTC day, and past that its Aura
 * requests are spoken by Kokoro instead.
 *
 * One row per account and day in `tts_aura_usage` (migration
 * `migrations/0004_tts_aura_usage.sql`; the table is also created here on first
 * use, like `lib/docs-answers/store.ts`, so a Worker deployed before the
 * migration ran still works). A call is claimed with a single conditional
 * upsert, so two requests racing at 19 calls cannot both get the 20th.
 *
 * @module lib/tts/aura-usage
 */

import { sql } from "drizzle-orm";
import { AURA_DAILY_LIMIT } from "@debate-ai/webview/lib/tts/voice";
import type { getDBFromContext } from "@/lib/database/context";
import { createMissingSchemaObjects, ensureSchemaOnce } from "@/lib/database/schema-guard";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

export { AURA_DAILY_LIMIT };

const CREATE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS "tts_aura_usage" (
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "day" text NOT NULL,
  "calls" integer DEFAULT 0 NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL,
  PRIMARY KEY ("user_id", "day")
)`;

/** What an account has left of today's Aura calls. */
export interface AuraQuota {
  /** Whether this call may use Aura (always false from a read-only {@link auraQuota}). */
  allowed: boolean;
  limit: number;
  used: number;
  remaining: number;
  /** The UTC day the count is for, `YYYY-MM-DD`. */
  day: string;
}

/** The UTC day of `now` as `YYYY-MM-DD`; the quota resets when it changes. */
export function utcDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function ensureTable(db: Database): Promise<void> {
  return ensureSchemaOnce("tts-aura-usage-table", async () => {
    await createMissingSchemaObjects(db, [CREATE_TABLE_SQL]);
  });
}

function quota(allowed: boolean, used: number, day: string, limit: number): AuraQuota {
  const spent = Math.min(Math.max(0, used), limit);
  return { allowed, limit, used: spent, remaining: limit - spent, day };
}

/** How many Aura calls `userId` has made today, without claiming one. */
export async function auraQuota(
  db: Database,
  userId: string,
  { now = new Date(), limit = AURA_DAILY_LIMIT }: { now?: Date; limit?: number } = {},
): Promise<AuraQuota> {
  await ensureTable(db);
  const day = utcDay(now);
  const [row] = (await db.all(
    sql`SELECT calls FROM tts_aura_usage WHERE user_id = ${userId} AND day = ${day} LIMIT 1`,
  )) as Array<{ calls: number }>;
  return quota(false, Number(row?.calls ?? 0), day, limit);
}

/**
 * Claims one of today's Aura calls for `userId`. `allowed` is true when the
 * account had one left (it is now counted); false when it already made
 * `limit` calls today, in which case nothing changes.
 */
export async function consumeAuraCall(
  db: Database,
  userId: string,
  { now = new Date(), limit = AURA_DAILY_LIMIT }: { now?: Date; limit?: number } = {},
): Promise<AuraQuota> {
  await ensureTable(db);
  const day = utcDay(now);
  const claimed = (await db.all(
    sql`INSERT INTO tts_aura_usage (user_id, day, calls, updated_at)
        VALUES (${userId}, ${day}, 1, ${Math.floor(now.getTime() / 1000)})
        ON CONFLICT (user_id, day) DO UPDATE SET calls = calls + 1, updated_at = excluded.updated_at
        WHERE calls < ${limit}
        RETURNING calls`,
  )) as Array<{ calls: number }>;
  if (claimed.length > 0) return quota(true, Number(claimed[0]!.calls), day, limit);
  return { ...(await auraQuota(db, userId, { now, limit })), allowed: false };
}

/** Gives back a call claimed by {@link consumeAuraCall} when Aura then failed, so a failure does not cost the account one. */
export async function releaseAuraCall(db: Database, userId: string, now: Date = new Date()): Promise<void> {
  await ensureTable(db);
  await db.run(
    sql`UPDATE tts_aura_usage SET calls = MAX(calls - 1, 0) WHERE user_id = ${userId} AND day = ${utcDay(now)}`,
  );
}
