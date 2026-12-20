/**
 * High school policy tournament archive (the3nr, 1982-83 to 2014-15) in D1.
 *
 * Two tables: `hs_archive_tournaments` (one row per tournament division) and
 * `hs_archive_entries` (one row per team per tournament: prelim record, elim
 * finish, speaker awards). Both are created on first use and filled from the
 * committed file `packages/rankings/debate-rankings/data/hs-tournament-archive.json`,
 * cleaned by `normalizeHsArchive`. Production reads the file through the
 * ASSETS binding (`/_data/hs-tournament-archive.json`, see vite.config.ts) so
 * the 1.7 MB file is never compiled into the Worker. A seed marker in
 * `rankings_json_seeds` (id {@link HS_ARCHIVE_SEED_ID}) records the version,
 * so bumping {@link HS_ARCHIVE_SEED_VERSION} after changing the cleaner
 * re-seeds on the next request.
 *
 * @module lib/rankings/hs-archive-store
 */

import { sql } from "drizzle-orm";
import {
  normalizeHsArchive,
  type HsArchiveEntry,
  type HsArchiveSpeaker,
  type HsArchiveTournament,
  type RawHsArchiveTournament,
} from "@debate-ai/rankings/src/history/hs-tournament-archive";
import type { getDBFromContext } from "@/lib/database/context";
import { getCloudflareContext } from "@/lib/database/context";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { sqlText } from "./rankings-seed-sql";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

/** Where the build publishes the archive among the static assets. */
export const HS_ARCHIVE_SEED_ASSET_PATH = "/_data/hs-tournament-archive.json";

/** `rankings_json_seeds` row that records which archive version D1 holds. */
export const HS_ARCHIVE_SEED_ID = "hs-tournament-archive";

/** Bump when the cleaner changes, so D1 re-seeds once. */
export const HS_ARCHIVE_SEED_VERSION = "v1";

const MAX_STATEMENT_BYTES = 90_000;
const MAX_ROWS_PER_STATEMENT = 400;

export const HS_ARCHIVE_DDL = [
  `CREATE TABLE IF NOT EXISTS "hs_archive_tournaments" (
  "id" text PRIMARY KEY NOT NULL,
  "year" integer NOT NULL,
  "division" text NOT NULL,
  "name" text NOT NULL,
  "rounds" integer,
  "teams" integer DEFAULT 0 NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS "hs_archive_entries" (
  "tournament_id" text NOT NULL,
  "position" integer NOT NULL,
  "year" integer NOT NULL,
  "division" text NOT NULL,
  "tournament" text NOT NULL,
  "school" text NOT NULL,
  "school_key" text NOT NULL,
  "code" text,
  "debaters" text,
  "handle" text,
  "wins" integer,
  "losses" integer,
  "points" real,
  "seed" integer,
  "elim" text,
  "speakers" text DEFAULT '[]' NOT NULL,
  PRIMARY KEY ("tournament_id", "position")
)`,
  `CREATE INDEX IF NOT EXISTS "idx_hs_archive_entries_handle" ON "hs_archive_entries" ("handle")`,
  `CREATE INDEX IF NOT EXISTS "idx_hs_archive_entries_school" ON "hs_archive_entries" ("school_key", "year")`,
  `CREATE INDEX IF NOT EXISTS "idx_hs_archive_entries_year" ON "hs_archive_entries" ("year")`,
  `CREATE TABLE IF NOT EXISTS "rankings_json_seeds" (
  "id" text PRIMARY KEY NOT NULL,
  "hash" text DEFAULT '' NOT NULL,
  "row_count" integer DEFAULT 0 NOT NULL,
  "seeded_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
];

const SCHEMA_GUARD = "hs-archive-tables";

function ensureTables(db: Database): Promise<void> {
  return ensureSchemaOnce(SCHEMA_GUARD, async () => {
    await createMissingSchemaObjects(db, HS_ARCHIVE_DDL);
  });
}

/** Forgets the schema guard and seed latch, for tests that open a fresh database. */
export function resetHsArchiveForTests(): void {
  forgetSchemaGuard(SCHEMA_GUARD);
  ensureInFlight = null;
}

const int = (value: number | null) => (value == null || !Number.isFinite(value) ? "NULL" : String(Math.trunc(value)));
const real = (value: number | null) => (value == null || !Number.isFinite(value) ? "NULL" : String(value));
const text = (value: string | null) => (value == null ? "NULL" : sqlText(value));
const bytes = (value: string) => new TextEncoder().encode(value).length;

function inserts(table: string, columns: readonly string[], rows: readonly string[]): string[] {
  const head = `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(", ")}) VALUES\n`;
  const statements: string[] = [];
  let group: string[] = [];
  let size = bytes(head);
  for (const row of rows) {
    const rowSize = bytes(row) + 2;
    if (group.length > 0 && (group.length >= MAX_ROWS_PER_STATEMENT || size + rowSize > MAX_STATEMENT_BYTES)) {
      statements.push(head + group.join(",\n"));
      group = [];
      size = bytes(head);
    }
    group.push(row);
    size += rowSize;
  }
  if (group.length > 0) statements.push(head + group.join(",\n"));
  return statements;
}

/** Statements that replace both archive tables with `archive` and record the seed version. */
export function buildHsArchiveSeedStatements(archive: {
  tournaments: readonly HsArchiveTournament[];
  entries: readonly HsArchiveEntry[];
}): string[] {
  if (archive.tournaments.length === 0 || archive.entries.length === 0) {
    throw new Error("hs archive: nothing to seed; refusing to clear the archive tables");
  }
  const tournamentRows = archive.tournaments.map(
    (t) => `(${text(t.id)}, ${int(t.year)}, ${text(t.division)}, ${text(t.name)}, ${int(t.rounds)}, ${int(t.teams)})`,
  );
  const entryRows = archive.entries.map((e) =>
    [
      text(e.tournamentId),
      int(e.position),
      int(e.year),
      text(e.division),
      text(e.tournament),
      text(e.school),
      text(e.schoolKey),
      text(e.code),
      text(e.debaters),
      text(e.handle),
      int(e.wins),
      int(e.losses),
      real(e.points),
      int(e.seed),
      text(e.elim),
      text(JSON.stringify(e.speakers)),
    ].join(", "),
  );
  return [
    `DELETE FROM "hs_archive_entries"`,
    `DELETE FROM "hs_archive_tournaments"`,
    ...inserts("hs_archive_tournaments", ["id", "year", "division", "name", "rounds", "teams"], tournamentRows),
    ...inserts(
      "hs_archive_entries",
      [
        "tournament_id",
        "position",
        "year",
        "division",
        "tournament",
        "school",
        "school_key",
        "code",
        "debaters",
        "handle",
        "wins",
        "losses",
        "points",
        "seed",
        "elim",
        "speakers",
      ],
      entryRows.map((row) => `(${row})`),
    ),
    `INSERT INTO "rankings_json_seeds" ("id", "hash", "row_count", "seeded_at")
     VALUES (${sqlText(HS_ARCHIVE_SEED_ID)}, ${sqlText(HS_ARCHIVE_SEED_VERSION)}, ${archive.entries.length}, unixepoch())
     ON CONFLICT ("id") DO UPDATE SET "hash" = excluded."hash", "row_count" = excluded."row_count", "seeded_at" = excluded."seeded_at"`,
  ];
}

interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

async function loadRawArchive(): Promise<RawHsArchiveTournament[]> {
  let rows: unknown;
  if (import.meta.env.PROD) {
    const assets = getCloudflareContext()?.env?.ASSETS as AssetsFetcher | undefined;
    if (!assets) throw new Error("no ASSETS binding in this context");
    const response = await assets.fetch(new Request(new URL(HS_ARCHIVE_SEED_ASSET_PATH, "https://assets.invalid")));
    if (!response.ok) throw new Error(`${HS_ARCHIVE_SEED_ASSET_PATH} answered ${response.status}`);
    rows = await response.json();
  } else {
    const module = await import("@debate-ai/rankings/data/hs-tournament-archive.json");
    rows = (module as { default?: unknown }).default ?? module;
  }
  if (!Array.isArray(rows)) throw new Error("hs archive seed is not an array");
  return rows as RawHsArchiveTournament[];
}

/** Replaces the archive tables from the committed file. */
export async function seedHsArchive(
  db: Database,
  raw?: readonly RawHsArchiveTournament[],
): Promise<{ tournaments: number; entries: number }> {
  await ensureTables(db);
  const archive = normalizeHsArchive(raw ?? (await loadRawArchive()));
  const runner = db as unknown as { run(query: ReturnType<typeof sql.raw>): Promise<unknown> };
  for (const statement of buildHsArchiveSeedStatements(archive)) {
    await runner.run(sql.raw(statement));
  }
  return { tournaments: archive.tournaments.length, entries: archive.entries.length };
}

/** The seed version D1 holds, or `null` before the first seed. */
export async function hsArchiveSeedVersion(db: Database): Promise<string | null> {
  await ensureTables(db);
  const rows = (await db.all(
    sql`SELECT hash FROM rankings_json_seeds WHERE id = ${HS_ARCHIVE_SEED_ID}`,
  )) as Array<{ hash: string }>;
  return rows[0]?.hash ?? null;
}

let ensureInFlight: Promise<{ seeded: boolean }> | null = null;

/** Seeds the archive once per version; concurrent callers share one seed. */
export async function ensureHsArchiveSeeded(
  db: Database,
  raw?: readonly RawHsArchiveTournament[],
): Promise<{ seeded: boolean }> {
  if (ensureInFlight) return ensureInFlight;
  ensureInFlight = (async () => {
    if ((await hsArchiveSeedVersion(db)) === HS_ARCHIVE_SEED_VERSION) return { seeded: false };
    await seedHsArchive(db, raw);
    return { seeded: true };
  })().finally(() => {
    ensureInFlight = null;
  });
  return ensureInFlight;
}

/** One stored team line, as the API returns it. */
export interface HsArchiveLine {
  tournamentId: string;
  year: number;
  division: string;
  tournament: string;
  school: string;
  schoolKey: string;
  code: string | null;
  debaters: string | null;
  handle: string | null;
  wins: number | null;
  losses: number | null;
  seed: number | null;
  teams: number;
  elim: string | null;
  speakers: HsArchiveSpeaker[];
}

interface EntryRow {
  tournament_id: string;
  year: number;
  division: string;
  tournament: string;
  school: string;
  school_key: string;
  code: string | null;
  debaters: string | null;
  handle: string | null;
  wins: number | null;
  losses: number | null;
  seed: number | null;
  teams: number | null;
  elim: string | null;
  speakers: string | null;
}

function parseSpeakers(value: string | null): HsArchiveSpeaker[] {
  try {
    const parsed = JSON.parse(value ?? "[]");
    return Array.isArray(parsed) ? (parsed as HsArchiveSpeaker[]) : [];
  } catch {
    return [];
  }
}

const num = (value: unknown) => (value == null ? null : Number(value));

function toLine(row: EntryRow): HsArchiveLine {
  return {
    tournamentId: row.tournament_id,
    year: Number(row.year),
    division: row.division,
    tournament: row.tournament,
    school: row.school,
    schoolKey: row.school_key,
    code: row.code,
    debaters: row.debaters,
    handle: row.handle,
    wins: num(row.wins),
    losses: num(row.losses),
    seed: num(row.seed),
    teams: Number(row.teams ?? 0),
    elim: row.elim,
    speakers: parseSpeakers(row.speakers),
  };
}

const ENTRY_COLUMNS = sql.raw(`e.tournament_id, e.year, e.division, e.tournament, e.school, e.school_key, e.code,
  e.debaters, e.handle, e.wins, e.losses, e.seed, t.teams, e.elim, e.speakers`);

/**
 * `handle` plus the same handle with its last one to four words sorted:
 * archive handles list last names alphabetically, while a team page's
 * handle keeps the rankings' order (`westminster-kong-cotter`).
 */
export function hsArchiveHandleVariants(handle: string): string[] {
  const words = handle.split("-").filter(Boolean);
  const variants = new Set([handle]);
  for (let tail = 2; tail <= 4 && tail < words.length; tail += 1) {
    variants.add([...words.slice(0, -tail), ...words.slice(-tail).sort()].join("-"));
  }
  return [...variants];
}

/** Every line of one team (`@handle`, names in any order), newest season first. */
export async function readHsArchiveTeam(db: Database, handle: string): Promise<HsArchiveLine[]> {
  await ensureTables(db);
  const handles = sql.join(
    hsArchiveHandleVariants(handle).map((variant) => sql`${variant}`),
    sql`, `,
  );
  const rows = (await db.all(
    sql`SELECT ${ENTRY_COLUMNS} FROM hs_archive_entries e
        JOIN hs_archive_tournaments t ON t.id = e.tournament_id
        WHERE e.handle IN (${handles})
        ORDER BY e.year DESC, e.tournament, e.division`,
  )) as EntryRow[];
  return rows.map(toLine);
}

/** Every line of one school (`schoolHandle`), newest season first. */
export async function readHsArchiveSchool(db: Database, schoolKey: string): Promise<HsArchiveLine[]> {
  await ensureTables(db);
  const rows = (await db.all(
    sql`SELECT ${ENTRY_COLUMNS} FROM hs_archive_entries e
        JOIN hs_archive_tournaments t ON t.id = e.tournament_id
        WHERE e.school_key = ${schoolKey}
        ORDER BY e.year DESC, e.tournament, e.division, e.position`,
  )) as EntryRow[];
  return rows.map(toLine);
}

/** Every line of one season (ending year), by tournament. */
export async function readHsArchiveSeason(db: Database, year: number): Promise<HsArchiveLine[]> {
  await ensureTables(db);
  const rows = (await db.all(
    sql`SELECT ${ENTRY_COLUMNS} FROM hs_archive_entries e
        JOIN hs_archive_tournaments t ON t.id = e.tournament_id
        WHERE e.year = ${year}
        ORDER BY e.school_key, e.handle, e.tournament`,
  )) as EntryRow[];
  return rows.map(toLine);
}

/** One school in the archive, for the school search. */
export interface HsArchiveSchool {
  key: string;
  name: string;
  firstYear: number;
  lastYear: number;
  teams: number;
  entries: number;
}

/** Every school the archive names, most entries first. */
export async function readHsArchiveSchools(db: Database): Promise<HsArchiveSchool[]> {
  await ensureTables(db);
  const rows = (await db.all(
    sql`SELECT school_key, MIN(school) AS name, MIN(year) AS first_year, MAX(year) AS last_year,
               COUNT(DISTINCT handle) AS teams, COUNT(*) AS entries
        FROM hs_archive_entries GROUP BY school_key ORDER BY entries DESC, school_key`,
  )) as Array<{ school_key: string; name: string; first_year: number; last_year: number; teams: number; entries: number }>;
  return rows.map((row) => ({
    key: row.school_key,
    name: row.name,
    firstYear: Number(row.first_year),
    lastYear: Number(row.last_year),
    teams: Number(row.teams),
    entries: Number(row.entries),
  }));
}

/** Seasons (ending years) the archive covers, newest first. */
export async function readHsArchiveSeasons(db: Database): Promise<number[]> {
  await ensureTables(db);
  const rows = (await db.all(
    sql`SELECT DISTINCT year FROM hs_archive_tournaments ORDER BY year DESC`,
  )) as Array<{ year: number }>;
  return rows.map((row) => Number(row.year));
}
