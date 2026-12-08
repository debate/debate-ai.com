/**
 * @fileoverview Admin bulk job: scan Extinction.GG HS and college rankings
 * seasons and infer each current-season debater's class year (Freshman /
 * Sophomore / Junior / Senior; F / P / J / S kept in D1) from their
 * prior-season appearances. Progress and results live in D1 so the Imports
 * panel can pause/resume. Reuses saved Extinction season files when present
 * (same path as school-seasons).
 *
 * @module lib/rankings/hs-class-year-sync
 */

import { sql } from "drizzle-orm";
import {
  EXTINCTION_BASE_URL,
  EXTINCTION_FIRST_SEASON_YEAR,
  combineDebateData,
  currentRankingSeasonYear,
  extinctionEntries,
  extinctionFileName,
  extinctionSeasonCode,
  type BidsResponse,
  type DebateFormat,
  type RatingsResponse,
} from "@debate-ai/rankings";
import {
  appearancesFromSeasonEntries,
  collectHsClassYearAppearances,
  entryDebaterNames,
  guessesFromAppearances,
  hsClassYearStorageKey,
  type HsClassYearAppearance,
} from "@debate-ai/rankings/src/leaderboard/profile/hsClassYearScan";
import { sameHsDebater } from "@debate-ai/rankings/src/leaderboard/profile/hsAllTimeTeams";
import type { HsClassYearGuess } from "@debate-ai/rankings/src/hs-class-year";
import { schoolSeasonKey } from "@debate-ai/rankings";
import { readSavedExtinctionFile, saveExtinctionFile, type SavedExtinctionFile } from "@/lib/rankings/extinction-store";
import type { getDBFromContext } from "@/lib/database/context";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

const SYNC_ID = "hs-class-year";

/** Formats scanned for class-year appearances (HS PF/LD/Policy + college policy). */
export const HS_CLASS_YEAR_FORMATS: DebateFormat[] = ["hspf", "hsld", "hspolicy", "collegepolicy"];

const CREATE_SYNC_SQL = `CREATE TABLE IF NOT EXISTS "hs_class_year_sync" (
  "id" text PRIMARY KEY NOT NULL,
  "paused" integer DEFAULT 0 NOT NULL,
  "formats" text NOT NULL,
  "seasons" text NOT NULL,
  "unit_index" integer DEFAULT 0 NOT NULL,
  "last_run_at" integer,
  "last_error" text,
  "last_message" text,
  "started_at" integer,
  "finished_at" integer,
  "status" text DEFAULT 'idle' NOT NULL,
  "guesses_written" integer DEFAULT 0 NOT NULL
)`;

const CREATE_UNITS_SQL = `CREATE TABLE IF NOT EXISTS "hs_class_year_units" (
  "format" text NOT NULL,
  "season" integer NOT NULL,
  "position" integer NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "appearances" integer DEFAULT 0 NOT NULL,
  "error" text,
  PRIMARY KEY ("format", "season")
)`;

const CREATE_APPEARANCES_SQL = `CREATE TABLE IF NOT EXISTS "hs_class_year_appearances" (
  "school_key" text NOT NULL,
  "debater_key" text NOT NULL,
  "season" integer NOT NULL,
  "format" text NOT NULL,
  "school" text NOT NULL,
  "debater" text NOT NULL,
  "full_name_match" integer DEFAULT 0 NOT NULL,
  PRIMARY KEY ("school_key", "debater_key", "season", "format")
)`;

const CREATE_GUESSES_SQL = `CREATE TABLE IF NOT EXISTS "hs_class_years" (
  "id" text PRIMARY KEY NOT NULL,
  "school_key" text NOT NULL,
  "school" text NOT NULL,
  "debater" text NOT NULL,
  "abbrev" text,
  "class_year" text,
  "grad_year" integer,
  "first_year" integer,
  "last_year" integer,
  "seasons_json" text NOT NULL,
  "source" text NOT NULL,
  "confidence" text NOT NULL,
  "current_season" integer NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
)`;

const CREATE_GUESSES_SCHOOL_IDX = `CREATE INDEX IF NOT EXISTS "idx_hs_class_years_school"
  ON "hs_class_years" ("school_key")`;

let tablesReady: Promise<void> | null = null;

function ensureTables(db: Database): Promise<void> {
  tablesReady ??= (async () => {
    await db.run(sql.raw(CREATE_SYNC_SQL));
    await db.run(sql.raw(CREATE_UNITS_SQL));
    await db.run(sql.raw(CREATE_APPEARANCES_SQL));
    await db.run(sql.raw(CREATE_GUESSES_SQL));
    await db.run(sql.raw(CREATE_GUESSES_SCHOOL_IDX));
  })().catch((error) => {
    tablesReady = null;
    throw error;
  });
  return tablesReady;
}

/** Forgets that the tables exist, for tests that open a fresh database. */
export function resetHsClassYearTablesForTests(): void {
  tablesReady = null;
}

export interface HsClassYearJobParams {
  formats: DebateFormat[];
  /** Season end years to scan, newest first preferred. */
  seasons: number[];
}

interface SyncRow {
  paused: number;
  formats: string;
  seasons: string;
  unit_index: number;
  last_run_at: number | null;
  last_error: string | null;
  last_message: string | null;
  started_at: number | null;
  finished_at: number | null;
  status: string;
  guesses_written: number;
}

interface UnitRow {
  format: string;
  season: number;
  position: number;
  status: string;
  appearances: number;
  error: string | null;
}

function parseJsonArray<T>(raw: string, fallback: T[]): T[] {
  try {
    const value = JSON.parse(raw) as unknown;
    return Array.isArray(value) ? (value as T[]) : fallback;
  } catch {
    return fallback;
  }
}

/** Default: HS PF/LD/Policy + college policy, current season plus the prior three (four years). */
export function defaultHsClassYearJobParams(now = new Date()): HsClassYearJobParams {
  const current = currentRankingSeasonYear(now);
  const seasons: number[] = [];
  for (let y = current; y >= Math.max(EXTINCTION_FIRST_SEASON_YEAR, current - 3); y -= 1) {
    seasons.push(y);
  }
  return { formats: [...HS_CLASS_YEAR_FORMATS], seasons };
}

export function parseHsClassYearJobParams(raw: Partial<HsClassYearJobParams> | null | undefined): HsClassYearJobParams {
  const defaults = defaultHsClassYearJobParams();
  const formats = (raw?.formats ?? defaults.formats).filter((f): f is DebateFormat =>
    HS_CLASS_YEAR_FORMATS.includes(f as DebateFormat),
  );
  const seasons = [...new Set((raw?.seasons ?? defaults.seasons).filter((y) => Number.isInteger(y)))].sort(
    (a, b) => b - a,
  );
  if (formats.length === 0) throw new Error("Select at least one rankings format.");
  if (seasons.length === 0) throw new Error("Select at least one season.");
  return { formats, seasons };
}

async function fetchExtinctionFile(kind: string, file: string): Promise<SavedExtinctionFile> {
  const res = await fetch(`${EXTINCTION_BASE_URL}/${kind}/${file}`, { headers: { Accept: "application/json" } });
  if (res.status === 403 || res.status === 404) return { status: res.status, body: "" };
  if (!res.ok) throw new Error(`Ratings source returned ${res.status} for ${kind}/${file}`);
  const body = await res.text();
  JSON.parse(body);
  return { status: 200, body };
}

async function loadPastFile(
  db: Database,
  kind: string,
  file: string,
  year: number,
): Promise<SavedExtinctionFile> {
  const current = currentRankingSeasonYear();
  if (year < current) {
    const saved = await readSavedExtinctionFile(db, kind, file);
    if (saved) return saved;
  }
  const fetched = await fetchExtinctionFile(kind, file);
  if (year < current) {
    await saveExtinctionFile(db, kind, file, fetched).catch(() => undefined);
  }
  return fetched;
}

async function loadSeasonEntries(db: Database, format: DebateFormat, year: number) {
  const season = extinctionSeasonCode(year);
  const file = extinctionFileName(format, season);
  const [teams, bids] = await Promise.all([
    loadPastFile(db, "teams", file, year),
    loadPastFile(db, "bids", file, year),
  ]);
  if (teams.status !== 200) return null;
  const data = combineDebateData(
    format,
    season,
    JSON.parse(teams.body) as RatingsResponse,
    bids.status === 200 ? (JSON.parse(bids.body) as BidsResponse) : null,
  );
  return extinctionEntries(data);
}

async function ensureSyncRow(db: Database): Promise<SyncRow> {
  await ensureTables(db);
  const rows = (await db.all(sql`SELECT * FROM hs_class_year_sync WHERE id = ${SYNC_ID}`)) as SyncRow[];
  if (rows[0]) return rows[0];
  const params = defaultHsClassYearJobParams();
  await db.run(sql`
    INSERT INTO hs_class_year_sync (id, formats, seasons, status)
    VALUES (${SYNC_ID}, ${JSON.stringify(params.formats)}, ${JSON.stringify(params.seasons)}, 'idle')
  `);
  return ((await db.all(sql`SELECT * FROM hs_class_year_sync WHERE id = ${SYNC_ID}`)) as SyncRow[])[0]!;
}

async function patchSync(
  db: Database,
  patch: {
    paused?: number;
    formats?: string;
    seasons?: string;
    unit_index?: number;
    last_run_at?: number | null;
    last_error?: string | null;
    last_message?: string | null;
    started_at?: number | null;
    finished_at?: number | null;
    status?: string;
    guesses_written?: number;
  },
): Promise<void> {
  await ensureSyncRow(db);
  const current = await ensureSyncRow(db);
  await db.run(sql`
    UPDATE hs_class_year_sync SET
      paused = ${patch.paused ?? current.paused},
      formats = ${patch.formats ?? current.formats},
      seasons = ${patch.seasons ?? current.seasons},
      unit_index = ${patch.unit_index ?? current.unit_index},
      last_run_at = ${patch.last_run_at === undefined ? current.last_run_at : patch.last_run_at},
      last_error = ${patch.last_error === undefined ? current.last_error : patch.last_error},
      last_message = ${patch.last_message === undefined ? current.last_message : patch.last_message},
      started_at = ${patch.started_at === undefined ? current.started_at : patch.started_at},
      finished_at = ${patch.finished_at === undefined ? current.finished_at : patch.finished_at},
      status = ${patch.status ?? current.status},
      guesses_written = ${patch.guesses_written ?? current.guesses_written}
    WHERE id = ${SYNC_ID}
  `);
}

function workUnits(params: HsClassYearJobParams): Array<{ format: DebateFormat; season: number }> {
  const units: Array<{ format: DebateFormat; season: number }> = [];
  for (const season of params.seasons) {
    for (const format of params.formats) units.push({ format, season });
  }
  return units;
}

export async function configureHsClassYearSync(
  db: Database,
  raw: Partial<HsClassYearJobParams> = {},
): Promise<HsClassYearSyncStatus> {
  const params = parseHsClassYearJobParams(raw);
  await ensureTables(db);
  await db.run(sql`DELETE FROM hs_class_year_units`);
  const units = workUnits(params);
  for (let i = 0; i < units.length; i++) {
    const unit = units[i]!;
    await db.run(sql`
      INSERT INTO hs_class_year_units (format, season, position, status)
      VALUES (${unit.format}, ${unit.season}, ${i}, 'pending')
    `);
  }
  await patchSync(db, {
    formats: JSON.stringify(params.formats),
    seasons: JSON.stringify(params.seasons),
    unit_index: 0,
    paused: 0,
    status: "ready",
    last_error: null,
    last_message: `Configured ${units.length} format×season units`,
    finished_at: null,
    guesses_written: 0,
  });
  return getHsClassYearSyncStatus(db);
}

export interface HsClassYearSyncStatus {
  paused: boolean;
  status: string;
  params: HsClassYearJobParams;
  unitIndex: number;
  unitsTotal: number;
  unitsDone: number;
  current: { format: string; season: number; status: string; appearances: number; error: string | null } | null;
  lastRunAt: number | null;
  lastError: string | null;
  lastMessage: string | null;
  startedAt: number | null;
  finishedAt: number | null;
  done: boolean;
  guessesWritten: number;
}

export async function getHsClassYearSyncStatus(db: Database): Promise<HsClassYearSyncStatus> {
  const sync = await ensureSyncRow(db);
  const units = (await db.all(sql`SELECT * FROM hs_class_year_units ORDER BY position`)) as UnitRow[];
  const params: HsClassYearJobParams = {
    formats: parseJsonArray<DebateFormat>(sync.formats, HS_CLASS_YEAR_FORMATS),
    seasons: parseJsonArray<number>(sync.seasons, defaultHsClassYearJobParams().seasons),
  };
  const unitsDone = units.filter((u) => u.status === "done" || u.status === "error").length;
  const currentUnit = units.find((u) => u.status === "pending" || u.status === "running") ?? null;
  const done = units.length > 0 && unitsDone >= units.length && sync.status === "finished";
  return {
    paused: sync.paused === 1,
    status: sync.status,
    params,
    unitIndex: sync.unit_index,
    unitsTotal: units.length,
    unitsDone,
    current: currentUnit
      ? {
          format: currentUnit.format,
          season: currentUnit.season,
          status: currentUnit.status,
          appearances: currentUnit.appearances,
          error: currentUnit.error,
        }
      : null,
    lastRunAt: sync.last_run_at,
    lastError: sync.last_error,
    lastMessage: sync.last_message,
    startedAt: sync.started_at,
    finishedAt: sync.finished_at,
    done,
    guessesWritten: sync.guesses_written,
  };
}

async function saveAppearances(db: Database, rows: HsClassYearAppearance[]): Promise<number> {
  let written = 0;
  for (const row of rows) {
    const schoolKey = schoolSeasonKey(row.school);
    const debaterKey = hsClassYearStorageKey(row.school, row.debater);
    await db.run(sql`
      INSERT OR REPLACE INTO hs_class_year_appearances
        (school_key, debater_key, season, format, school, debater, full_name_match)
      VALUES (
        ${schoolKey},
        ${debaterKey},
        ${row.year},
        ${row.format},
        ${row.school},
        ${row.debater},
        ${row.fullNameMatch ? 1 : 0}
      )
    `);
    written += 1;
  }
  return written;
}

/**
 * After every format×season unit is scanned, fold appearances for the newest
 * season's debaters into `hs_class_years`.
 */
export async function finalizeHsClassYearGuesses(db: Database, currentSeasonYear = currentRankingSeasonYear()): Promise<number> {
  await ensureTables(db);
  const currentRows = (await db.all(sql`
    SELECT school, debater, full_name_match FROM hs_class_year_appearances WHERE season = ${currentSeasonYear}
  `)) as Array<{ school: string; debater: string; full_name_match: number }>;

  const unique = new Map<string, { school: string; debater: string }>();
  for (const row of currentRows) {
    const id = hsClassYearStorageKey(row.school, row.debater);
    const prev = unique.get(id);
    if (!prev || (row.debater.includes(" ") && !prev.debater.includes(" "))) {
      unique.set(id, { school: row.school, debater: row.debater });
    }
  }

  let written = 0;
  for (const [id, { school, debater }] of unique) {
    const schoolKey = schoolSeasonKey(school);
    const last = (debater.trim().split(/\s+/).at(-1) ?? "").toLowerCase();
    // Include surname-only rows from earlier seasons (`school|last`) plus the
    // full-name key, so a first-year "Smith" still counts toward "Alex Smith".
    const history = (await db.all(sql`
      SELECT season, debater, full_name_match, debater_key FROM hs_class_year_appearances
      WHERE school_key = ${schoolKey}
        AND (debater_key = ${id} OR debater_key = ${`${schoolKey}|${last}`})
      ORDER BY season
    `)) as Array<{ season: number; debater: string; full_name_match: number; debater_key: string }>;

    const appearances: HsClassYearAppearance[] = history
      .filter((h) => sameHsDebater(h.debater, debater) || h.debater.toLowerCase() === last || h.debater_key === id)
      .map((h) => ({
        year: h.season,
        school,
        debater: h.debater.includes(" ") ? h.debater : debater,
        format: "",
        fullNameMatch: h.full_name_match === 1,
      }));
    const [guess] = guessesFromAppearances([debater], school, appearances, currentSeasonYear);
    if (!guess) continue;

    await db.run(sql`
      INSERT OR REPLACE INTO hs_class_years
        (id, school_key, school, debater, abbrev, class_year, grad_year, first_year, last_year,
         seasons_json, source, confidence, current_season, updated_at)
      VALUES (
        ${id},
        ${schoolKey},
        ${school},
        ${guess.debater},
        ${guess.abbrev},
        ${guess.classYear},
        ${guess.gradYear},
        ${guess.firstYear},
        ${guess.lastYear},
        ${JSON.stringify(guess.seasons)},
        ${guess.source},
        ${guess.confidence},
        ${currentSeasonYear},
        ${Math.floor(Date.now() / 1000)}
      )
    `);
    written += 1;
  }
  return written;
}

export interface HsClassYearBatchResult {
  action: string;
  label: string | null;
  message: string;
  done: boolean;
  error: string | null;
  appearances: number;
  unitsDone: number;
  unitsTotal: number;
  guessesWritten: number;
}

export async function runHsClassYearSyncBatch(db: Database): Promise<HsClassYearBatchResult> {
  const sync = await ensureSyncRow(db);
  if (sync.paused === 1) {
    return {
      action: "paused",
      label: null,
      message: "Paused",
      done: false,
      error: null,
      appearances: 0,
      unitsDone: 0,
      unitsTotal: 0,
      guessesWritten: sync.guesses_written,
    };
  }

  const units = (await db.all(sql`SELECT * FROM hs_class_year_units ORDER BY position`)) as UnitRow[];
  if (units.length === 0) {
    return {
      action: "idle",
      label: null,
      message: "Configure the job before running batches.",
      done: true,
      error: null,
      appearances: 0,
      unitsDone: 0,
      unitsTotal: 0,
      guessesWritten: sync.guesses_written,
    };
  }

  const next = units.find((u) => u.status === "pending");
  if (!next) {
    const guessesWritten = await finalizeHsClassYearGuesses(db);
    await patchSync(db, {
      status: "finished",
      finished_at: Math.floor(Date.now() / 1000),
      last_message: `Finished: ${guessesWritten} class-year guesses`,
      last_run_at: Math.floor(Date.now() / 1000),
      guesses_written: guessesWritten,
      last_error: null,
    });
    return {
      action: "finished",
      label: null,
      message: `Finished: wrote ${guessesWritten} class-year guesses`,
      done: true,
      error: null,
      appearances: 0,
      unitsDone: units.length,
      unitsTotal: units.length,
      guessesWritten,
    };
  }

  const now = Math.floor(Date.now() / 1000);
  if (!sync.started_at) {
    await patchSync(db, { started_at: now, status: "running", last_error: null });
  } else {
    await patchSync(db, { status: "running", last_run_at: now });
  }

  const label = `${next.format} ${next.season - 1}-${String(next.season % 100).padStart(2, "0")}`;
  try {
    await db.run(sql`
      UPDATE hs_class_year_units SET status = 'running', error = NULL
      WHERE format = ${next.format} AND season = ${next.season}
    `);
    const entries = await loadSeasonEntries(db, next.format as DebateFormat, next.season);
    const rows = entries ? appearancesFromSeasonEntries(next.season, next.format, entries) : [];
    const appearances = await saveAppearances(db, rows);
    await db.run(sql`
      UPDATE hs_class_year_units SET status = 'done', appearances = ${appearances}, error = NULL
      WHERE format = ${next.format} AND season = ${next.season}
    `);
    const remaining = (await db.all(sql`SELECT status FROM hs_class_year_units`)) as Array<{ status: string }>;
    const unitsDone = remaining.filter((u) => u.status === "done" || u.status === "error").length;
    await patchSync(db, {
      unit_index: next.position + 1,
      last_message: `${label}: ${appearances} appearances`,
      last_run_at: now,
      last_error: null,
    });
    return {
      action: "scanned",
      label,
      message: `${label}: ${appearances} appearances`,
      done: false,
      error: null,
      appearances,
      unitsDone,
      unitsTotal: units.length,
      guessesWritten: sync.guesses_written,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.run(sql`
      UPDATE hs_class_year_units SET status = 'error', error = ${message}
      WHERE format = ${next.format} AND season = ${next.season}
    `);
    await patchSync(db, { last_error: message, last_message: `${label} failed`, last_run_at: now, status: "error" });
    return {
      action: "error",
      label,
      message: `${label} failed: ${message}`,
      done: false,
      error: message,
      appearances: 0,
      unitsDone: units.filter((u) => u.status === "done").length,
      unitsTotal: units.length,
      guessesWritten: sync.guesses_written,
    };
  }
}

export async function setHsClassYearSyncPaused(db: Database, paused: boolean): Promise<void> {
  await patchSync(db, { paused: paused ? 1 : 0, status: paused ? "paused" : "ready" });
}

export async function resetHsClassYearSync(
  db: Database,
  options: { clearResults?: boolean } = {},
): Promise<HsClassYearSyncStatus> {
  if (options.clearResults) {
    await ensureTables(db);
    await db.run(sql`DELETE FROM hs_class_year_appearances`);
    await db.run(sql`DELETE FROM hs_class_years`);
  }
  const sync = await ensureSyncRow(db);
  return configureHsClassYearSync(db, {
    formats: parseJsonArray(sync.formats, HS_CLASS_YEAR_FORMATS),
    seasons: parseJsonArray(sync.seasons, defaultHsClassYearJobParams().seasons),
  });
}

/** Stored guesses for one school (by handle or display name). */
export async function listHsClassYearsForSchool(
  db: Database,
  school: string,
): Promise<HsClassYearGuess[]> {
  await ensureTables(db);
  const schoolKey = schoolSeasonKey(school);
  const rows = (await db.all(sql`
    SELECT school, debater, abbrev, class_year, grad_year, first_year, last_year,
           seasons_json, source, confidence
    FROM hs_class_years WHERE school_key = ${schoolKey}
  `)) as Array<{
    school: string;
    debater: string;
    abbrev: string | null;
    class_year: string | null;
    grad_year: number | null;
    first_year: number | null;
    last_year: number | null;
    seasons_json: string;
    source: string;
    confidence: string;
  }>;

  return rows.map((row) => ({
    debater: row.debater,
    school: row.school,
    classYear: (row.class_year as HsClassYearGuess["classYear"]) ?? null,
    abbrev: (row.abbrev as HsClassYearGuess["abbrev"]) ?? null,
    gradYear: row.grad_year,
    seasons: parseJsonArray<number>(row.seasons_json, []),
    firstYear: row.first_year,
    lastYear: row.last_year,
    source: row.source as HsClassYearGuess["source"],
    confidence: row.confidence as HsClassYearGuess["confidence"],
  }));
}

/**
 * Live inference for a few named debaters at one school: scan the requested
 * seasons × formats (defaults: current + 3 prior). Used when D1 has no row yet.
 */
export async function computeHsClassYearsLive(
  db: Database,
  school: string,
  debaters: readonly string[],
  options: { seasons?: number[]; formats?: DebateFormat[] } = {},
): Promise<HsClassYearGuess[]> {
  if (debaters.length === 0) return [];
  const current = currentRankingSeasonYear();
  const seasons =
    options.seasons ??
    Array.from({ length: 4 }, (_, i) => current - i).filter((y) => y >= EXTINCTION_FIRST_SEASON_YEAR);
  const formats = options.formats ?? HS_CLASS_YEAR_FORMATS;
  const byYear = new Map<number, NonNullable<Awaited<ReturnType<typeof loadSeasonEntries>>>>();

  for (const year of seasons) {
    const merged: NonNullable<Awaited<ReturnType<typeof loadSeasonEntries>>> = [];
    for (const format of formats) {
      try {
        const entries = await loadSeasonEntries(db, format, year);
        if (entries) merged.push(...entries);
      } catch {
        // Missing season/format is fine.
      }
    }
    if (merged.length) byYear.set(year, merged);
  }

  const appearances = collectHsClassYearAppearances(byYear, debaters, { school });
  return guessesFromAppearances(debaters, school, appearances, current);
}

function emptyGuess(debater: string, school: string): HsClassYearGuess {
  return {
    debater,
    school,
    classYear: null,
    abbrev: null,
    gradYear: null,
    seasons: [],
    firstYear: null,
    lastYear: null,
    source: "extinction-seasons",
    confidence: "low",
  };
}

function pickGuess(guesses: readonly HsClassYearGuess[], debater: string): HsClassYearGuess | null {
  return (
    guesses.find((g) => sameHsDebater(g.debater, debater) || g.debater.toLowerCase() === debater.toLowerCase()) ?? null
  );
}

/** Resolve guesses for named debaters: D1 first, then optional live fill. */
export async function resolveHsClassYears(
  db: Database,
  school: string,
  debaters: readonly string[],
  options: { live?: boolean } = {},
): Promise<HsClassYearGuess[]> {
  const stored = await listHsClassYearsForSchool(db, school);
  const found: HsClassYearGuess[] = [];
  const missing: string[] = [];
  for (const debater of debaters) {
    const hit = pickGuess(stored, debater);
    if (hit) found.push({ ...hit, debater });
    else missing.push(debater);
  }
  if (missing.length === 0 || options.live === false) {
    return debaters.map((d) => pickGuess(found, d) ?? emptyGuess(d, school));
  }
  const live = await computeHsClassYearsLive(db, school, missing);
  const combined = [...found, ...live];
  return debaters.map((d) => pickGuess(combined, d) ?? emptyGuess(d, school));
}

// Re-export for tests that want entry names without a deep import.
export { entryDebaterNames };
