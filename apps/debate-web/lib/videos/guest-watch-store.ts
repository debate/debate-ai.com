/**
 * @fileoverview D1 store for guest (signed-out) video watches used by admin
 * analytics. Clients POST `/api/videos/watch-beacon` when a distinct video is
 * opened and again with watch-time deltas while playing; admins read totals and
 * a per-day watch series from `/api/admin/videos/guest-watches`.
 *
 * Addresses are kept only as a salted SHA-256 hash (same privacy pattern as
 * feedback / docs-edit suggestions). Coarse city/region/country from
 * Cloudflare's request metadata (`readVisitorLocation`) is stored alongside
 * the row (used when ranking guests by IP; the admin chart is daily counts).
 * One row per `(ip_hash, video_id)` so re-opening the same video does not
 * inflate video counts — matching the guest limit gate's distinct-video
 * semantics — while `watched_seconds` accumulates playback time across visits.
 *
 * @module lib/videos/guest-watch-store
 */
import { sql } from "drizzle-orm";
import { describeError } from "@/lib/database/errors";
import { BENIGN_ALTER_ERROR } from "@/lib/database/migration-sql";
import type { getDBFromContext, getCorpusDBFromContext } from "@/lib/database/context";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

/** How many guest IPs the admin leaderboard returns. */
export const MAX_TOP_GUEST_IPS = 25;

/** Default lookback for the admin daily guest-watches chart. */
export const DEFAULT_GUEST_WATCH_DAYS = 30;

/** Hard cap on `?days=` for the daily series (about a year). */
export const MAX_GUEST_WATCH_DAYS = 366;

/**
 * Max watch-time seconds accepted on one beacon (matches Amplitude's seek
 * filter so a scrub cannot dump a whole round into hours watched).
 */
export const MAX_GUEST_WATCH_DELTA_SECONDS = 45;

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
  "watched_seconds" integer DEFAULT 0 NOT NULL,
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
  `ALTER TABLE "guest_video_watches" ADD COLUMN "watched_seconds" integer DEFAULT 0 NOT NULL`,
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

/**
 * Salted SHA-256 of a client address, so raw IPs are never stored.
 * Callers should pass an already-normalized address from
 * {@link resolveGuestWatchIdentity}; trimming here keeps the salt stable if a
 * test or legacy path hands in whitespace.
 */
export async function hashGuestWatchAddress(ip: string | null): Promise<string | null> {
  if (!ip) return null;
  const trimmed = ip.trim();
  if (!trimmed) return null;
  const bytes = new TextEncoder().encode(`debate-ai-video-watch:${trimmed}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Records one distinct guest watch. Re-inserts of the same `(ip, video)` are
 * ignored so the admin video count stays one-per-video like signed-in
 * `debateVideoWatchHistory` rows. Location is written on first insert only
 * here; progress beacons may refresh it via {@link addGuestWatchSeconds}.
 */
export async function recordGuestVideoWatch(
  db: Database,
  ipHash: string,
  videoId: string,
  location: GuestWatchLocation = EMPTY_LOCATION,
  now: number = Math.floor(Date.now() / 1000),
): Promise<{ inserted: boolean }> {
  const result = await db.run(
    sql`INSERT OR IGNORE INTO guest_video_watches
          (ip_hash, video_id, city, region, country, watched_seconds, watched_at)
        VALUES (${ipHash}, ${videoId}, ${location.city}, ${location.region}, ${location.country}, 0, ${now})`,
  );
  return { inserted: (result.rowsAffected ?? 0) > 0 };
}

/**
 * Adds forward watch time for a guest `(ip, video)` row. Creates the row when
 * missing (so progress before the open beacon still counts). Non-null location
 * fields refresh stale colo labels from earlier beacons.
 */
export async function addGuestWatchSeconds(
  db: Database,
  ipHash: string,
  videoId: string,
  watchedSeconds: number,
  location: GuestWatchLocation = EMPTY_LOCATION,
  now: number = Math.floor(Date.now() / 1000),
): Promise<{ inserted: boolean; addedSeconds: number }> {
  const delta = Math.max(0, Math.min(Math.floor(watchedSeconds), MAX_GUEST_WATCH_DELTA_SECONDS));
  if (delta <= 0) {
    const { inserted } = await recordGuestVideoWatch(db, ipHash, videoId, location, now);
    return { inserted, addedSeconds: 0 };
  }

  // New non-null place wins so a later residential beacon can overwrite an
  // earlier NYC colo label; COALESCE keeps prior values when this beacon has none.
  const result = await db.run(
    sql`INSERT INTO guest_video_watches
          (ip_hash, video_id, city, region, country, watched_seconds, watched_at)
        VALUES (${ipHash}, ${videoId}, ${location.city}, ${location.region}, ${location.country}, ${delta}, ${now})
        ON CONFLICT(ip_hash, video_id) DO UPDATE SET
          watched_seconds = watched_seconds + ${delta},
          watched_at = ${now},
          city = COALESCE(${location.city}, city),
          region = COALESCE(${location.region}, region),
          country = COALESCE(${location.country}, country)`,
  );
  return { inserted: (result.rowsAffected ?? 0) > 0, addedSeconds: delta };
}

export interface GuestWatchTotals {
  /** Distinct guest video opens (rows in the table). */
  totalWatches: number;
  /** Distinct salted guest IPs that have watched at least one video. */
  uniqueGuests: number;
  /** Distinct videos opened by any guest. */
  uniqueVideos: number;
  /** Sum of accumulated playback seconds across all guest rows. */
  totalWatchSeconds: number;
}

export interface TopGuestByIp {
  /** Salted address hash — never a raw IP. */
  ipHash: string;
  /** Distinct videos this guest IP has opened. */
  watches: number;
  /** Accumulated playback seconds across those videos. */
  watchedSeconds: number;
  /** Unix seconds of the most recent watch / progress beacon. */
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
          COUNT(DISTINCT video_id) AS uniqueVideos,
          COALESCE(SUM(watched_seconds), 0) AS totalWatchSeconds
        FROM guest_video_watches`,
  )) as {
    totalWatches: number;
    uniqueGuests: number;
    uniqueVideos: number;
    totalWatchSeconds: number;
  }[];
  return {
    totalWatches: Number(row?.totalWatches ?? 0),
    uniqueGuests: Number(row?.uniqueGuests ?? 0),
    uniqueVideos: Number(row?.uniqueVideos ?? 0),
    totalWatchSeconds: Number(row?.totalWatchSeconds ?? 0),
  };
}

export interface GuestWatchDayPoint {
  /** UTC calendar day as `YYYY-MM-DD`. */
  label: string;
  /** Distinct guest video opens whose latest `watched_at` falls on that day. */
  watches: number;
}

/**
 * Daily distinct guest opens for a lookback window ending today (UTC).
 * Missing days are filled with `0` so the admin chart is a continuous series.
 * Days are keyed off `watched_at` (last open / progress beacon), matching the
 * only timestamp the table stores.
 */
export async function loadGuestWatchesPerDay(
  db: Database,
  days: number = DEFAULT_GUEST_WATCH_DAYS,
  now: number = Math.floor(Date.now() / 1000),
): Promise<GuestWatchDayPoint[]> {
  const capped = Math.min(
    Math.max(Math.floor(days) || DEFAULT_GUEST_WATCH_DAYS, 1),
    MAX_GUEST_WATCH_DAYS,
  );
  const endDay = new Date(now * 1000);
  endDay.setUTCHours(0, 0, 0, 0);
  const startDay = new Date(endDay);
  startDay.setUTCDate(startDay.getUTCDate() - (capped - 1));
  const since = Math.floor(startDay.getTime() / 1000);

  const rows = (await db.all(
    sql`SELECT
          strftime('%Y-%m-%d', watched_at, 'unixepoch') AS day,
          COUNT(*) AS watches
        FROM guest_video_watches
        WHERE watched_at >= ${since}
        GROUP BY day
        ORDER BY day ASC`,
  )) as { day: string; watches: number }[];

  const byDay = new Map(rows.map((row) => [row.day, Number(row.watches)]));
  const points: GuestWatchDayPoint[] = [];
  for (let offset = 0; offset < capped; offset += 1) {
    const day = new Date(startDay);
    day.setUTCDate(startDay.getUTCDate() + offset);
    const label = day.toISOString().slice(0, 10);
    points.push({ label, watches: byDay.get(label) ?? 0 });
  }
  return points;
}

/** Guests ranked by distinct videos watched, most active first. */
export async function loadTopGuestsByIp(
  db: Database,
  limit: number = MAX_TOP_GUEST_IPS,
): Promise<TopGuestByIp[]> {
  const capped = Math.min(Math.max(Math.floor(limit) || MAX_TOP_GUEST_IPS, 1), 100);
  // Latest non-null place per guest (not MAX(city), which preferred "New York
  // City" lexicographically over many real cities after the colo bug).
  const rows = (await db.all(
    sql`SELECT
          g.ip_hash AS ipHash,
          COUNT(*) AS watches,
          COALESCE(SUM(g.watched_seconds), 0) AS watchedSeconds,
          MAX(g.watched_at) AS lastWatchedAt,
          (
            SELECT g2.city FROM guest_video_watches g2
            WHERE g2.ip_hash = g.ip_hash AND g2.city IS NOT NULL AND TRIM(g2.city) != ''
            ORDER BY g2.watched_at DESC LIMIT 1
          ) AS city,
          (
            SELECT g2.region FROM guest_video_watches g2
            WHERE g2.ip_hash = g.ip_hash AND g2.region IS NOT NULL AND TRIM(g2.region) != ''
            ORDER BY g2.watched_at DESC LIMIT 1
          ) AS region,
          (
            SELECT g2.country FROM guest_video_watches g2
            WHERE g2.ip_hash = g.ip_hash AND g2.country IS NOT NULL AND TRIM(g2.country) != ''
            ORDER BY g2.watched_at DESC LIMIT 1
          ) AS country
        FROM guest_video_watches g
        GROUP BY g.ip_hash
        ORDER BY watches DESC, watchedSeconds DESC, lastWatchedAt DESC
        LIMIT ${capped}`,
  )) as {
    ipHash: string;
    watches: number;
    watchedSeconds: number;
    lastWatchedAt: number;
    city: string | null;
    region: string | null;
    country: string | null;
  }[];
  return rows.map((row) => ({
    ipHash: row.ipHash,
    watches: Number(row.watches),
    watchedSeconds: Number(row.watchedSeconds),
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
