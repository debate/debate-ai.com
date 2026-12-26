/**
 * @fileoverview Cache recent Tabroom tournaments (current season) in SQL so the
 * public `/api/tabroom/rest/tourns` list and tournament pages serve them from
 * SQL instead of hitting api.tabroom.com live.
 *
 * The admin `TabroomRecentCachePanel` and `POST /api/admin/tabroom-recent-cache`
 * call {@link cacheRecentTournaments}. It lists each season's tournaments from
 * Tabroom and upserts them into the hosted `tourn` table (`tabroom` routes' SQL
 * source) plus the `tabroom_recent_tournaments` cache table. Tables are created
 * on first use (same pattern as `tabroom-historical-scrape.ts`). The last run
 * is tracked in `tabroom_recent_cache`.
 *
 * @module lib/tournaments/tabroom-recent-tournaments
 */

import { sql } from "drizzle-orm";
import {
  seasonDateRange,
  TABROOM_RESULTS_API,
  type TabroomTournament,
} from "@debate-ai/videos-admin/src/lib/tabroom-results";
import { siteTabroomCredentials, tabroomFetch } from "@/lib/judge-paradigms/tabroom";
import { getDBFromContext } from "@/lib/database/context";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

/** Tournaments listed per Tabroom page when discovering a season. */
const LIST_PAGE_SIZE = 500;

/** Max Tabroom HTTP requests in one admin batch (Worker subrequest budget). */
const DEFAULT_MAX_REQUESTS = 40;

/** Season label for a wall-clock date: August onward starts the next season. */
export function currentSeasonLabel(now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  return month >= 8 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

const CREATE_CACHE_SQL = `CREATE TABLE IF NOT EXISTS "tabroom_recent_cache" (
  "id" text PRIMARY KEY NOT NULL,
  "season" text,
  "tournament_count" integer DEFAULT 0 NOT NULL,
  "cached_at" integer,
  "status" text DEFAULT 'pending' NOT NULL,
  "last_error" text
)`;

const CREATE_TOURNS_SQL = `CREATE TABLE IF NOT EXISTS "tabroom_recent_tournaments" (
  "tourn_id" integer PRIMARY KEY NOT NULL,
  "season" text NOT NULL,
  "name" text DEFAULT '' NOT NULL,
  "start" text,
  "end" text,
  "city" text,
  "state" text,
  "webname" text,
  "cached_at" integer NOT NULL
)`;

let tablesReady: Promise<void> | null = null;

function ensureTables(db: Database): Promise<void> {
  tablesReady ??= (async () => {
    await db.run(sql.raw(CREATE_CACHE_SQL));
    await db.run(sql.raw(CREATE_TOURNS_SQL));
  })().catch((error) => {
    tablesReady = null;
    throw error;
  });
  return tablesReady;
}

/** Forgets that the tables exist, for tests that open a fresh database. */
export function resetRecentTablesForTests(): void {
  tablesReady = null;
}

interface CacheRow {
  id: string;
  season: string | null;
  tournament_count: number;
  cached_at: number | null;
  status: string;
  last_error: string | null;
}

interface TournRow {
  tourn_id: number;
  season: string;
  name: string;
  start: string | null;
  end: string | null;
  city: string | null;
  state: string | null;
  webname: string | null;
  cached_at: number;
}

async function getJson<T>(fetcher: typeof fetch, path: string): Promise<{ ok: true; data: T } | { ok: false; status: number; detail: string }> {
  const res = await fetcher(`${TABROOM_RESULTS_API}${path}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 401 || res.status === 403) {
    return { ok: false, status: res.status, detail: `Tabroom refused the site's session (${res.status}) for ${path}.` };
  }
  if (!res.ok) return { ok: false, status: res.status, detail: `Tabroom answered ${res.status} for ${path}.` };
  try {
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: res.status, detail: `Tabroom returned non-JSON for ${path}.` };
  }
}

async function readCache(db: Database): Promise<CacheRow> {
  const rows = (await db.all(sql`SELECT * FROM tabroom_recent_cache WHERE id = 'recent'`)) as CacheRow[];
  if (rows[0]) return rows[0];
  await db.run(
    sql`INSERT INTO tabroom_recent_cache (id, season, tournament_count, cached_at, status, last_error)
        VALUES ('recent', NULL, 0, NULL, 'pending', NULL)`,
  );
  return {
    id: "recent",
    season: null,
    tournament_count: 0,
    cached_at: null,
    status: "pending",
    last_error: null,
  };
}

async function saveCache(
  db: Database,
  patch: Partial<{
    season: string | null;
    tournamentCount: number;
    cachedAt: number | null;
    status: string;
    lastError: string | null;
  }>,
): Promise<void> {
  const current = await readCache(db);
  await db.run(sql`
    UPDATE tabroom_recent_cache SET
      season = ${patch.season !== undefined ? patch.season : current.season},
      tournament_count = ${patch.tournamentCount ?? current.tournament_count},
      cached_at = ${patch.cachedAt !== undefined ? patch.cachedAt : current.cached_at},
      status = ${patch.status !== undefined ? patch.status : current.status},
      last_error = ${patch.lastError !== undefined ? patch.lastError : current.last_error}
    WHERE id = 'recent'
  `);
}

/** List one season's tournaments from Tabroom, paginated. */
async function listSeasonTournaments(
  fetcher: typeof fetch,
  season: string,
  maxRequests: number,
): Promise<{ tournaments: TabroomTournament[]; requests: number; error: string | null }> {
  const range = seasonDateRange(season);
  if (!range) return { tournaments: [], requests: 0, error: `Invalid season ${season}.` };
  const all: TabroomTournament[] = [];
  let requests = 0;
  for (let page = 0; page < 20; page++) {
    if (requests >= maxRequests) break;
    const query = new URLSearchParams({
      startAfter: range.startAfter,
      startBefore: range.startBefore,
      publishedResults: "true",
      limit: String(LIST_PAGE_SIZE),
      offset: String(page * LIST_PAGE_SIZE),
      fields: "id,name,start,end,city,state,webname",
    });
    const got = await getJson<TabroomTournament[]>(fetcher, `/rest/tourns?${query}`);
    requests += 1;
    if (!got.ok) return { tournaments: all, requests, error: got.detail };
    if (!Array.isArray(got.data)) break;
    all.push(...got.data);
    if (got.data.length < LIST_PAGE_SIZE) break;
  }
  return { tournaments: all, requests, error: null };
}

/** Upserts one cached tournament into the hosted `tourn` table when present. */
async function upsertHostedTourn(db: Database, tourn: TabroomTournament): Promise<void> {
  try {
    await db.run(sql`
      INSERT INTO tourn (id, name, city, state, webname, hidden, start, "end", timestamp)
      VALUES (
        ${tourn.id},
        ${tourn.name ?? ""},
        ${tourn.city ?? null},
        ${tourn.state ?? null},
        ${tourn.webname ?? null},
        0,
        ${tourn.start ?? null},
        ${tourn.end ?? null},
        datetime('now')
      )
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        city = excluded.city,
        state = excluded.state,
        webname = excluded.webname,
        start = excluded.start,
        "end" = excluded."end",
        timestamp = excluded.timestamp
    `);
  } catch {
    // Demo / test DBs may lack the Tabroom schema; the cache table still holds the listing.
  }
}

export interface RecentCacheResult {
  action: "cached" | "error" | "paused";
  seasons: Array<{ season: string; tournaments: number; error: string | null }>;
  totalTournaments: number;
  error: string | null;
}

/**
 * Cache recent Tabroom tournaments into SQL, season by season.
 *
 * @param db - the database
 * @param opts.seasons - seasons to cache, newest first (default: current season)
 * @param opts.fetchImpl - test seam
 * @param opts.now - unix seconds for timestamps
 */
export async function cacheRecentTournaments(
  db: Database,
  {
    seasons = [currentSeasonLabel()],
    fetchImpl,
    now = Math.floor(Date.now() / 1000),
    maxRequests = DEFAULT_MAX_REQUESTS,
  }: {
    seasons?: string[];
    fetchImpl?: typeof fetch;
    now?: number;
    maxRequests?: number;
  } = {},
): Promise<RecentCacheResult> {
  await ensureTables(db);

  const credentials = await siteTabroomCredentials();
  if (!credentials && !fetchImpl) {
    const error =
      "No Tabroom login is saved (Admin → Service logins) and TABROOM_API_KEY is not set; Tabroom refuses lists without a signed-in account.";
    await saveCache(db, { lastError: error, status: "error", cachedAt: now });
    return {
      action: "error",
      seasons: seasons.map((season) => ({ season, tournaments: 0, error })),
      totalTournaments: 0,
      error,
    };
  }

  const fetcher = fetchImpl ?? tabroomFetch(credentials!);
  const cache = await readCache(db);
  if (cache.status === "paused") {
    return { action: "paused", seasons: [], totalTournaments: 0, error: null };
  }

  let totalTournaments = 0;
  const seasonResults: Array<{ season: string; tournaments: number; error: string | null }> = [];
  let firstError: string | null = null;

  for (const season of seasons) {
    const listed = await listSeasonTournaments(fetcher, season, maxRequests);
    if (listed.error && listed.tournaments.length === 0) {
      seasonResults.push({ season, tournaments: 0, error: listed.error });
      firstError ??= listed.error;
      continue;
    }
    let saved = 0;
    for (const tourn of listed.tournaments) {
      await upsertHostedTourn(db, tourn);
      await db.run(sql`
        INSERT INTO tabroom_recent_tournaments (tourn_id, season, name, start, "end", city, state, webname, cached_at)
        VALUES (
          ${tourn.id},
          ${season},
          ${tourn.name ?? ""},
          ${tourn.start ?? null},
          ${tourn.end ?? null},
          ${tourn.city ?? null},
          ${tourn.state ?? null},
          ${tourn.webname ?? null},
          ${now}
        )
        ON CONFLICT(tourn_id) DO UPDATE SET
          season = excluded.season,
          name = excluded.name,
          start = excluded.start,
          "end" = excluded."end",
          city = excluded.city,
          state = excluded.state,
          webname = excluded.webname,
          cached_at = excluded.cached_at
      `);
      saved += 1;
    }
    seasonResults.push({ season, tournaments: saved, error: listed.error ?? null });
    totalTournaments += saved;
    if (listed.error) firstError ??= listed.error;
  }

  await saveCache(db, {
    season: seasons[seasons.length - 1] ?? null,
    tournamentCount: totalTournaments,
    cachedAt: now,
    status: totalTournaments > 0 ? "completed" : "pending",
    lastError: firstError,
  });

  return {
    action: firstError && totalTournaments === 0 ? "error" : "cached",
    seasons: seasonResults,
    totalTournaments,
    error: firstError,
  };
}

export interface RecentCacheStatus {
  credentialsConfigured: boolean;
  paused: boolean;
  season: string | null;
  seasonsDone: number;
  tournamentsCached: number;
  lastRunAt: number | null;
  lastError: string | null;
  done: boolean;
}

/** Status the admin panel shows. */
export async function getRecentCacheStatus(db: Database): Promise<RecentCacheStatus> {
  await ensureTables(db);
  const cache = await readCache(db);
  const seasons = (await db.all(sql`SELECT DISTINCT season AS season FROM tabroom_recent_tournaments`)) as Array<{ season: string }>;
  const credentials = await siteTabroomCredentials();
  return {
    credentialsConfigured: Boolean(credentials),
    paused: cache.status === "paused",
    season: cache.season,
    seasonsDone: seasons.length,
    tournamentsCached: Number(cache.tournament_count),
    lastRunAt: cache.cached_at,
    lastError: cache.last_error,
    done: cache.status === "completed" && Number(cache.tournament_count) > 0,
  };
}

/** Every cached tournament row, newest first. */
export async function listRecentTournaments(db: Database): Promise<TournRow[]> {
  await ensureTables(db);
  return (await db.all(sql`
    SELECT * FROM tabroom_recent_tournaments ORDER BY cached_at DESC, tourn_id DESC
  `)) as TournRow[];
}
