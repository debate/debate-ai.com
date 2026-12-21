/**
 * Reads the rankings catalog tables seeded from `packages/rankings/debate-rankings/data`
 * (topics, champions, tournaments, side bias, college participants,
 * head-to-head, season-side-win-rates, Parli Tabroom rounds).
 *
 * Runtime readers use these tables only — there is no JSON response fallback.
 * Seed with `bun run db:seed:rankings` / `db:seed:rankings:d1`. Schema:
 * `packages/rankings/debate-rankings/migrations/0002_rankings_catalog.sql`.
 *
 * @module lib/rankings/rankings-catalog-store
 */

import { sql } from "drizzle-orm";
import type { SideBiasDataset, SideBiasRecord } from "@debate-ai/rankings/src/side-bias";
import type { CollegeParticipant } from "@debate-ai/rankings/src/sync/college-participants";
import type { ParliRoundsSeason } from "@debate-ai/rankings/src/sync/parli-tabroom-rounds";
import type { HeadToHeadSeasonFile, HeadToHeadSeasonIndex } from "@debate-ai/rankings/src/leaderboard/network/headToHeadSeasons";
import type { SeasonSideWinRatesFile } from "@debate-ai/rankings/src/sync/season-side-win-rates";
import type { CollegeResultsRecordsFile } from "@debate-ai/rankings";
import type { getDBFromContext } from "@/lib/database/context";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { RANKINGS_CATALOG_DDL, type TopicSource } from "./rankings-catalog-seed-sql";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

const CREATE_SQL = RANKINGS_CATALOG_DDL.filter((statement) => !statement.includes("rankings_json_seeds"));

function ensureTables(db: Database): Promise<void> {
  return ensureSchemaOnce("rankings-catalog-tables", async () => {
    await createMissingSchemaObjects(db, CREATE_SQL);
  });
}

/** Forgets that the tables exist, for tests that open a fresh database. */
export function resetRankingsCatalogTablesForTests(): void {
  forgetSchemaGuard("rankings-catalog-tables");
}

function parseJson<T>(body: string, label: string): T {
  try {
    return JSON.parse(body) as T;
  } catch (error) {
    throw new Error(`rankings catalog: invalid JSON in ${label}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Championship side-bias dataset, or `null` when nothing was seeded. */
export async function readSideBiasDataset(db: Database): Promise<SideBiasDataset | null> {
  await ensureTables(db);
  const meta = (await db.all(
    sql`SELECT generated_at FROM championship_side_bias_meta WHERE id = 'default' LIMIT 1`,
  )) as { generated_at: string | null }[];
  const rows = (await db.all(
    sql`SELECT format, year, tabroom_id, rounds, aff_wins, elim_rounds, elim_aff_wins FROM championship_side_bias`,
  )) as {
    format: string;
    year: number;
    tabroom_id: number;
    rounds: number;
    aff_wins: number;
    elim_rounds: number;
    elim_aff_wins: number;
  }[];
  if (meta.length === 0 && rows.length === 0) return null;
  const records: SideBiasRecord[] = rows.map((row) => ({
    format: row.format as SideBiasRecord["format"],
    year: row.year,
    tabroomId: row.tabroom_id,
    rounds: row.rounds,
    affWins: row.aff_wins,
    elimRounds: row.elim_rounds,
    elimAffWins: row.elim_aff_wins,
  }));
  return { generatedAt: meta[0]?.generated_at ?? null, records };
}

/** College Debate Results participants, or `null` when unseeded. */
export async function readCollegeParticipants(db: Database): Promise<CollegeParticipant[] | null> {
  await ensureTables(db);
  const rows = (await db.all(
    sql`SELECT code, name, school, first_year, last_year, position FROM college_results_participants ORDER BY position`,
  )) as {
    code: string;
    name: string;
    school: string;
    first_year: number | null;
    last_year: number | null;
    position: number;
  }[];
  if (rows.length === 0) return null;
  return rows.map((row) => ({
    code: row.code,
    name: row.name,
    school: row.school,
    firstYear: row.first_year ?? 0,
    lastYear: row.last_year ?? 0,
  }));
}

/** Topic year rows for one source, newest first. */
export async function readDebateTopicYears(
  db: Database,
  source: TopicSource = "modern",
): Promise<Record<string, unknown>[] | null> {
  await ensureTables(db);
  const rows = (await db.all(
    sql`SELECT year, payload FROM debate_topic_years WHERE source = ${source} ORDER BY year DESC`,
  )) as { year: number; payload: string }[];
  if (rows.length === 0) return null;
  return rows.map((row) => parseJson<Record<string, unknown>>(row.payload, `debate_topic_years/${source}/${row.year}`));
}

/** Every topic source as separate arrays. */
export async function readAllDebateTopics(db: Database): Promise<{
  modern: Record<string, unknown>[];
  legacyLd: Record<string, unknown>[];
  legacyNdt: Record<string, unknown>[];
  legacyPolicy: Record<string, unknown>[];
} | null> {
  await ensureTables(db);
  const rows = (await db.all(
    sql`SELECT year, source, payload FROM debate_topic_years ORDER BY year DESC`,
  )) as { year: number; source: string; payload: string }[];
  if (rows.length === 0) return null;
  const modern: Record<string, unknown>[] = [];
  const legacyLd: Record<string, unknown>[] = [];
  const legacyNdt: Record<string, unknown>[] = [];
  const legacyPolicy: Record<string, unknown>[] = [];
  for (const row of rows) {
    const payload = parseJson<Record<string, unknown>>(row.payload, `debate_topic_years/${row.source}/${row.year}`);
    if (row.source === "modern") modern.push(payload);
    else if (row.source === "legacy-ld") legacyLd.push(payload);
    else if (row.source === "legacy-ndt") legacyNdt.push(payload);
    else if (row.source === "legacy-policy") legacyPolicy.push(payload);
  }
  return { modern, legacyLd, legacyNdt, legacyPolicy };
}

/**
 * Writes one modern season row into `debate_topic_years` (the same table
 * `GET /api/rankings/topics` reads). Used when an admin approves discovered
 * topics — seed JSON under `packages/rankings/debate-rankings/data/` is not updated.
 */
export async function upsertModernDebateTopicYear(
  db: Database,
  year: number,
  payload: Record<string, unknown>,
): Promise<void> {
  if (!Number.isFinite(year)) throw new Error("rankings catalog: topic year must be a number");
  const body = JSON.stringify({ ...payload, year });
  await ensureTables(db);
  await db.run(
    sql`INSERT OR REPLACE INTO debate_topic_years (year, source, payload) VALUES (${year}, 'modern', ${body})`,
  );
}

/** Champion year rows, newest first. */
export async function readDebateChampions(db: Database): Promise<Record<string, unknown>[] | null> {
  await ensureTables(db);
  const rows = (await db.all(
    sql`SELECT year, payload FROM debate_champions ORDER BY year DESC`,
  )) as { year: number; payload: string }[];
  if (rows.length === 0) return null;
  return rows.map((row) => parseJson<Record<string, unknown>>(row.payload, `debate_champions/${row.year}`));
}

/** Tournament names in seed order. */
export async function readDebateTournaments(db: Database): Promise<string[] | null> {
  await ensureTables(db);
  const rows = (await db.all(sql`SELECT name FROM debate_tournaments ORDER BY position`)) as { name: string }[];
  if (rows.length === 0) return null;
  return rows.map((row) => row.name);
}

async function readDataFile(db: Database, kind: string, key: string): Promise<string | null> {
  await ensureTables(db);
  const rows = (await db.all(
    sql`SELECT body FROM rankings_data_files WHERE kind = ${kind} AND key = ${key} LIMIT 1`,
  )) as { body: string }[];
  return rows[0]?.body ?? null;
}

/** Head-to-head season index. */
export async function readHeadToHeadIndex(db: Database): Promise<HeadToHeadSeasonIndex | null> {
  const body = await readDataFile(db, "head-to-head", "index");
  return body ? parseJson<HeadToHeadSeasonIndex>(body, "head-to-head/index") : null;
}

/** One head-to-head season file. */
export async function readHeadToHeadSeason(
  db: Database,
  format: string,
  season: number,
): Promise<HeadToHeadSeasonFile | null> {
  const body = await readDataFile(db, "head-to-head", `${format}/${season}`);
  return body ? parseJson<HeadToHeadSeasonFile>(body, `head-to-head/${format}/${season}`) : null;
}

/** Keys of seeded head-to-head season files (`pf/2025`, …), excluding `index`. */
export async function listHeadToHeadSeasonKeys(db: Database): Promise<string[]> {
  await ensureTables(db);
  const rows = (await db.all(
    sql`SELECT key FROM rankings_data_files WHERE kind = 'head-to-head' AND key != 'index' ORDER BY key`,
  )) as { key: string }[];
  return rows.map((row) => row.key);
}

/** Past-season Aff/Neg/Elim rates file. */
export async function readSeasonSideWinRates(
  db: Database,
  format: string,
  season: number,
): Promise<SeasonSideWinRatesFile | null> {
  const body = await readDataFile(db, "season-side-win-rates", `${format}/${season}`);
  return body ? parseJson<SeasonSideWinRatesFile>(body, `season-side-win-rates/${format}/${season}`) : null;
}

/** College Debate Results top-N records for a season end-year. */
export async function readCollegeResultsRecords(
  db: Database,
  season: number,
): Promise<CollegeResultsRecordsFile | null> {
  const body = await readDataFile(db, "college-results-records", String(season));
  return body ? parseJson<CollegeResultsRecordsFile>(body, `college-results-records/${season}`) : null;
}

/** College Parli season index (`college-parli` / `index`). */
export async function readCollegeParliIndex(
  db: Database,
): Promise<{ seasons: string[]; fetchedAt: string; sourceUrl: string } | null> {
  const body = await readDataFile(db, "college-parli", "index");
  return body ? parseJson(body, "college-parli/index") : null;
}

/** One College Parli season table. */
export async function readCollegeParliSeason(
  db: Database,
  season: string,
): Promise<import("@debate-ai/rankings/src/sync/college-parli-rankings").CollegeParliSeasonRankings | null> {
  const body = await readDataFile(db, "college-parli", season);
  return body ? parseJson(body, `college-parli/${season}`) : null;
}

/** One Parli Tabroom rounds season. */
export async function readParliRoundsSeason(db: Database, season: string): Promise<ParliRoundsSeason | null> {
  await ensureTables(db);
  const seasons = (await db.all(
    sql`SELECT season, circuit_id, fetched_at, results, skipped FROM npdl_tabroom_seasons WHERE season = ${season} LIMIT 1`,
  )) as {
    season: string;
    circuit_id: number;
    fetched_at: string;
    results: string;
    skipped: string;
  }[];
  const meta = seasons[0];
  if (!meta) return null;
  const tournaments = (await db.all(
    sql`SELECT position, payload FROM npdl_tabroom_tournaments WHERE season = ${season} ORDER BY position`,
  )) as { position: number; payload: string }[];
  return {
    season: meta.season,
    circuitId: meta.circuit_id,
    fetchedAt: meta.fetched_at,
    results: meta.results as ParliRoundsSeason["results"],
    tournaments: tournaments.map((row) => parseJson(row.payload, `npdl_tabroom_tournaments/${season}/${row.position}`)),
    skipped: parseJson(meta.skipped, `npdl_tabroom_seasons/${season}/skipped`),
  };
}
