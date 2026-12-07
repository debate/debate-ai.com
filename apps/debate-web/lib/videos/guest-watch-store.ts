/**
 * @fileoverview D1 store for guest (signed-out) video watches used by admin
 * analytics. Clients POST `/api/videos/watch-beacon` once per distinct video
 * opened while signed out; admins read totals and a top-guests-by-IP ranking
 * from `/api/admin/videos/guest-watches`.
 *
 * Addresses are kept only as a salted SHA-256 hash (same privacy pattern as
 * feedback / docs-edit suggestions). Coarse city/region/country from
 * Cloudflare's request metadata (`readVisitorLocation`) is stored alongside
 * so the admin card can show a place name without ever keeping a raw IP.
 * One row per `(ip_hash, video_id)` so re-opening the same video does not
 * inflate counts — matching the guest limit gate's distinct-video semantics.
 *
 * @module lib/videos/guest-watch-store
 */
import { sql } from "drizzle-orm";
import { describeError } from "@/lib/database/errors";
import { BENIGN_ALTER_ERROR } from "@/lib/database/migration-sql";
import type { getDBFromContext } from "@/lib/database/context";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

/** How many guest IPs the admin leaderboard returns. */
export const MAX_TOP_GUEST_IPS = 25;

/** Coarse place captured at watch time from Cloudflare edge metadata. */
export interface GuestWatchLocation {
  city: string | null;
  region: string | null;
  country: string | null;
}

const EMPTY_LOCATION: GuestWatchLocation = {
  city: null,
  region: null,
  country: null,
};

const DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "guest_video_watches" (
  "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  "ip_hash" text NOT NULL,
  "video_id" text NOT NULL,
  "city" text,
  "region" text,
  "country" text,
  "watched_at" integer DEFAULT (unixepoch()) NOT NULL,
  UNIQUE("ip_hash", "video_id")
)`,
  `CREATE INDEX IF NOT EXISTS "idx_guest_video_watches_ip" ON "guest_video_watches" ("ip_hash", "watched_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_guest_video_watches_watched" ON "guest_video_watches" ("watched_at")`,
];

/** Columns added after the first ship; ignored when already present. */
const COLUMN_MIGRATIONS: readonly string[] = [
  `ALTER TABLE "guest_video_watches" ADD COLUMN "city" text`,
  `ALTER TABLE "guest_video_watches" ADD COLUMN "region" text`,
  `ALTER TABLE "guest_video_watches" ADD COLUMN "country" text`,
];

let ensured: Promise<void> | null = null;

/** Creates the table once per isolate; a failure is forgotten and retried. */
export function ensureGuestWatchTable(db: Database): Promise<void> {
  ensured ??= (async () => {
    for (const statement of DDL) await db.run(sql.raw(statement));
    for (const statement of COLUMN_MIGRATIONS) {
      try {
        await db.run(sql.raw(statement));
      } catch (error) {
        if (!BENIGN_ALTER_ERROR.test(describeError(error))) throw error;
      }
    }
  })();
  ensured.catch(() => {
    ensured = null;
  });
  return ensured;
}

/** Salted SHA-256 of a client address, so raw IPs are never stored. */
export async function hashGuestWatchAddress(ip: string | null): Promise<string | null> {
  if (!ip) return null;
  const bytes = new TextEncoder().encode(`debate-ai-video-watch:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Records one distinct guest watch. Re-inserts of the same `(ip, video)` are
 * ignored so the admin count stays one-per-video like signed-in
 * `debateVideoWatchHistory` rows. Location is written on first insert only.
 */
export async function recordGuestVideoWatch(
  db: Database,
  ipHash: string,
  videoId: string,
  location: GuestWatchLocation = EMPTY_LOCATION,
  now: number = Math.floor(Date.now() / 1000),
): Promise<{ inserted: boolean }> {
  const result = await db.run(
    sql`INSERT OR IGNORE INTO guest_video_watches (ip_hash, video_id, city, region, country, watched_at)
        VALUES (${ipHash}, ${videoId}, ${location.city}, ${location.region}, ${location.country}, ${now})`,
  );
  return { inserted: (result.rowsAffected ?? 0) > 0 };
}

export interface GuestWatchTotals {
  /** Distinct guest video opens (rows in the table). */
  totalWatches: number;
  /** Distinct salted guest IPs that have watched at least one video. */
  uniqueGuests: number;
  /** Distinct videos opened by any guest. */
  uniqueVideos: number;
}

export interface TopGuestByIp {
  /** Salted address hash — never a raw IP. */
  ipHash: string;
  /** Distinct videos this guest IP has opened. */
  watches: number;
  /** Unix seconds of the most recent watch. */
  lastWatchedAt: number;
  /** City from Cloudflare edge metadata when known. */
  city: string | null;
  /** Region / state from Cloudflare edge metadata when known. */
  region: string | null;
  /** ISO country code from Cloudflare edge metadata when known. */
  country: string | null;
}

/** Site-wide guest watch counters for the admin card. */
export async function loadGuestWatchTotals(db: Database): Promise<GuestWatchTotals> {
  const [row] = (await db.all(
    sql`SELECT
          COUNT(*) AS totalWatches,
          COUNT(DISTINCT ip_hash) AS uniqueGuests,
          COUNT(DISTINCT video_id) AS uniqueVideos
        FROM guest_video_watches`,
  )) as { totalWatches: number; uniqueGuests: number; uniqueVideos: number }[];
  return {
    totalWatches: Number(row?.totalWatches ?? 0),
    uniqueGuests: Number(row?.uniqueGuests ?? 0),
    uniqueVideos: Number(row?.uniqueVideos ?? 0),
  };
}

/** Guests ranked by distinct videos watched, most active first. */
export async function loadTopGuestsByIp(
  db: Database,
  limit: number = MAX_TOP_GUEST_IPS,
): Promise<TopGuestByIp[]> {
  const capped = Math.min(Math.max(Math.floor(limit) || MAX_TOP_GUEST_IPS, 1), 100);
  // MAX ignores NULLs in SQLite, so a later watch that captured a city wins
  // over an earlier row that landed before location columns existed.
  const rows = (await db.all(
    sql`SELECT
          ip_hash AS ipHash,
          COUNT(*) AS watches,
          MAX(watched_at) AS lastWatchedAt,
          MAX(city) AS city,
          MAX(region) AS region,
          MAX(country) AS country
        FROM guest_video_watches
        GROUP BY ip_hash
        ORDER BY watches DESC, lastWatchedAt DESC
        LIMIT ${capped}`,
  )) as {
    ipHash: string;
    watches: number;
    lastWatchedAt: number;
    city: string | null;
    region: string | null;
    country: string | null;
  }[];
  return rows.map((row) => ({
    ipHash: row.ipHash,
    watches: Number(row.watches),
    lastWatchedAt: Number(row.lastWatchedAt),
    city: row.city || null,
    region: row.region || null,
    country: row.country || null,
  }));
}

/** Test-only: forget that the table was already created. */
export function resetEnsuredGuestWatchTable(): void {
  ensured = null;
}
