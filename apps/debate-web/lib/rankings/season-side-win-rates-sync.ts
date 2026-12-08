/**
 * @fileoverview Admin Aff/Neg/Elim side-win-rates sync: top-N teams × formats ×
 * seasons, batched for the Worker like the Tabroom historical scrape.
 *
 * Reuses `@debate-ai/rankings` `TabroomClient`, `seasonTournaments`,
 * `readTournament`, `extinctionSeasonRanking` / NPDL matchers, and
 * `computeSeasonSideWinRates`. Progress and result JSON live in D1 so the admin
 * panel can pause/resume and preview rates. Auth is the site's Tabroom session
 * (Admin → Service logins, else `TABROOM_API_KEY`).
 *
 * @module lib/rankings/season-side-win-rates-sync
 */

import { sql } from "drizzle-orm";
import npdlRankings from "@debate-ai/rankings/data/npdl-rankings.json";
import {
  HEAD_TO_HEAD_FORMAT_LABELS,
  headToHeadSeasonLabel,
  type HeadToHeadFormat,
} from "@debate-ai/rankings/src/leaderboard/network/headToHeadSeasons";
import { matchEntryCodes, parliTeamId } from "@debate-ai/rankings/src/leaderboard/network/parliEntryCodes";
import {
  extinctionMatcher,
  extinctionSeasonRanking,
  npdlMatcher,
  readTournament,
  seasonTournaments,
  TabroomClient,
  TabroomSessionError,
  type TeamMatcher,
  type TournamentRead,
} from "@debate-ai/rankings/src/sync/head-to-head-history";
import {
  buildSideWinRateWorkUnits,
  defaultSideWinRateJobParams,
  formatNeedsExtinction,
  parseSideWinRateJobParams,
  tournamentReadFromJson,
  tournamentReadToJson,
  type SideWinRateJobParams,
  type TournamentReadJson,
} from "@debate-ai/rankings/src/sync/season-side-win-rates-job";
import {
  computeSeasonSideWinRates,
  withSeasonMeta,
  type SeasonSideWinRatesFile,
} from "@debate-ai/rankings/src/sync/season-side-win-rates";
import type { NpdlSeasonRankings } from "@debate-ai/rankings/src/sync/sync-npdl-rankings";
import { tabroomCookie } from "@debate-ai/tournaments/server";
import { siteTabroomCredentials } from "@/lib/judge-paradigms/tabroom";
import { readSavedNpdlSeason } from "@/lib/rankings/npdl-rankings-store";
import type { getDBFromContext } from "@/lib/database/context";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

const SYNC_ID = "side-win-rates";

/** Max Tabroom HTTP requests in one admin batch (Worker subrequest budget). */
export const DEFAULT_MAX_REQUESTS = 25;

/** Pause between upstream requests. */
export const DEFAULT_REQUEST_DELAY_MS = 120;

const CREATE_SYNC_SQL = `CREATE TABLE IF NOT EXISTS "side_win_rate_sync" (
  "id" text PRIMARY KEY NOT NULL,
  "paused" integer DEFAULT 0 NOT NULL,
  "formats" text NOT NULL,
  "seasons" text NOT NULL,
  "team_limit" integer DEFAULT 100 NOT NULL,
  "use_tabroom" integer DEFAULT 1 NOT NULL,
  "use_extinction" integer DEFAULT 1 NOT NULL,
  "max_tournaments" integer,
  "unit_index" integer DEFAULT 0 NOT NULL,
  "last_run_at" integer,
  "last_error" text,
  "last_message" text,
  "started_at" integer,
  "finished_at" integer,
  "status" text DEFAULT 'idle' NOT NULL
)`;

const CREATE_UNITS_SQL = `CREATE TABLE IF NOT EXISTS "side_win_rate_units" (
  "format" text NOT NULL,
  "season" integer NOT NULL,
  "position" integer NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "ranked_by" text,
  "tournament_count" integer DEFAULT 0 NOT NULL,
  "tournaments_done" integer DEFAULT 0 NOT NULL,
  "teams_with_rates" integer DEFAULT 0 NOT NULL,
  "sources" text,
  "error" text,
  "result_json" text,
  PRIMARY KEY ("format", "season")
)`;

const CREATE_TOURNS_SQL = `CREATE TABLE IF NOT EXISTS "side_win_rate_tournaments" (
  "format" text NOT NULL,
  "season" integer NOT NULL,
  "tourn_id" text NOT NULL,
  "name" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "read_json" text,
  "error" text,
  PRIMARY KEY ("format", "season", "tourn_id")
)`;

const CREATE_TOURNS_IDX = `CREATE INDEX IF NOT EXISTS "idx_side_win_rate_tournaments_pending"
  ON "side_win_rate_tournaments" ("format", "season", "status")`;

let tablesReady: Promise<void> | null = null;

function ensureTables(db: Database): Promise<void> {
  tablesReady ??= (async () => {
    await db.run(sql.raw(CREATE_SYNC_SQL));
    await db.run(sql.raw(CREATE_UNITS_SQL));
    await db.run(sql.raw(CREATE_TOURNS_SQL));
    await db.run(sql.raw(CREATE_TOURNS_IDX));
  })().catch((error) => {
    tablesReady = null;
    throw error;
  });
  return tablesReady;
}

/** Forgets that the tables exist, for tests that open a fresh database. */
export function resetSideWinRateTablesForTests(): void {
  tablesReady = null;
}

interface SyncRow {
  paused: number;
  formats: string;
  seasons: string;
  team_limit: number;
  use_tabroom: number;
  use_extinction: number;
  max_tournaments: number | null;
  unit_index: number;
  last_run_at: number | null;
  last_error: string | null;
  last_message: string | null;
  started_at: number | null;
  finished_at: number | null;
  status: string;
}

interface UnitRow {
  format: string;
  season: number;
  position: number;
  status: string;
  ranked_by: string | null;
  tournament_count: number;
  tournaments_done: number;
  teams_with_rates: number;
  sources: string | null;
  error: string | null;
  result_json: string | null;
}

export interface SideWinRateSyncStatus {
  credentialsConfigured: boolean;
  paused: boolean;
  status: string;
  params: SideWinRateJobParams;
  unitIndex: number;
  unitsTotal: number;
  unitsDone: number;
  current: {
    format: HeadToHeadFormat;
    season: number;
    label: string;
    status: string;
    tournamentCount: number;
    tournamentsDone: number;
    teamsWithRates: number;
    error: string | null;
  } | null;
  lastRunAt: number | null;
  lastError: string | null;
  lastMessage: string | null;
  startedAt: number | null;
  finishedAt: number | null;
  done: boolean;
  recentResults: Array<{
    format: HeadToHeadFormat;
    season: number;
    label: string;
    teamsWithRates: number;
    sources: string[];
  }>;
}

export interface SideWinRateSyncBatch {
  action: string;
  format: HeadToHeadFormat | null;
  season: number | null;
  label: string | null;
  tournId: string | null;
  tournamentName: string | null;
  tournamentsListed: number;
  tournamentsScraped: number;
  teamsWithRates: number;
  unitsDone: number;
  unitsTotal: number;
  done: boolean;
  error: string | null;
  message: string;
}

async function credentialsConfigured(): Promise<boolean> {
  return !!(await siteTabroomCredentials());
}

async function loadSyncRow(db: Database): Promise<SyncRow | null> {
  const rows = (await db.all(sql`
    SELECT paused, formats, seasons, team_limit, use_tabroom, use_extinction, max_tournaments,
           unit_index, last_run_at, last_error, last_message, started_at, finished_at, status
    FROM side_win_rate_sync WHERE id = ${SYNC_ID} LIMIT 1
  `)) as SyncRow[];
  return rows[0] ?? null;
}

function paramsFromRow(row: SyncRow | null): SideWinRateJobParams {
  if (!row) return defaultSideWinRateJobParams();
  const parsed = parseSideWinRateJobParams({
    formats: JSON.parse(row.formats) as HeadToHeadFormat[],
    seasons: JSON.parse(row.seasons) as number[],
    teamLimit: row.team_limit,
    useTabroom: !!row.use_tabroom,
    useExtinction: !!row.use_extinction,
    maxTournaments: row.max_tournaments ?? undefined,
  });
  return parsed.ok ? parsed.value : defaultSideWinRateJobParams();
}

async function countUnits(db: Database, status?: string): Promise<number> {
  if (status) {
    const rows = (await db.all(sql`SELECT COUNT(*) AS n FROM side_win_rate_units WHERE status = ${status}`)) as {
      n: number;
    }[];
    return Number(rows[0]?.n ?? 0);
  }
  const rows = (await db.all(sql`SELECT COUNT(*) AS n FROM side_win_rate_units`)) as { n: number }[];
  return Number(rows[0]?.n ?? 0);
}

async function loadUnitAt(db: Database, position: number): Promise<UnitRow | null> {
  const rows = (await db.all(sql`
    SELECT format, season, position, status, ranked_by, tournament_count, tournaments_done,
           teams_with_rates, sources, error, result_json
    FROM side_win_rate_units WHERE position = ${position} LIMIT 1
  `)) as UnitRow[];
  return rows[0] ?? null;
}

async function loadRecentResults(db: Database): Promise<SideWinRateSyncStatus["recentResults"]> {
  const rows = (await db.all(sql`
    SELECT format, season, teams_with_rates, sources
    FROM side_win_rate_units
    WHERE status = 'done' AND result_json IS NOT NULL
    ORDER BY position DESC
    LIMIT 12
  `)) as Array<{ format: string; season: number; teams_with_rates: number; sources: string | null }>;
  return rows.map((r) => ({
    format: r.format as HeadToHeadFormat,
    season: r.season,
    label: `${HEAD_TO_HEAD_FORMAT_LABELS[r.format as HeadToHeadFormat] ?? r.format} ${headToHeadSeasonLabel(r.season)}`,
    teamsWithRates: r.teams_with_rates,
    sources: r.sources ? (JSON.parse(r.sources) as string[]) : [],
  }));
}

export async function getSideWinRateSyncStatus(db: Database): Promise<SideWinRateSyncStatus> {
  await ensureTables(db);
  const row = await loadSyncRow(db);
  const params = paramsFromRow(row);
  const unitsTotal = await countUnits(db);
  const unitsDone = await countUnits(db, "done");
  const skipped = await countUnits(db, "skipped");
  const errored = await countUnits(db, "error");
  const unit = row ? await loadUnitAt(db, row.unit_index) : null;
  const finishedStatuses = unitsDone + skipped + errored;
  const done = !!row && (row.status === "done" || (unitsTotal > 0 && finishedStatuses >= unitsTotal));

  return {
    credentialsConfigured: await credentialsConfigured(),
    paused: !!row?.paused,
    status: row?.status ?? "idle",
    params,
    unitIndex: row?.unit_index ?? 0,
    unitsTotal,
    unitsDone,
    current: unit
      ? {
          format: unit.format as HeadToHeadFormat,
          season: unit.season,
          label: `${HEAD_TO_HEAD_FORMAT_LABELS[unit.format as HeadToHeadFormat] ?? unit.format} ${headToHeadSeasonLabel(unit.season)}`,
          status: unit.status,
          tournamentCount: unit.tournament_count,
          tournamentsDone: unit.tournaments_done,
          teamsWithRates: unit.teams_with_rates,
          error: unit.error,
        }
      : null,
    lastRunAt: row?.last_run_at ?? null,
    lastError: row?.last_error ?? null,
    lastMessage: row?.last_message ?? null,
    startedAt: row?.started_at ?? null,
    finishedAt: row?.finished_at ?? null,
    done,
    recentResults: await loadRecentResults(db),
  };
}

async function makeClient(opts: { delayMs: number; fetchImpl?: typeof fetch }): Promise<{
  client: TabroomClient;
  cookie: string;
}> {
  const creds = await siteTabroomCredentials();
  const cookie = creds ? tabroomCookie(creds) : "";
  return {
    cookie,
    client: new TabroomClient({
      cookie: cookie || undefined,
      delayMs: opts.delayMs,
      fetchImpl: opts.fetchImpl,
    }),
  };
}

async function loadMatcher(
  db: Database,
  client: TabroomClient,
  format: HeadToHeadFormat,
  season: number,
  useExtinction: boolean,
): Promise<TeamMatcher | null> {
  if (format === "parli") {
    const label = headToHeadSeasonLabel(season);
    const fromDb = await readSavedNpdlSeason(db, label);
    const table =
      fromDb ?? ((npdlRankings as unknown as Record<string, NpdlSeasonRankings | undefined>)[label] ?? null);
    if (!table?.teams?.length) return null;
    return npdlMatcher(table.teams, { matchEntryCodes, parliTeamId });
  }
  if (!useExtinction) return null;
  const entries = await extinctionSeasonRanking(client, format, season);
  return entries.length ? extinctionMatcher(entries) : null;
}

async function setMessage(db: Database, message: string, error: string | null = null): Promise<void> {
  await db.run(sql`
    UPDATE side_win_rate_sync
    SET last_message = ${message}, last_error = ${error}, last_run_at = ${Math.floor(Date.now() / 1000)}
    WHERE id = ${SYNC_ID}
  `);
}

/**
 * Configure (or reconfigure) the job and rebuild the work queue. Clears prior
 * unit/tournament rows for a fresh run with the given params.
 */
export async function configureSideWinRateSync(
  db: Database,
  input: Partial<SideWinRateJobParams>,
): Promise<SideWinRateSyncStatus> {
  await ensureTables(db);
  const parsed = parseSideWinRateJobParams(input);
  if (!parsed.ok) throw new Error(parsed.error);
  const params = parsed.value;
  const units = buildSideWinRateWorkUnits(params);
  const now = Math.floor(Date.now() / 1000);

  await db.run(sql`DELETE FROM side_win_rate_tournaments`);
  await db.run(sql`DELETE FROM side_win_rate_units`);
  await db.run(sql`DELETE FROM side_win_rate_sync WHERE id = ${SYNC_ID}`);

  await db.run(sql`
    INSERT INTO side_win_rate_sync (
      id, paused, formats, seasons, team_limit, use_tabroom, use_extinction, max_tournaments,
      unit_index, last_run_at, last_error, last_message, started_at, finished_at, status
    ) VALUES (
      ${SYNC_ID}, 0, ${JSON.stringify(params.formats)}, ${JSON.stringify(params.seasons)},
      ${params.teamLimit}, ${params.useTabroom ? 1 : 0}, ${params.useExtinction ? 1 : 0},
      ${params.maxTournaments ?? null}, 0, ${now}, null,
      ${`Configured ${units.length} format×season units`}, ${now}, null, 'ready'
    )
  `);

  for (const [position, unit] of units.entries()) {
    await db.run(sql`
      INSERT INTO side_win_rate_units (format, season, position, status)
      VALUES (${unit.format}, ${unit.season}, ${position}, 'pending')
    `);
  }

  return getSideWinRateSyncStatus(db);
}

export async function setSideWinRateSyncPaused(db: Database, paused: boolean): Promise<void> {
  await ensureTables(db);
  const row = await loadSyncRow(db);
  if (!row) throw new Error("Configure the job before pausing or resuming.");
  await db.run(sql`
    UPDATE side_win_rate_sync
    SET paused = ${paused ? 1 : 0},
        status = ${paused ? "paused" : row.status === "done" ? "done" : "running"},
        last_message = ${paused ? "Paused" : "Resumed"}
    WHERE id = ${SYNC_ID}
  `);
}

export async function resetSideWinRateSync(db: Database, { clearResults = false } = {}): Promise<SideWinRateSyncStatus> {
  await ensureTables(db);
  const row = await loadSyncRow(db);
  if (!row) return configureSideWinRateSync(db, defaultSideWinRateJobParams());
  const params = paramsFromRow(row);
  if (clearResults) return configureSideWinRateSync(db, params);

  await db.run(sql`UPDATE side_win_rate_tournaments SET status = 'pending', read_json = NULL, error = NULL`);
  await db.run(sql`
    UPDATE side_win_rate_units
    SET status = 'pending', ranked_by = NULL, tournament_count = 0, tournaments_done = 0,
        teams_with_rates = 0, sources = NULL, error = NULL, result_json = NULL
  `);
  await db.run(sql`
    UPDATE side_win_rate_sync
    SET unit_index = 0, paused = 0, finished_at = NULL, last_error = NULL,
        status = 'ready', last_message = 'Reset to the first unit (kept params)'
    WHERE id = ${SYNC_ID}
  `);
  return getSideWinRateSyncStatus(db);
}

export async function getSideWinRateUnitResult(
  db: Database,
  format: HeadToHeadFormat,
  season: number,
): Promise<SeasonSideWinRatesFile | null> {
  await ensureTables(db);
  const rows = (await db.all(sql`
    SELECT result_json FROM side_win_rate_units
    WHERE format = ${format} AND season = ${season} LIMIT 1
  `)) as Array<{ result_json: string | null }>;
  const raw = rows[0]?.result_json;
  return raw ? (JSON.parse(raw) as SeasonSideWinRatesFile) : null;
}

async function advanceUnit(db: Database, fromIndex: number, unitsTotal: number): Promise<number> {
  const next = fromIndex + 1;
  if (next >= unitsTotal) {
    await db.run(sql`
      UPDATE side_win_rate_sync
      SET unit_index = ${next}, status = 'done', finished_at = ${Math.floor(Date.now() / 1000)},
          last_message = 'All format×season units finished'
      WHERE id = ${SYNC_ID}
    `);
    return next;
  }
  await db.run(sql`
    UPDATE side_win_rate_sync SET unit_index = ${next}, status = 'running' WHERE id = ${SYNC_ID}
  `);
  return next;
}

export async function runSideWinRateSyncBatch(
  db: Database,
  opts: { fetchImpl?: typeof fetch; requestDelayMs?: number; maxRequests?: number; now?: number } = {},
): Promise<SideWinRateSyncBatch> {
  await ensureTables(db);
  const delayMs = opts.requestDelayMs ?? DEFAULT_REQUEST_DELAY_MS;
  const maxRequests = opts.maxRequests ?? DEFAULT_MAX_REQUESTS;
  const now = opts.now ?? Math.floor(Date.now() / 1000);

  let row = await loadSyncRow(db);
  if (!row) {
    await configureSideWinRateSync(db, defaultSideWinRateJobParams());
    row = (await loadSyncRow(db))!;
  }

  const empty = (message: string, error: string | null = null): SideWinRateSyncBatch => ({
    action: error ? "error" : "idle",
    format: null,
    season: null,
    label: null,
    tournId: null,
    tournamentName: null,
    tournamentsListed: 0,
    tournamentsScraped: 0,
    teamsWithRates: 0,
    unitsDone: 0,
    unitsTotal: 0,
    done: false,
    error,
    message,
  });

  if (row.paused) {
    return { ...empty("Paused"), action: "paused", done: false };
  }

  const params = paramsFromRow(row);
  const unitsTotal = await countUnits(db);
  if (unitsTotal === 0) {
    return { ...empty("No work units — configure formats and seasons first."), error: "No work units" };
  }

  if (row.unit_index >= unitsTotal) {
    await db.run(sql`
      UPDATE side_win_rate_sync SET status = 'done', finished_at = ${now}, last_message = 'All units finished'
      WHERE id = ${SYNC_ID}
    `);
    return {
      action: "finished",
      format: null,
      season: null,
      label: null,
      tournId: null,
      tournamentName: null,
      tournamentsListed: 0,
      tournamentsScraped: 0,
      teamsWithRates: 0,
      unitsDone: await countUnits(db, "done"),
      unitsTotal,
      done: true,
      error: null,
      message: "All format×season units finished",
    };
  }

  const unit = await loadUnitAt(db, row.unit_index);
  if (!unit) {
    return empty(`Missing unit at index ${row.unit_index}`, "Missing unit");
  }

  const format = unit.format as HeadToHeadFormat;
  const season = unit.season;
  const label = `${HEAD_TO_HEAD_FORMAT_LABELS[format] ?? format} ${headToHeadSeasonLabel(season)}`;

  const failUnit = async (error: string): Promise<SideWinRateSyncBatch> => {
    await db.run(sql`
      UPDATE side_win_rate_units SET status = 'error', error = ${error} WHERE format = ${format} AND season = ${season}
    `);
    await setMessage(db, `${label}: ${error}`, error);
    const nextIndex = await advanceUnit(db, row!.unit_index, unitsTotal);
    return {
      action: "unit_error",
      format,
      season,
      label,
      tournId: null,
      tournamentName: null,
      tournamentsListed: 0,
      tournamentsScraped: 0,
      teamsWithRates: 0,
      unitsDone: await countUnits(db, "done"),
      unitsTotal,
      done: nextIndex >= unitsTotal,
      error,
      message: `${label}: ${error}`,
    };
  };

  // Skip when required sources are off.
  if (formatNeedsExtinction(format) && !params.useExtinction) {
    await db.run(sql`
      UPDATE side_win_rate_units
      SET status = 'skipped', error = ${"Extinction.GG rankings source is off"}
      WHERE format = ${format} AND season = ${season}
    `);
    await setMessage(db, `${label}: skipped (Extinction.GG off)`);
    const nextIndex = await advanceUnit(db, row.unit_index, unitsTotal);
    return {
      action: "skipped",
      format,
      season,
      label,
      tournId: null,
      tournamentName: null,
      tournamentsListed: 0,
      tournamentsScraped: 0,
      teamsWithRates: 0,
      unitsDone: await countUnits(db, "done"),
      unitsTotal,
      done: nextIndex >= unitsTotal,
      error: null,
      message: `${label}: skipped — enable Extinction.GG rankings for HS/college formats`,
    };
  }

  if (!params.useTabroom) {
    return failUnit(
      "Tabroom source is off; Aff/Neg/Elim rates need Tabroom ballots (Admin → Service logins or TABROOM_API_KEY).",
    );
  }

  if (!(await credentialsConfigured()) && !opts.fetchImpl) {
    const msg =
      "No Tabroom login is saved (Admin → Service logins) and TABROOM_API_KEY is not set; Tabroom refuses most past ballots without a signed-in account.";
    await setMessage(db, msg, msg);
    return {
      action: "error",
      format,
      season,
      label,
      tournId: null,
      tournamentName: null,
      tournamentsListed: 0,
      tournamentsScraped: 0,
      teamsWithRates: 0,
      unitsDone: await countUnits(db, "done"),
      unitsTotal,
      done: false,
      error: msg,
      message: msg,
    };
  }

  await db.run(sql`
    UPDATE side_win_rate_sync SET status = 'running', last_run_at = ${now}, last_error = NULL WHERE id = ${SYNC_ID}
  `);

  try {
    const { client } = await makeClient({ delayMs, fetchImpl: opts.fetchImpl });

    // Phase 1: list tournaments + stash ranking metadata.
    if (unit.status === "pending" || unit.status === "listing") {
      const matcher = await loadMatcher(db, client, format, season, params.useExtinction);
      if (!matcher) {
        return failUnit(
          format === "parli"
            ? "No NPDL ranking for this season (D1 or bundled npdl-rankings.json)."
            : "No Extinction.GG ranking for this season.",
        );
      }

      let listed = await seasonTournaments(client, format, season);
      if (params.maxTournaments) listed = listed.slice(0, params.maxTournaments);

      await db.run(sql`DELETE FROM side_win_rate_tournaments WHERE format = ${format} AND season = ${season}`);
      for (const ref of listed) {
        await db.run(sql`
          INSERT INTO side_win_rate_tournaments (format, season, tourn_id, name, status)
          VALUES (${format}, ${season}, ${ref.id}, ${ref.name}, 'pending')
        `);
      }
      await db.run(sql`
        UPDATE side_win_rate_units
        SET status = 'scraping', ranked_by = ${matcher.rankedBy}, tournament_count = ${listed.length},
            tournaments_done = 0, sources = ${JSON.stringify([])}
        WHERE format = ${format} AND season = ${season}
      `);
      await setMessage(db, `${label}: listed ${listed.length} tournaments`);
      return {
        action: "listed",
        format,
        season,
        label,
        tournId: null,
        tournamentName: null,
        tournamentsListed: listed.length,
        tournamentsScraped: 0,
        teamsWithRates: 0,
        unitsDone: await countUnits(db, "done"),
        unitsTotal,
        done: false,
        error: null,
        message: `${label}: listed ${listed.length} tournaments`,
      };
    }

    // Phase 2: scrape one pending tournament per batch (stays inside request budget).
    if (unit.status === "scraping") {
      const pending = (await db.all(sql`
        SELECT tourn_id, name FROM side_win_rate_tournaments
        WHERE format = ${format} AND season = ${season} AND status = 'pending'
        ORDER BY tourn_id LIMIT 1
      `)) as Array<{ tourn_id: string; name: string }>;

      if (pending.length === 0) {
        // Aggregate.
        const matcher = await loadMatcher(db, client, format, season, params.useExtinction);
        if (!matcher) return failUnit("Ranking disappeared before aggregation.");

        const stored = (await db.all(sql`
          SELECT read_json, status FROM side_win_rate_tournaments
          WHERE format = ${format} AND season = ${season} AND read_json IS NOT NULL
        `)) as Array<{ read_json: string; status: string }>;

        const reads: TournamentRead[] = stored.map((r) => tournamentReadFromJson(JSON.parse(r.read_json) as TournamentReadJson));
        const sources: string[] = [];
        if (reads.some((r) => r.status === "ok" && r.results === "ballots")) {
          sources.push(client.signedIn ? "Tabroom API (ballots)" : "Tabroom public pairings");
        } else if (reads.some((r) => r.status === "ok")) {
          sources.push("Tabroom public pairings");
        }
        if (format === "parli") sources.unshift("NPDL rankings");
        else sources.unshift("Extinction.GG rankings");

        const computed = computeSeasonSideWinRates(matcher, reads, {
          fetchedAt: new Date(now * 1000).toISOString(),
          sources,
          tournamentsListed: unit.tournament_count,
          teamLimit: params.teamLimit,
        });
        const file = withSeasonMeta(computed, format, season);
        await db.run(sql`
          UPDATE side_win_rate_units
          SET status = 'done', teams_with_rates = ${file.teams.length},
              sources = ${JSON.stringify(sources)}, result_json = ${JSON.stringify(file)}, error = NULL
          WHERE format = ${format} AND season = ${season}
        `);
        const message = `${label}: ${file.teams.length}/${params.teamLimit} teams with rates`;
        await setMessage(db, message);
        const nextIndex = await advanceUnit(db, row.unit_index, unitsTotal);
        return {
          action: "unit_done",
          format,
          season,
          label,
          tournId: null,
          tournamentName: null,
          tournamentsListed: unit.tournament_count,
          tournamentsScraped: unit.tournaments_done,
          teamsWithRates: file.teams.length,
          unitsDone: await countUnits(db, "done"),
          unitsTotal,
          done: nextIndex >= unitsTotal,
          error: null,
          message,
        };
      }

      const next = pending[0];
      const ref = { id: next.tourn_id, name: next.name, start: null as string | null };
      let read: TournamentRead;
      try {
        read = await readTournament(client, format, ref);
        // Soft maxRequests budget: one tournament may exceed it; we still save and return.
        void maxRequests;
        await db.run(sql`
          UPDATE side_win_rate_tournaments
          SET status = ${read.status}, read_json = ${JSON.stringify(tournamentReadToJson(read))}, error = NULL
          WHERE format = ${format} AND season = ${season} AND tourn_id = ${next.tourn_id}
        `);
      } catch (err) {
        if (err instanceof TabroomSessionError) throw err;
        read = { ref, status: "empty", results: "public", rounds: [] };
        await db.run(sql`
          UPDATE side_win_rate_tournaments
          SET status = 'error', read_json = ${JSON.stringify(tournamentReadToJson(read))},
              error = ${(err as Error).message}
          WHERE format = ${format} AND season = ${season} AND tourn_id = ${next.tourn_id}
        `);
      }

      const doneCount = (await db.all(sql`
        SELECT COUNT(*) AS n FROM side_win_rate_tournaments
        WHERE format = ${format} AND season = ${season} AND status != 'pending'
      `)) as Array<{ n: number }>;
      const tournamentsDone = Number(doneCount[0]?.n ?? 0);
      await db.run(sql`
        UPDATE side_win_rate_units SET tournaments_done = ${tournamentsDone}
        WHERE format = ${format} AND season = ${season}
      `);

      const pairings = read.rounds.reduce((n, r) => n + r.pairings.length, 0);
      const message = `${label}: ${read.status === "ok" ? "+" : "-"} ${next.name} (${next.tourn_id}) ${read.status}${
        pairings ? `, ${pairings} pairings` : ""
      }`;
      await setMessage(db, message);
      return {
        action: "scraped",
        format,
        season,
        label,
        tournId: next.tourn_id,
        tournamentName: next.name,
        tournamentsListed: unit.tournament_count,
        tournamentsScraped: 1,
        teamsWithRates: 0,
        unitsDone: await countUnits(db, "done"),
        unitsTotal,
        done: false,
        error: null,
        message,
      };
    }

    // Unexpected status — advance.
    return failUnit(`Unexpected unit status "${unit.status}"`);
  } catch (err) {
    if (err instanceof TabroomSessionError) {
      const msg = err.message;
      await setMessage(db, msg, msg);
      return {
        action: "error",
        format,
        season,
        label,
        tournId: null,
        tournamentName: null,
        tournamentsListed: 0,
        tournamentsScraped: 0,
        teamsWithRates: 0,
        unitsDone: await countUnits(db, "done"),
        unitsTotal,
        done: false,
        error: msg,
        message: msg,
      };
    }
    const msg = err instanceof Error ? err.message : String(err);
    await setMessage(db, msg, msg);
    return failUnit(msg);
  }
}
