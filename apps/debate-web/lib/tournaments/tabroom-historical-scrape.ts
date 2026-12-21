/**
 * @fileoverview Admin historical Tabroom scrape: every past season's tournaments
 * with published results, newest season first, cached in SQL.
 *
 * The admin Imports card (`TabroomHistoricalScrapePanel`) and
 * `POST /api/admin/tabroom-historical-scrape` call {@link runHistoricalScrapeBatch}
 * repeatedly. Each batch either lists one season's tournaments or finishes one
 * pending tournament (invite, rounds, result sets, and per-round results),
 * staying inside a Worker's subrequest budget. Progress is kept in D1 so a
 * stopped run resumes where it left off.
 *
 * Auth is the site's Tabroom session (`tabroomFetch` — Admin → Service logins,
 * else `TABROOM_API_KEY`). Tables are created on first use (same pattern as
 * `lib/rankings/npdl-rankings-store.ts`).
 *
 * @module lib/tournaments/tabroom-historical-scrape
 */

import { sql } from "drizzle-orm";
import {
  seasonDateRange,
  TABROOM_RESULTS_API,
  type TabroomPublishedRound,
  type TabroomTournament,
} from "@debate-ai/videos-admin/src/lib/tabroom-results";
import { siteTabroomCredentials, tabroomFetch } from "@/lib/judge-paradigms/tabroom";
import type { getDBFromContext } from "@/lib/database/context";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

/** First season year end covered (2010-2011). Tabroom results thin out before this. */
export const EARLIEST_SEASON_END_YEAR = 2011;

/** Tournaments listed per Tabroom page when discovering a season. */
const LIST_PAGE_SIZE = 500;

/** Max Tabroom HTTP requests in one admin batch (Worker subrequest budget). */
export const DEFAULT_MAX_REQUESTS = 40;

/** Pause between upstream requests. */
export const DEFAULT_REQUEST_DELAY_MS = 120;

const SYNC_ID = "tabroom";

const CREATE_SYNC_SQL = `CREATE TABLE IF NOT EXISTS "tabroom_historical_sync" (
  "id" text PRIMARY KEY NOT NULL,
  "season" text,
  "paused" integer DEFAULT 0 NOT NULL,
  "last_run_at" integer,
  "last_error" text,
  "tournaments_scraped" integer DEFAULT 0 NOT NULL,
  "tournaments_failed" integer DEFAULT 0 NOT NULL,
  "seasons_done" integer DEFAULT 0 NOT NULL
)`;

const CREATE_SEASONS_SQL = `CREATE TABLE IF NOT EXISTS "tabroom_historical_seasons" (
  "season" text PRIMARY KEY NOT NULL,
  "tournament_count" integer DEFAULT 0 NOT NULL,
  "scraped_count" integer DEFAULT 0 NOT NULL,
  "failed_count" integer DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "listed_at" integer,
  "completed_at" integer
)`;

const CREATE_TOURNS_SQL = `CREATE TABLE IF NOT EXISTS "tabroom_historical_tournaments" (
  "tourn_id" integer PRIMARY KEY NOT NULL,
  "season" text NOT NULL,
  "name" text DEFAULT '' NOT NULL,
  "start" text,
  "end" text,
  "city" text,
  "state" text,
  "webname" text,
  "status" text DEFAULT 'pending' NOT NULL,
  "error" text,
  "scraped_at" integer
)`;

const CREATE_PAYLOADS_SQL = `CREATE TABLE IF NOT EXISTS "tabroom_historical_payloads" (
  "tourn_id" integer NOT NULL,
  "kind" text NOT NULL,
  "path_key" text DEFAULT '' NOT NULL,
  "body" text NOT NULL,
  "fetched_at" integer NOT NULL,
  PRIMARY KEY ("tourn_id", "kind", "path_key")
)`;

const CREATE_TOURNS_SEASON_IDX = `CREATE INDEX IF NOT EXISTS "idx_tabroom_historical_tournaments_season_status"
  ON "tabroom_historical_tournaments" ("season", "status")`;

let tablesReady: Promise<void> | null = null;

function ensureTables(db: Database): Promise<void> {
  tablesReady ??= (async () => {
    await db.run(sql.raw(CREATE_SYNC_SQL));
    await db.run(sql.raw(CREATE_SEASONS_SQL));
    await db.run(sql.raw(CREATE_TOURNS_SQL));
    await db.run(sql.raw(CREATE_PAYLOADS_SQL));
    await db.run(sql.raw(CREATE_TOURNS_SEASON_IDX));
  })().catch((error) => {
    tablesReady = null;
    throw error;
  });
  return tablesReady;
}

/** Forgets that the tables exist, for tests that open a fresh database. */
export function resetHistoricalTablesForTests(): void {
  tablesReady = null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The competition season label for a wall-clock date: August onward starts
 * the next season (`2026-08-01` → `2026-2027`).
 */
export function currentSeasonLabel(now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  return month >= 8 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

/** Season immediately before `season` (`2025-2026` → `2024-2025`), or null at the floor. */
export function previousSeason(season: string): string | null {
  const match = season.match(/^(\d{4})-(\d{4})$/);
  if (!match) return null;
  const endYear = Number(match[2]) - 1;
  if (endYear < EARLIEST_SEASON_END_YEAR) return null;
  return `${endYear - 1}-${endYear}`;
}

/** Every season from `newest` down to the earliest, newest first. */
export function historicalSeasons(newest = currentSeasonLabel()): string[] {
  const out: string[] = [];
  let season: string | null = newest;
  while (season) {
    out.push(season);
    season = previousSeason(season);
  }
  return out;
}

export type HistoricalPayloadKind = "invite" | "rounds" | "results_index" | "result_set" | "round_results";

export interface HistoricalScrapeStatus {
  credentialsConfigured: boolean;
  paused: boolean;
  season: string | null;
  seasonsDone: number;
  seasonsTotal: number;
  tournamentsScraped: number;
  tournamentsFailed: number;
  pendingInSeason: number;
  seasonStatus: string | null;
  seasonTournamentCount: number;
  lastRunAt: number | null;
  lastError: string | null;
  done: boolean;
  earliestSeason: string;
  newestSeason: string;
}

export interface HistoricalScrapeBatch {
  action: "listed" | "scraped" | "season_done" | "finished" | "paused" | "idle";
  season: string | null;
  tournId: number | null;
  tournamentName: string | null;
  listed: number;
  payloadsSaved: number;
  requests: number;
  pendingInSeason: number;
  seasonsDone: number;
  done: boolean;
  error: string | null;
}

interface SyncRow {
  id: string;
  season: string | null;
  paused: number;
  last_run_at: number | null;
  last_error: string | null;
  tournaments_scraped: number;
  tournaments_failed: number;
  seasons_done: number;
}

interface SeasonRow {
  season: string;
  tournament_count: number;
  scraped_count: number;
  failed_count: number;
  status: string;
  listed_at: number | null;
  completed_at: number | null;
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
  status: string;
  error: string | null;
  scraped_at: number | null;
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

async function readSync(db: Database): Promise<SyncRow> {
  const rows = (await db.all(sql`SELECT * FROM tabroom_historical_sync WHERE id = ${SYNC_ID}`)) as SyncRow[];
  if (rows[0]) return rows[0];
  await db.run(
    sql`INSERT INTO tabroom_historical_sync (id, season, paused, tournaments_scraped, tournaments_failed, seasons_done)
        VALUES (${SYNC_ID}, NULL, 0, 0, 0, 0)`,
  );
  return {
    id: SYNC_ID,
    season: null,
    paused: 0,
    last_run_at: null,
    last_error: null,
    tournaments_scraped: 0,
    tournaments_failed: 0,
    seasons_done: 0,
  };
}

async function saveSync(
  db: Database,
  patch: Partial<{
    season: string | null;
    paused: boolean;
    lastRunAt: number | null;
    lastError: string | null;
    tournamentsScraped: number;
    tournamentsFailed: number;
    seasonsDone: number;
  }>,
): Promise<void> {
  const current = await readSync(db);
  await db.run(sql`
    UPDATE tabroom_historical_sync SET
      season = ${patch.season !== undefined ? patch.season : current.season},
      paused = ${patch.paused !== undefined ? (patch.paused ? 1 : 0) : current.paused},
      last_run_at = ${patch.lastRunAt !== undefined ? patch.lastRunAt : current.last_run_at},
      last_error = ${patch.lastError !== undefined ? patch.lastError : current.last_error},
      tournaments_scraped = ${patch.tournamentsScraped ?? current.tournaments_scraped},
      tournaments_failed = ${patch.tournamentsFailed ?? current.tournaments_failed},
      seasons_done = ${patch.seasonsDone ?? current.seasons_done}
    WHERE id = ${SYNC_ID}
  `);
}

async function readSeason(db: Database, season: string): Promise<SeasonRow | null> {
  const rows = (await db.all(sql`SELECT * FROM tabroom_historical_seasons WHERE season = ${season}`)) as SeasonRow[];
  return rows[0] ?? null;
}

async function upsertSeason(
  db: Database,
  season: string,
  patch: Partial<{
    tournamentCount: number;
    scrapedCount: number;
    failedCount: number;
    status: string;
    listedAt: number | null;
    completedAt: number | null;
  }>,
): Promise<void> {
  const current = await readSeason(db, season);
  if (!current) {
    await db.run(sql`
      INSERT INTO tabroom_historical_seasons
        (season, tournament_count, scraped_count, failed_count, status, listed_at, completed_at)
      VALUES (
        ${season},
        ${patch.tournamentCount ?? 0},
        ${patch.scrapedCount ?? 0},
        ${patch.failedCount ?? 0},
        ${patch.status ?? "pending"},
        ${patch.listedAt ?? null},
        ${patch.completedAt ?? null}
      )
    `);
    return;
  }
  await db.run(sql`
    UPDATE tabroom_historical_seasons SET
      tournament_count = ${patch.tournamentCount ?? current.tournament_count},
      scraped_count = ${patch.scrapedCount ?? current.scraped_count},
      failed_count = ${patch.failedCount ?? current.failed_count},
      status = ${patch.status ?? current.status},
      listed_at = ${patch.listedAt !== undefined ? patch.listedAt : current.listed_at},
      completed_at = ${patch.completedAt !== undefined ? patch.completedAt : current.completed_at}
    WHERE season = ${season}
  `);
}

async function pendingCount(db: Database, season: string): Promise<number> {
  const rows = (await db.all(
    sql`SELECT COUNT(*) AS n FROM tabroom_historical_tournaments WHERE season = ${season} AND status = 'pending'`,
  )) as Array<{ n: number }>;
  return Number(rows[0]?.n ?? 0);
}

async function nextPendingTournament(db: Database, season: string): Promise<TournRow | null> {
  const rows = (await db.all(
    sql`SELECT * FROM tabroom_historical_tournaments
        WHERE season = ${season} AND status = 'pending'
        ORDER BY start DESC, tourn_id DESC LIMIT 1`,
  )) as TournRow[];
  return rows[0] ?? null;
}

async function payloadExists(db: Database, tournId: number, kind: HistoricalPayloadKind, pathKey = ""): Promise<boolean> {
  const rows = (await db.all(
    sql`SELECT 1 AS ok FROM tabroom_historical_payloads
        WHERE tourn_id = ${tournId} AND kind = ${kind} AND path_key = ${pathKey} LIMIT 1`,
  )) as Array<{ ok: number }>;
  return Boolean(rows[0]);
}

async function savePayload(
  db: Database,
  tournId: number,
  kind: HistoricalPayloadKind,
  pathKey: string,
  body: unknown,
  now: number,
): Promise<void> {
  const text = JSON.stringify(body);
  await db.run(sql`
    INSERT INTO tabroom_historical_payloads (tourn_id, kind, path_key, body, fetched_at)
    VALUES (${tournId}, ${kind}, ${pathKey}, ${text}, ${now})
    ON CONFLICT(tourn_id, kind, path_key) DO UPDATE SET
      body = excluded.body,
      fetched_at = excluded.fetched_at
  `);
}

/** Upserts the live Tabroom tournament into the hosted `tourn` table when that schema is present. */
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
    // Demo / test DBs may lack the Tabroom schema; the dedicated cache tables still hold the scrape.
  }
}

interface InviteEvent {
  id: number;
  name?: string | null;
  abbr?: string | null;
  type?: string | null;
}

/** Best-effort insert of invite events into the hosted `event` table. */
async function upsertHostedEvents(db: Database, tournId: number, events: InviteEvent[]): Promise<void> {
  for (const event of events) {
    if (!event?.id) continue;
    try {
      await db.run(sql`
        INSERT INTO event (id, tourn, name, abbr, type, timestamp)
        VALUES (
          ${event.id},
          ${tournId},
          ${event.name ?? null},
          ${event.abbr ?? null},
          ${event.type ?? null},
          datetime('now')
        )
        ON CONFLICT(id) DO UPDATE SET
          tourn = excluded.tourn,
          name = excluded.name,
          abbr = excluded.abbr,
          type = excluded.type,
          timestamp = excluded.timestamp
      `);
    } catch {
      break;
    }
  }
}

interface ResultsIndexRow {
  id: number;
  name?: string | null;
  bracket?: number | boolean | null;
  published?: number | boolean | null;
  eventId?: number | null;
}

/** Best-effort insert of published result sets into the hosted `result_set` table. */
async function upsertHostedResultSets(db: Database, tournId: number, rows: ResultsIndexRow[]): Promise<void> {
  for (const row of rows) {
    if (!row?.id) continue;
    try {
      await db.run(sql`
        INSERT INTO result_set (id, label, bracket, published, tourn, event, timestamp)
        VALUES (
          ${row.id},
          ${row.name ?? null},
          ${row.bracket ? 1 : 0},
          ${row.published === false || row.published === 0 ? 0 : 1},
          ${tournId},
          ${row.eventId ?? null},
          datetime('now')
        )
        ON CONFLICT(id) DO UPDATE SET
          label = excluded.label,
          bracket = excluded.bracket,
          published = excluded.published,
          tourn = excluded.tourn,
          event = excluded.event,
          timestamp = excluded.timestamp
      `);
    } catch {
      break;
    }
  }
}

async function listSeasonTournaments(
  fetcher: typeof fetch,
  season: string,
  delayMs: number,
  maxRequests: number,
): Promise<{ tournaments: TabroomTournament[]; requests: number; error: string | null }> {
  const range = seasonDateRange(season);
  if (!range) return { tournaments: [], requests: 0, error: `Invalid season ${season}.` };
  const all: TabroomTournament[] = [];
  let requests = 0;
  for (let page = 0; page < 20; page++) {
    if (requests >= maxRequests) break;
    if (requests > 0 && delayMs > 0) await sleep(delayMs);
    const query = new URLSearchParams({
      startAfter: range.startAfter,
      startBefore: range.startBefore,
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

async function saveSeasonListing(db: Database, season: string, tournaments: TabroomTournament[], now: number): Promise<void> {
  for (const tourn of tournaments) {
    await db.run(sql`
      INSERT INTO tabroom_historical_tournaments
        (tourn_id, season, name, start, "end", city, state, webname, status, error, scraped_at)
      VALUES (
        ${tourn.id},
        ${season},
        ${tourn.name ?? ""},
        ${tourn.start ?? null},
        ${tourn.end ?? null},
        ${tourn.city ?? null},
        ${tourn.state ?? null},
        ${tourn.webname ?? null},
        'pending',
        NULL,
        NULL
      )
      ON CONFLICT(tourn_id) DO UPDATE SET
        season = excluded.season,
        name = excluded.name,
        start = excluded.start,
        "end" = excluded."end",
        city = excluded.city,
        state = excluded.state,
        webname = excluded.webname
    `);
    await upsertHostedTourn(db, tourn);
  }
  await upsertSeason(db, season, {
    tournamentCount: tournaments.length,
    status: tournaments.length === 0 ? "empty" : "scraping",
    listedAt: now,
    completedAt: tournaments.length === 0 ? now : null,
  });
}

interface ScrapeTournamentResult {
  done: boolean;
  payloadsSaved: number;
  requests: number;
  error: string | null;
}

/**
 * Fetches and caches every missing payload for one tournament, stopping when
 * the request budget is spent so the next batch can continue.
 */
async function scrapeOneTournament(
  db: Database,
  fetcher: typeof fetch,
  tourn: TournRow,
  opts: { maxRequests: number; delayMs: number; now: number },
): Promise<ScrapeTournamentResult> {
  let requests = 0;
  let payloadsSaved = 0;
  const budget = () => requests < opts.maxRequests;
  const pause = async () => {
    if (requests > 0 && opts.delayMs > 0) await sleep(opts.delayMs);
  };

  let invite: { Events?: InviteEvent[] } | null = null;
  if (!(await payloadExists(db, tourn.tourn_id, "invite"))) {
    if (!budget()) return { done: false, payloadsSaved, requests, error: null };
    await pause();
    const got = await getJson<Record<string, unknown>>(fetcher, `/rest/tourns/${tourn.tourn_id}/invite`);
    requests += 1;
    if (!got.ok) return { done: false, payloadsSaved, requests, error: got.detail };
    await savePayload(db, tourn.tourn_id, "invite", "", got.data, opts.now);
    payloadsSaved += 1;
    invite = got.data as { Events?: InviteEvent[] };
    if (Array.isArray(invite.Events)) await upsertHostedEvents(db, tourn.tourn_id, invite.Events);
  }

  let rounds: TabroomPublishedRound[] = [];
  if (!(await payloadExists(db, tourn.tourn_id, "rounds"))) {
    if (!budget()) return { done: false, payloadsSaved, requests, error: null };
    await pause();
    const got = await getJson<TabroomPublishedRound[]>(fetcher, `/rest/tourns/${tourn.tourn_id}/rounds`);
    requests += 1;
    if (!got.ok) return { done: false, payloadsSaved, requests, error: got.detail };
    await savePayload(db, tourn.tourn_id, "rounds", "", got.data, opts.now);
    payloadsSaved += 1;
    rounds = Array.isArray(got.data) ? got.data : [];
  } else {
    const rows = (await db.all(
      sql`SELECT body FROM tabroom_historical_payloads
          WHERE tourn_id = ${tourn.tourn_id} AND kind = 'rounds' AND path_key = ''`,
    )) as Array<{ body: string }>;
    try {
      rounds = JSON.parse(rows[0]?.body ?? "[]") as TabroomPublishedRound[];
    } catch {
      rounds = [];
    }
  }

  let resultsIndex: ResultsIndexRow[] = [];
  if (!(await payloadExists(db, tourn.tourn_id, "results_index"))) {
    if (!budget()) return { done: false, payloadsSaved, requests, error: null };
    await pause();
    const got = await getJson<ResultsIndexRow[]>(fetcher, `/rest/tourns/${tourn.tourn_id}/results`);
    requests += 1;
    if (!got.ok) return { done: false, payloadsSaved, requests, error: got.detail };
    await savePayload(db, tourn.tourn_id, "results_index", "", got.data, opts.now);
    payloadsSaved += 1;
    resultsIndex = Array.isArray(got.data) ? got.data : [];
    await upsertHostedResultSets(db, tourn.tourn_id, resultsIndex);
  } else {
    const rows = (await db.all(
      sql`SELECT body FROM tabroom_historical_payloads
          WHERE tourn_id = ${tourn.tourn_id} AND kind = 'results_index' AND path_key = ''`,
    )) as Array<{ body: string }>;
    try {
      resultsIndex = JSON.parse(rows[0]?.body ?? "[]") as ResultsIndexRow[];
    } catch {
      resultsIndex = [];
    }
  }

  for (const set of resultsIndex) {
    if (!set?.id) continue;
    const key = String(set.id);
    if (await payloadExists(db, tourn.tourn_id, "result_set", key)) continue;
    if (!budget()) return { done: false, payloadsSaved, requests, error: null };
    await pause();
    const got = await getJson<unknown>(fetcher, `/rest/tourns/${tourn.tourn_id}/results/${set.id}`);
    requests += 1;
    if (!got.ok) {
      // A missing result set shouldn't fail the whole tournament; keep going.
      if (got.status === 404) continue;
      return { done: false, payloadsSaved, requests, error: got.detail };
    }
    await savePayload(db, tourn.tourn_id, "result_set", key, got.data, opts.now);
    payloadsSaved += 1;
  }

  for (const round of rounds) {
    const abbr = round.Event?.abbr;
    if (!abbr || round.name == null) continue;
    const key = `${abbr}/${round.name}`;
    if (await payloadExists(db, tourn.tourn_id, "round_results", key)) continue;
    if (!budget()) return { done: false, payloadsSaved, requests, error: null };
    await pause();
    const path = `/pages/invite/${tourn.tourn_id}/${encodeURIComponent(abbr)}/${encodeURIComponent(String(round.name))}/results`;
    const got = await getJson<unknown>(fetcher, path);
    requests += 1;
    if (!got.ok) {
      if (got.status === 404) continue;
      return { done: false, payloadsSaved, requests, error: got.detail };
    }
    await savePayload(db, tourn.tourn_id, "round_results", key, got.data, opts.now);
    payloadsSaved += 1;
  }

  return { done: true, payloadsSaved, requests, error: null };
}

/** Status the admin panel shows. */
export async function getHistoricalScrapeStatus(db: Database): Promise<HistoricalScrapeStatus> {
  await ensureTables(db);
  const sync = await readSync(db);
  const newest = currentSeasonLabel();
  const seasons = historicalSeasons(newest);
  const earliest = seasons[seasons.length - 1] ?? `${EARLIEST_SEASON_END_YEAR - 1}-${EARLIEST_SEASON_END_YEAR}`;
  const season = sync.season;
  const seasonRow = season ? await readSeason(db, season) : null;
  const pending = season ? await pendingCount(db, season) : 0;
  const credentials = await siteTabroomCredentials();
  // Finished walk: cursor cleared after the earliest season, with at least one season counted.
  const done = sync.season == null && Number(sync.seasons_done) > 0;
  return {
    credentialsConfigured: Boolean(credentials),
    paused: Boolean(sync.paused),
    season,
    seasonsDone: Number(sync.seasons_done),
    seasonsTotal: seasons.length,
    tournamentsScraped: Number(sync.tournaments_scraped),
    tournamentsFailed: Number(sync.tournaments_failed),
    pendingInSeason: pending,
    seasonStatus: seasonRow?.status ?? null,
    seasonTournamentCount: Number(seasonRow?.tournament_count ?? 0),
    lastRunAt: sync.last_run_at,
    lastError: sync.last_error,
    done,
    earliestSeason: earliest,
    newestSeason: newest,
  };
}

export async function setHistoricalScrapePaused(db: Database, paused: boolean): Promise<void> {
  await ensureTables(db);
  await saveSync(db, { paused });
}

/**
 * Resets the walk to the newest season so an admin can re-scrape from the top.
 * Existing payloads are kept (upserted on re-fetch); pending tournament rows
 * for unfinished seasons stay unless `clearProgress` is set.
 */
export async function resetHistoricalScrape(db: Database, { clearProgress = false }: { clearProgress?: boolean } = {}): Promise<void> {
  await ensureTables(db);
  if (clearProgress) {
    await db.run(sql`DELETE FROM tabroom_historical_payloads`);
    await db.run(sql`DELETE FROM tabroom_historical_tournaments`);
    await db.run(sql`DELETE FROM tabroom_historical_seasons`);
  }
  const newest = currentSeasonLabel();
  await saveSync(db, {
    season: newest,
    paused: false,
    lastError: null,
    tournamentsScraped: clearProgress ? 0 : undefined,
    tournamentsFailed: clearProgress ? 0 : undefined,
    seasonsDone: clearProgress ? 0 : 0,
  });
  if (clearProgress) await upsertSeason(db, newest, { status: "pending" });
}

export interface RunHistoricalScrapeOptions {
  maxRequests?: number;
  requestDelayMs?: number;
  fetchImpl?: typeof fetch;
  now?: number;
}

/**
 * One admin batch: list the current season if needed, else scrape the next
 * pending tournament, else advance to the previous season.
 */
export async function runHistoricalScrapeBatch(
  db: Database,
  {
    maxRequests = DEFAULT_MAX_REQUESTS,
    requestDelayMs = DEFAULT_REQUEST_DELAY_MS,
    fetchImpl,
    now = Math.floor(Date.now() / 1000),
  }: RunHistoricalScrapeOptions = {},
): Promise<HistoricalScrapeBatch> {
  await ensureTables(db);
  const empty = (patch: Partial<HistoricalScrapeBatch>): HistoricalScrapeBatch => ({
    action: "idle",
    season: null,
    tournId: null,
    tournamentName: null,
    listed: 0,
    payloadsSaved: 0,
    requests: 0,
    pendingInSeason: 0,
    seasonsDone: 0,
    done: false,
    error: null,
    ...patch,
  });

  const sync = await readSync(db);
  if (sync.paused) {
    return empty({ action: "paused", season: sync.season, seasonsDone: sync.seasons_done, error: null });
  }

  const credentials = await siteTabroomCredentials();
  if (!credentials && !fetchImpl) {
    const error =
      "No Tabroom login is saved (Admin → Service logins) and TABROOM_API_KEY is not set; Tabroom refuses historical results without a signed-in account.";
    await saveSync(db, { lastRunAt: now, lastError: error });
    return empty({ action: "idle", error, seasonsDone: sync.seasons_done });
  }

  const fetcher = fetchImpl ?? tabroomFetch();
  let season = sync.season ?? currentSeasonLabel();
  if (!sync.season) await saveSync(db, { season });

  const seasonRow = await readSeason(db, season);
  const needsListing = !seasonRow || seasonRow.status === "pending" || seasonRow.status === "listing";

  if (needsListing) {
    await upsertSeason(db, season, { status: "listing" });
    const listed = await listSeasonTournaments(fetcher, season, requestDelayMs, maxRequests);
    if (listed.error) {
      await saveSync(db, { lastRunAt: now, lastError: listed.error });
      return empty({
        action: "listed",
        season,
        listed: listed.tournaments.length,
        requests: listed.requests,
        seasonsDone: sync.seasons_done,
        error: listed.error,
      });
    }
    await saveSeasonListing(db, season, listed.tournaments, now);
    const pending = await pendingCount(db, season);
    if (pending === 0) {
      const next = previousSeason(season);
      const seasonsDone = sync.seasons_done + 1;
      await saveSync(db, {
        season: next,
        seasonsDone,
        lastRunAt: now,
        lastError: null,
      });
      return empty({
        action: next ? "season_done" : "finished",
        season,
        listed: listed.tournaments.length,
        requests: listed.requests,
        pendingInSeason: 0,
        seasonsDone,
        done: !next,
        error: null,
      });
    }
    await saveSync(db, { lastRunAt: now, lastError: null });
    return empty({
      action: "listed",
      season,
      listed: listed.tournaments.length,
      requests: listed.requests,
      pendingInSeason: pending,
      seasonsDone: sync.seasons_done,
      error: null,
    });
  }

  const tourn = await nextPendingTournament(db, season);
  if (!tourn) {
    await upsertSeason(db, season, { status: seasonRow?.tournament_count ? "done" : "empty", completedAt: now });
    const next = previousSeason(season);
    const seasonsDone = sync.seasons_done + 1;
    await saveSync(db, { season: next, seasonsDone, lastRunAt: now, lastError: null });
    return empty({
      action: next ? "season_done" : "finished",
      season,
      pendingInSeason: 0,
      seasonsDone,
      done: !next,
      error: null,
    });
  }

  const scraped = await scrapeOneTournament(db, fetcher, tourn, {
    maxRequests,
    delayMs: requestDelayMs,
    now,
  });

  if (scraped.error && scraped.payloadsSaved === 0) {
    await db.run(sql`
      UPDATE tabroom_historical_tournaments
      SET status = 'error', error = ${scraped.error}, scraped_at = ${now}
      WHERE tourn_id = ${tourn.tourn_id}
    `);
    const failed = sync.tournaments_failed + 1;
    const seasonFailed = Number(seasonRow?.failed_count ?? 0) + 1;
    await upsertSeason(db, season, { failedCount: seasonFailed });
    await saveSync(db, { tournamentsFailed: failed, lastRunAt: now, lastError: scraped.error });
    const pending = await pendingCount(db, season);
    return empty({
      action: "scraped",
      season,
      tournId: tourn.tourn_id,
      tournamentName: tourn.name,
      payloadsSaved: 0,
      requests: scraped.requests,
      pendingInSeason: pending,
      seasonsDone: sync.seasons_done,
      error: scraped.error,
    });
  }

  if (!scraped.done) {
    await saveSync(db, { lastRunAt: now, lastError: scraped.error });
    const pending = await pendingCount(db, season);
    return empty({
      action: "scraped",
      season,
      tournId: tourn.tourn_id,
      tournamentName: tourn.name,
      payloadsSaved: scraped.payloadsSaved,
      requests: scraped.requests,
      pendingInSeason: pending,
      seasonsDone: sync.seasons_done,
      error: scraped.error,
    });
  }

  await db.run(sql`
    UPDATE tabroom_historical_tournaments
    SET status = 'scraped', error = NULL, scraped_at = ${now}
    WHERE tourn_id = ${tourn.tourn_id}
  `);
  const scrapedCount = sync.tournaments_scraped + 1;
  const seasonScraped = Number(seasonRow?.scraped_count ?? 0) + 1;
  await upsertSeason(db, season, { scrapedCount: seasonScraped });
  await saveSync(db, { tournamentsScraped: scrapedCount, lastRunAt: now, lastError: null });
  const pending = await pendingCount(db, season);
  return empty({
    action: "scraped",
    season,
    tournId: tourn.tourn_id,
    tournamentName: tourn.name,
    payloadsSaved: scraped.payloadsSaved,
    requests: scraped.requests,
    pendingInSeason: pending,
    seasonsDone: sync.seasons_done,
    error: null,
  });
}

/** Every hour at :35, off the other crons. Must match wrangler.jsonc's `triggers.crons`. */
export const TABROOM_HISTORICAL_SCRAPE_CRON = "35 * * * *";

/**
 * One Worker-sized batch of the all-tournaments Tabroom crawl. Resumes where it
 * left off, so every cron tick advances the walk without keeping a tab open.
 */
export async function runTabroomHistoricalScrapeCron(): Promise<HistoricalScrapeBatch> {
  const db = await getDBFromContext();
  const now = Math.floor(Date.now() / 1000);
  return runHistoricalScrapeBatch(db, { requestDelayMs: DEFAULT_REQUEST_DELAY_MS, now });
}
