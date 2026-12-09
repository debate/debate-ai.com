/**
 * SQL that loads rankings JSON assets into D1.
 *
 * Pure strings (no database, no `@/` imports), so the CLI seed script and
 * tests emit identical statements. Values are inlined under D1's 100 KB
 * statement limit the same way authors seed does.
 *
 * @module lib/rankings/rankings-seed-sql
 */

import type { NdtSchoolHistory } from "@debate-ai/rankings/src/sync/ndt-school-history";
import type { NpdlSeasonRankings } from "@debate-ai/rankings/src/sync/sync-npdl-rankings";

/** Team-result list keys on {@link NdtSchoolHistory}. */
export const NDT_TEAM_RESULT_KINDS = ["elims", "championships", "atLargeBids", "copelandWinners"] as const;
export type NdtTeamResultKind = (typeof NDT_TEAM_RESULT_KINDS)[number];

/** D1 rejects a statement over 100 KB. */
export const D1_STATEMENT_LIMIT_BYTES = 100_000;

export interface SeedBatchOptions {
  maxRows: number;
  maxBytes: number;
}

export const DEFAULT_SEED_BATCH: SeedBatchOptions = { maxRows: 80, maxBytes: 50_000 };

/** A SQL text literal: single quotes doubled, NUL bytes dropped. */
export function sqlText(value: string): string {
  return `'${value.replace(/\0/g, "").replace(/'/g, "''")}'`;
}

function sqlInt(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value) ? "NULL" : String(Math.trunc(value));
}

function sqlReal(value: number): string {
  return Number.isFinite(value) ? String(value) : "0";
}

function sqlNullableText(value: string | null | undefined): string {
  return value == null ? "NULL" : sqlText(value);
}

const byteLength = (text: string) => new TextEncoder().encode(text).length;

/** `INSERT … VALUES` statements for `rows`, each under the byte budget. */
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

/** CREATE TABLE statements matching the rankings migration (idempotent). */
export const RANKINGS_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS "npdl_rankings_seasons" (
  "season" text PRIMARY KEY NOT NULL,
  "page_url" text DEFAULT '' NOT NULL,
  "fetched_at" text DEFAULT '' NOT NULL,
  "hash" text DEFAULT '' NOT NULL,
  "team_rows" integer DEFAULT 0 NOT NULL,
  "school_rows" integer DEFAULT 0 NOT NULL,
  "checked_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS "npdl_rankings" (
  "season" text NOT NULL,
  "tab" text NOT NULL,
  "position" integer NOT NULL,
  "rank" integer NOT NULL,
  "school" text NOT NULL,
  "region" text,
  "debater1" text,
  "debater2" text,
  "points" real NOT NULL,
  PRIMARY KEY ("season", "tab", "position")
)`,
  `CREATE INDEX IF NOT EXISTS "idx_npdl_rankings_season_tab" ON "npdl_rankings" ("season", "tab")`,
  `CREATE TABLE IF NOT EXISTS "ndt_schools" (
  "school" text PRIMARY KEY NOT NULL,
  "position" integer NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS "ndt_school_years" (
  "school" text NOT NULL,
  "year" integer NOT NULL,
  PRIMARY KEY ("school", "year")
)`,
  `CREATE TABLE IF NOT EXISTS "ndt_team_results" (
  "school" text NOT NULL,
  "kind" text NOT NULL,
  "position" integer NOT NULL,
  "year" integer NOT NULL,
  "team" text NOT NULL,
  "round" text,
  "record" text,
  "seed" integer,
  "rank" integer,
  PRIMARY KEY ("school", "kind", "position")
)`,
  `CREATE INDEX IF NOT EXISTS "idx_ndt_team_results_school_kind" ON "ndt_team_results" ("school", "kind")`,
  `CREATE TABLE IF NOT EXISTS "ndt_speaker_awards" (
  "school" text NOT NULL,
  "position" integer NOT NULL,
  "year" integer NOT NULL,
  "speaker" text NOT NULL,
  "rank" integer,
  PRIMARY KEY ("school", "position")
)`,
  `CREATE TABLE IF NOT EXISTS "ndt_coaching_awards" (
  "school" text NOT NULL,
  "position" integer NOT NULL,
  "year" integer NOT NULL,
  "coach" text NOT NULL,
  "award" text NOT NULL,
  PRIMARY KEY ("school", "position")
)`,
  `CREATE TABLE IF NOT EXISTS "rankings_json_seeds" (
  "id" text PRIMARY KEY NOT NULL,
  "hash" text DEFAULT '' NOT NULL,
  "row_count" integer DEFAULT 0 NOT NULL,
  "seeded_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
];

/** FNV-1a over JSON text, matching the store helpers. */
export function rankingsJsonHash(value: unknown): string {
  const text = JSON.stringify(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function npdlRankingsHash(rankings: Pick<NpdlSeasonRankings, "teams" | "schools">): string {
  return rankingsJsonHash([rankings.teams, rankings.schools]);
}

/** Statements that make `npdl_*` hold exactly `seasons` (replacing prior rows). */
export function buildNpdlSeedStatements(
  seasons: Record<string, NpdlSeasonRankings>,
  options: SeedBatchOptions = DEFAULT_SEED_BATCH,
): string[] {
  const entries = Object.values(seasons).filter((s) => s.teams.length > 0 || s.schools.length > 0);
  if (entries.length === 0) {
    throw new Error("rankings: npdl snapshot has no seasons with rows; refusing to clear npdl tables");
  }

  const statements: string[] = [
    `DELETE FROM "npdl_rankings"`,
    `DELETE FROM "npdl_rankings_seasons"`,
  ];

  const seasonRows: string[] = [];
  const rankingRows: string[] = [];
  for (const rankings of entries) {
    seasonRows.push(
      `(${sqlText(rankings.season)}, ${sqlText(rankings.pageUrl)}, ${sqlText(rankings.fetchedAt)}, ${sqlText(npdlRankingsHash(rankings))}, ${rankings.teams.length}, ${rankings.schools.length}, unixepoch())`,
    );
    for (const [tab, rows] of [
      ["team", rankings.teams],
      ["school", rankings.schools],
    ] as const) {
      rows.forEach((row, position) => {
        rankingRows.push(
          `(${sqlText(rankings.season)}, ${sqlText(tab)}, ${position}, ${sqlInt(row.rank)}, ${sqlText(row.school)}, ${sqlNullableText(row.region)}, ${sqlNullableText(row.debater1)}, ${sqlNullableText(row.debater2)}, ${sqlReal(row.points)})`,
        );
      });
    }
  }

  statements.push(
    ...insertStatements(
      "npdl_rankings_seasons",
      ["season", "page_url", "fetched_at", "hash", "team_rows", "school_rows", "checked_at"],
      seasonRows,
      options,
    ),
    ...insertStatements(
      "npdl_rankings",
      ["season", "tab", "position", "rank", "school", "region", "debater1", "debater2", "points"],
      rankingRows,
      options,
    ),
  );

  const hash = rankingsJsonHash(seasons);
  const rowCount = rankingRows.length;
  statements.push(
    `INSERT INTO "rankings_json_seeds" ("id", "hash", "row_count", "seeded_at") VALUES (${sqlText("npdl-rankings")}, ${sqlText(hash)}, ${rowCount}, unixepoch()) ON CONFLICT ("id") DO UPDATE SET "hash" = excluded."hash", "row_count" = excluded."row_count", "seeded_at" = unixepoch()`,
  );
  return statements;
}

/** Statements that make the NDT tables hold exactly `schools`. */
export function buildNdtSeedStatements(
  schools: readonly NdtSchoolHistory[],
  options: SeedBatchOptions = DEFAULT_SEED_BATCH,
): string[] {
  if (schools.length === 0) {
    throw new Error("rankings: ndt-school-history.json is empty; refusing to clear ndt tables");
  }

  const statements: string[] = [
    `DELETE FROM "ndt_coaching_awards"`,
    `DELETE FROM "ndt_speaker_awards"`,
    `DELETE FROM "ndt_team_results"`,
    `DELETE FROM "ndt_school_years"`,
    `DELETE FROM "ndt_schools"`,
  ];

  const schoolRows: string[] = [];
  const yearRows: string[] = [];
  const teamRows: string[] = [];
  const speakerRows: string[] = [];
  const coachingRows: string[] = [];

  schools.forEach((school, position) => {
    schoolRows.push(`(${sqlText(school.school)}, ${position})`);
    for (const year of school.years) {
      yearRows.push(`(${sqlText(school.school)}, ${sqlInt(year)})`);
    }
    for (const kind of NDT_TEAM_RESULT_KINDS) {
      school[kind].forEach((result, i) => {
        teamRows.push(
          `(${sqlText(school.school)}, ${sqlText(kind)}, ${i}, ${sqlInt(result.year)}, ${sqlText(result.team)}, ${sqlNullableText(result.round ?? null)}, ${sqlNullableText(result.record ?? null)}, ${sqlInt(result.seed ?? null)}, ${sqlInt(result.rank ?? null)})`,
        );
      });
    }
    school.speakerAwards.forEach((award, i) => {
      speakerRows.push(
        `(${sqlText(school.school)}, ${i}, ${sqlInt(award.year)}, ${sqlText(award.speaker)}, ${sqlInt(award.rank ?? null)})`,
      );
    });
    school.coachingAwards.forEach((award, i) => {
      coachingRows.push(
        `(${sqlText(school.school)}, ${i}, ${sqlInt(award.year)}, ${sqlText(award.coach)}, ${sqlText(award.award)})`,
      );
    });
  });

  statements.push(
    ...insertStatements("ndt_schools", ["school", "position"], schoolRows, options),
    ...insertStatements("ndt_school_years", ["school", "year"], yearRows, options),
    ...insertStatements(
      "ndt_team_results",
      ["school", "kind", "position", "year", "team", "round", "record", "seed", "rank"],
      teamRows,
      options,
    ),
    ...insertStatements("ndt_speaker_awards", ["school", "position", "year", "speaker", "rank"], speakerRows, options),
    ...insertStatements(
      "ndt_coaching_awards",
      ["school", "position", "year", "coach", "award"],
      coachingRows,
      options,
    ),
  );

  const hash = rankingsJsonHash(schools);
  statements.push(
    `INSERT INTO "rankings_json_seeds" ("id", "hash", "row_count", "seeded_at") VALUES (${sqlText("ndt-school-history")}, ${sqlText(hash)}, ${schools.length}, unixepoch()) ON CONFLICT ("id") DO UPDATE SET "hash" = excluded."hash", "row_count" = excluded."row_count", "seeded_at" = unixepoch()`,
  );
  return statements;
}

/** DDL + NPDL + NDT seed statements for one apply. */
export function buildRankingsSeedStatements(
  npdl: Record<string, NpdlSeasonRankings>,
  ndt: readonly NdtSchoolHistory[],
  options: SeedBatchOptions = DEFAULT_SEED_BATCH,
): string[] {
  return [...RANKINGS_DDL, ...buildNpdlSeedStatements(npdl, options), ...buildNdtSeedStatements(ndt, options)];
}
