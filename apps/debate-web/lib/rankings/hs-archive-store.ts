/**
 * High school policy tournament archive (the3nr, 1982-83 to 2014-15) in D1.
 *
 * Two tables: `hs_archive_tournaments` (one row per tournament division) and
 * `hs_archive_entries` (one row per team per tournament: prelim record, elim
 * finish, speaker awards). Both are created on first use. Seed with
 * `bun run db:seed:rankings` from a local
 * `packages/rankings/debate-rankings/data/hs-tournament-archive.json` (gitignored)
 * cleaned by `normalizeHsArchive`. A seed marker in `rankings_json_seeds`
 * (id {@link HS_ARCHIVE_SEED_ID}) records the version. Runtime reads D1 only.
 *
 * @module lib/rankings/hs-archive-store
 */

import { sql } from "drizzle-orm";
import {
  normalizeHsArchive,
  type HsArchiveSpeaker,
  type RawHsArchiveTournament,
} from "@debate-ai/rankings/src/history/hs-tournament-archive";
import type { getDBFromContext } from "@/lib/database/context";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import {
  buildHsArchiveSeedStatements,
  HS_ARCHIVE_DDL,
  HS_ARCHIVE_SEED_ID,
  HS_ARCHIVE_SEED_VERSION,
} from "./hs-archive-seed-sql";

export { buildHsArchiveSeedStatements, HS_ARCHIVE_DDL, HS_ARCHIVE_SEED_ID, HS_ARCHIVE_SEED_VERSION };

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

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

/** Replaces the archive tables from a raw tournament list. */
export async function seedHsArchive(
  db: Database,
  raw: readonly RawHsArchiveTournament[],
): Promise<{ tournaments: number; entries: number }> {
  await ensureTables(db);
  const archive = normalizeHsArchive(raw);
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

/** Seeds the archive once per version when `raw` is provided; otherwise a no-op. */
export async function ensureHsArchiveSeeded(
  db: Database,
  raw?: readonly RawHsArchiveTournament[],
): Promise<{ seeded: boolean }> {
  if (!raw) return { seeded: false };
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
