/**
 * SQL that loads the rest of `packages/rankings/debate-rankings/data` into D1
 * (topics, champions, tournaments, side bias, college participants,
 * head-to-head seasons, season-side-win-rates, Parli Tabroom rounds).
 *
 * Pure strings so the CLI seed and tests emit identical statements.
 *
 * @module lib/rankings/rankings-catalog-seed-sql
 */

import type { SideBiasDataset, SideBiasRecord } from "@debate-ai/rankings/src/side-bias";
import type { CollegeParticipant } from "@debate-ai/rankings/src/sync/college-participants";
import type { ParliRoundsSeason } from "@debate-ai/rankings/src/sync/parli-tabroom-rounds";
import {
  DEFAULT_SEED_BATCH,
  D1_STATEMENT_LIMIT_BYTES,
  rankingsJsonHash,
  sqlText,
  type SeedBatchOptions,
} from "./rankings-seed-sql";

export type TopicSource = "modern" | "legacy-ld" | "legacy-ndt" | "legacy-policy";

export const RANKINGS_DATA_FILE_KINDS = [
  "head-to-head",
  "season-side-win-rates",
  "college-results-records",
  "college-parli",
] as const;
export type RankingsDataFileKind = (typeof RANKINGS_DATA_FILE_KINDS)[number];

export interface RankingsCatalogSeedInput {
  sideBias: SideBiasDataset;
  collegeParticipants: readonly CollegeParticipant[];
  debateTopics: readonly Record<string, unknown>[];
  legacyLdTopics: readonly Record<string, unknown>[];
  legacyNdtTopics: readonly Record<string, unknown>[];
  legacyPolicyTopics: readonly Record<string, unknown>[];
  debateChampions: readonly Record<string, unknown>[];
  debateTournaments: readonly string[];
  /** `kind` → `key` → JSON body (already stringified). */
  dataFiles: Record<RankingsDataFileKind, Record<string, string>>;
  /** Season label → Parli rounds season. */
  parliRounds: Record<string, ParliRoundsSeason>;
}

const byteLength = (text: string) => new TextEncoder().encode(text).length;

function sqlInt(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value) ? "NULL" : String(Math.trunc(value));
}

function sqlNullableText(value: string | null | undefined): string {
  return value == null ? "NULL" : sqlText(value);
}

function insertStatements(table: string, columns: readonly string[], rows: readonly string[], options: SeedBatchOptions): string[] {
  if (rows.length === 0) return [];
  const head = `INSERT INTO "${table}" (${columns.map((column) => `"${column}"`).join(", ")}) VALUES\n`;
  const statements: string[] = [];
  let group: string[] = [];
  let bytes = byteLength(head);
  const flush = () => {
    if (group.length > 0) statements.push(`${head}${group.join(",\n")}`);
    group = [];
    bytes = byteLength(head);
  };
  for (const row of rows) {
    const size = byteLength(row) + 2;
    if (group.length > 0 && (group.length >= options.maxRows || bytes + size > options.maxBytes)) flush();
    group.push(row);
    bytes += size;
  }
  flush();
  for (const statement of statements) {
    if (byteLength(statement) > D1_STATEMENT_LIMIT_BYTES) {
      throw new Error(`rankings: a ${table} row makes a statement over D1's ${D1_STATEMENT_LIMIT_BYTES}-byte limit`);
    }
  }
  return statements;
}

/** CREATE TABLE statements matching `0002_rankings_catalog.sql`. */
export const RANKINGS_CATALOG_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS "championship_side_bias" (
  "format" text NOT NULL,
  "year" integer NOT NULL,
  "tabroom_id" integer NOT NULL,
  "rounds" integer NOT NULL,
  "aff_wins" integer NOT NULL,
  "elim_rounds" integer NOT NULL,
  "elim_aff_wins" integer NOT NULL,
  PRIMARY KEY ("format", "year")
)`,
  `CREATE TABLE IF NOT EXISTS "championship_side_bias_meta" (
  "id" text PRIMARY KEY NOT NULL,
  "generated_at" text
)`,
  `CREATE TABLE IF NOT EXISTS "college_results_participants" (
  "code" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "school" text NOT NULL,
  "first_year" integer,
  "last_year" integer,
  "position" integer NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS "debate_topic_years" (
  "year" integer NOT NULL,
  "source" text NOT NULL,
  "payload" text NOT NULL,
  PRIMARY KEY ("year", "source")
)`,
  `CREATE TABLE IF NOT EXISTS "debate_champions" (
  "year" integer PRIMARY KEY NOT NULL,
  "payload" text NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS "debate_tournaments" (
  "position" integer PRIMARY KEY NOT NULL,
  "name" text NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS "rankings_data_files" (
  "kind" text NOT NULL,
  "key" text NOT NULL,
  "body" text NOT NULL,
  PRIMARY KEY ("kind", "key")
)`,
  `CREATE INDEX IF NOT EXISTS "idx_rankings_data_files_kind" ON "rankings_data_files" ("kind")`,
  `CREATE TABLE IF NOT EXISTS "npdl_tabroom_seasons" (
  "season" text PRIMARY KEY NOT NULL,
  "circuit_id" integer NOT NULL,
  "fetched_at" text NOT NULL,
  "results" text NOT NULL,
  "skipped" text NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS "npdl_tabroom_tournaments" (
  "season" text NOT NULL,
  "position" integer NOT NULL,
  "payload" text NOT NULL,
  PRIMARY KEY ("season", "position")
)`,
  `CREATE TABLE IF NOT EXISTS "rankings_json_seeds" (
  "id" text PRIMARY KEY NOT NULL,
  "hash" text DEFAULT '' NOT NULL,
  "row_count" integer DEFAULT 0 NOT NULL,
  "seeded_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
];

function seedMeta(id: string, hash: string, rowCount: number): string {
  return `INSERT INTO "rankings_json_seeds" ("id", "hash", "row_count", "seeded_at") VALUES (${sqlText(id)}, ${sqlText(hash)}, ${rowCount}, unixepoch()) ON CONFLICT ("id") DO UPDATE SET "hash" = excluded."hash", "row_count" = excluded."row_count", "seeded_at" = unixepoch()`;
}

function topicRows(source: TopicSource, rows: readonly Record<string, unknown>[]): string[] {
  return rows.map((row) => {
    const year = Number(row.year);
    if (!Number.isFinite(year)) throw new Error(`rankings: topic row missing year (${source})`);
    return `(${sqlInt(year)}, ${sqlText(source)}, ${sqlText(JSON.stringify(row))})`;
  });
}

/** Side-bias records + meta. */
export function buildSideBiasSeedStatements(dataset: SideBiasDataset, options: SeedBatchOptions = DEFAULT_SEED_BATCH): string[] {
  const records = dataset.records as readonly SideBiasRecord[];
  const rows = records.map(
    (r) =>
      `(${sqlText(r.format)}, ${sqlInt(r.year)}, ${sqlInt(r.tabroomId)}, ${sqlInt(r.rounds)}, ${sqlInt(r.affWins)}, ${sqlInt(r.elimRounds)}, ${sqlInt(r.elimAffWins)})`,
  );
  return [
    `DELETE FROM "championship_side_bias"`,
    `DELETE FROM "championship_side_bias_meta"`,
    ...insertStatements(
      "championship_side_bias",
      ["format", "year", "tabroom_id", "rounds", "aff_wins", "elim_rounds", "elim_aff_wins"],
      rows,
      options,
    ),
    `INSERT INTO "championship_side_bias_meta" ("id", "generated_at") VALUES ('default', ${sqlNullableText(dataset.generatedAt)})`,
    seedMeta("championship-side-bias", rankingsJsonHash(dataset), records.length),
  ];
}

/** College Debate Results name matches. */
export function buildCollegeParticipantsSeedStatements(
  participants: readonly CollegeParticipant[],
  options: SeedBatchOptions = DEFAULT_SEED_BATCH,
): string[] {
  const rows = participants.map(
    (p, position) =>
      `(${sqlText(p.code)}, ${sqlText(p.name)}, ${sqlText(p.school)}, ${sqlInt(p.firstYear)}, ${sqlInt(p.lastYear)}, ${position})`,
  );
  return [
    `DELETE FROM "college_results_participants"`,
    ...insertStatements(
      "college_results_participants",
      ["code", "name", "school", "first_year", "last_year", "position"],
      rows,
      options,
    ),
    seedMeta("college-results-participants", rankingsJsonHash(participants), participants.length),
  ];
}

/** Modern + legacy topic years. */
export function buildDebateTopicsSeedStatements(
  input: Pick<
    RankingsCatalogSeedInput,
    "debateTopics" | "legacyLdTopics" | "legacyNdtTopics" | "legacyPolicyTopics"
  >,
  options: SeedBatchOptions = DEFAULT_SEED_BATCH,
): string[] {
  const rows = [
    ...topicRows("modern", input.debateTopics),
    ...topicRows("legacy-ld", input.legacyLdTopics),
    ...topicRows("legacy-ndt", input.legacyNdtTopics),
    ...topicRows("legacy-policy", input.legacyPolicyTopics),
  ];
  return [
    `DELETE FROM "debate_topic_years"`,
    ...insertStatements("debate_topic_years", ["year", "source", "payload"], rows, options),
    seedMeta("debate-topics", rankingsJsonHash(input), rows.length),
  ];
}

/** Per-year champion rows. */
export function buildDebateChampionsSeedStatements(
  champions: readonly Record<string, unknown>[],
  options: SeedBatchOptions = DEFAULT_SEED_BATCH,
): string[] {
  const rows = champions.map((row) => {
    const year = Number(row.year);
    if (!Number.isFinite(year)) throw new Error("rankings: champion row missing year");
    return `(${sqlInt(year)}, ${sqlText(JSON.stringify(row))})`;
  });
  return [
    `DELETE FROM "debate_champions"`,
    ...insertStatements("debate_champions", ["year", "payload"], rows, options),
    seedMeta("debate-champions", rankingsJsonHash(champions), champions.length),
  ];
}

/** Tournament name list. */
export function buildDebateTournamentsSeedStatements(
  names: readonly string[],
  options: SeedBatchOptions = DEFAULT_SEED_BATCH,
): string[] {
  const rows = names.map((name, position) => `(${position}, ${sqlText(name)})`);
  return [
    `DELETE FROM "debate_tournaments"`,
    ...insertStatements("debate_tournaments", ["position", "name"], rows, options),
    seedMeta("debate-tournaments", rankingsJsonHash(names), names.length),
  ];
}

/** Head-to-head / season-side-win-rates JSON files. */
export function buildRankingsDataFilesSeedStatements(
  dataFiles: RankingsCatalogSeedInput["dataFiles"],
  options: SeedBatchOptions = DEFAULT_SEED_BATCH,
): string[] {
  const rows: string[] = [];
  for (const kind of RANKINGS_DATA_FILE_KINDS) {
    for (const [key, body] of Object.entries(dataFiles[kind] ?? {})) {
      if (byteLength(body) > D1_STATEMENT_LIMIT_BYTES - 200) {
        throw new Error(`rankings: ${kind}/${key} body exceeds D1 statement limit`);
      }
      rows.push(`(${sqlText(kind)}, ${sqlText(key)}, ${sqlText(body)})`);
    }
  }
  return [
    `DELETE FROM "rankings_data_files"`,
    ...insertStatements("rankings_data_files", ["kind", "key", "body"], rows, options),
    seedMeta("rankings-data-files", rankingsJsonHash(dataFiles), rows.length),
  ];
}

/** Parli Tabroom rounds by season (tournaments as separate rows). */
export function buildParliRoundsSeedStatements(
  seasons: Record<string, ParliRoundsSeason>,
  options: SeedBatchOptions = DEFAULT_SEED_BATCH,
): string[] {
  const seasonRows: string[] = [];
  const tournamentRows: string[] = [];
  for (const season of Object.values(seasons)) {
    seasonRows.push(
      `(${sqlText(season.season)}, ${sqlInt(season.circuitId)}, ${sqlText(season.fetchedAt)}, ${sqlText(season.results)}, ${sqlText(JSON.stringify(season.skipped))})`,
    );
    season.tournaments.forEach((tournament, position) => {
      const payload = JSON.stringify(tournament);
      if (byteLength(payload) > D1_STATEMENT_LIMIT_BYTES - 200) {
        throw new Error(`rankings: Parli tournament ${season.season}#${position} exceeds D1 statement limit`);
      }
      tournamentRows.push(`(${sqlText(season.season)}, ${position}, ${sqlText(payload)})`);
    });
  }
  return [
    `DELETE FROM "npdl_tabroom_tournaments"`,
    `DELETE FROM "npdl_tabroom_seasons"`,
    ...insertStatements(
      "npdl_tabroom_seasons",
      ["season", "circuit_id", "fetched_at", "results", "skipped"],
      seasonRows,
      options,
    ),
    ...insertStatements("npdl_tabroom_tournaments", ["season", "position", "payload"], tournamentRows, options),
    seedMeta("npdl-tabroom-rounds", rankingsJsonHash(seasons), tournamentRows.length),
  ];
}

/** DDL + every catalog seed for one apply. */
export function buildRankingsCatalogSeedStatements(
  input: RankingsCatalogSeedInput,
  options: SeedBatchOptions = DEFAULT_SEED_BATCH,
): string[] {
  return [
    ...RANKINGS_CATALOG_DDL,
    ...buildSideBiasSeedStatements(input.sideBias, options),
    ...buildCollegeParticipantsSeedStatements(input.collegeParticipants, options),
    ...buildDebateTopicsSeedStatements(input, options),
    ...buildDebateChampionsSeedStatements(input.debateChampions, options),
    ...buildDebateTournamentsSeedStatements(input.debateTournaments, options),
    ...buildRankingsDataFilesSeedStatements(input.dataFiles, options),
    ...buildParliRoundsSeedStatements(input.parliRounds, options),
  ];
}
