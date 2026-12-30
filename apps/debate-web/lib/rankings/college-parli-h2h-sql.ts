/**
 * SQL for the College Parli head-to-head matchup table.
 *
 * One row per source matchup. Rankings served at `/api/rankings/college-parli`
 * are rebuilt from these rows into `rankings_data_files`. Pure strings so the
 * CLI seed and tests emit identical statements.
 *
 * @module lib/rankings/college-parli-h2h-sql
 */

import type { CollegeParliH2hFile, CollegeParliH2hRow } from "@debate-ai/rankings/src/sync/college-parli-rankings";
import {
  DEFAULT_SEED_BATCH,
  D1_STATEMENT_LIMIT_BYTES,
  rankingsJsonHash,
  sqlText,
  type SeedBatchOptions,
} from "./rankings-seed-sql";

export const COLLEGE_PARLI_H2H_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS "college_parli_h2h" (
  "position" integer PRIMARY KEY NOT NULL,
  "season" text NOT NULL,
  "tournament" text NOT NULL,
  "round" text NOT NULL,
  "type" text NOT NULL,
  "a_names" text NOT NULL,
  "a_school" text NOT NULL,
  "b_names" text NOT NULL,
  "b_school" text NOT NULL,
  "side_a" text NOT NULL,
  "winner" text NOT NULL,
  "ballots" text NOT NULL,
  "judges" text NOT NULL,
  "status" text NOT NULL,
  "note" text NOT NULL,
  "t_order" integer NOT NULL,
  "r_order" integer NOT NULL,
  "a_pid" text NOT NULL,
  "b_pid" text NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS "idx_college_parli_h2h_season" ON "college_parli_h2h" ("season")`,
];

const byteLength = (text: string) => new TextEncoder().encode(text).length;

function sqlInt(value: number): string {
  return Number.isFinite(value) ? String(Math.trunc(value)) : "0";
}

function insertStatements(rows: readonly string[], options: SeedBatchOptions): string[] {
  if (rows.length === 0) return [];
  const head = `INSERT INTO "college_parli_h2h" ("position", "season", "tournament", "round", "type", "a_names", "a_school", "b_names", "b_school", "side_a", "winner", "ballots", "judges", "status", "note", "t_order", "r_order", "a_pid", "b_pid") VALUES\n`;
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
      throw new Error(`college parli h2h: a row makes a statement over D1's ${D1_STATEMENT_LIMIT_BYTES}-byte limit`);
    }
  }
  return statements;
}

function rowSql(row: CollegeParliH2hRow, position: number): string {
  return `(${[
    sqlInt(position),
    sqlText(row[0]),
    sqlText(row[1]),
    sqlText(row[2]),
    sqlText(row[3]),
    sqlText(JSON.stringify(row[4] ?? [])),
    sqlText(row[5] ?? ""),
    sqlText(JSON.stringify(row[6] ?? [])),
    sqlText(row[7] ?? ""),
    sqlText(row[8] ?? ""),
    sqlText(row[9] ?? ""),
    sqlText(row[10] ?? ""),
    sqlText(row[11] ?? ""),
    sqlText(row[12] ?? ""),
    sqlText(row[13] ?? ""),
    sqlInt(row[14] ?? 0),
    sqlInt(row[15] ?? 0),
    sqlText(row[16] ?? ""),
    sqlText(row[17] ?? ""),
  ].join(", ")})`;
}

/** Statements that make `college_parli_h2h` hold exactly `file.m`. */
export function buildCollegeParliH2hSeedStatements(
  file: CollegeParliH2hFile,
  options: SeedBatchOptions = DEFAULT_SEED_BATCH,
): string[] {
  if (!Array.isArray(file.m) || file.m.length === 0) {
    throw new Error("college parli h2h: nothing to seed; refusing to clear the matchup table");
  }
  const hash = rankingsJsonHash(file);
  return [
    `DELETE FROM "college_parli_h2h"`,
    ...insertStatements(
      file.m.map((row, position) => rowSql(row, position)),
      options,
    ),
    `INSERT INTO "rankings_json_seeds" ("id", "hash", "row_count", "seeded_at") VALUES (${sqlText("college-parli-h2h")}, ${sqlText(hash)}, ${file.m.length}, unixepoch()) ON CONFLICT ("id") DO UPDATE SET "hash" = excluded."hash", "row_count" = excluded."row_count", "seeded_at" = unixepoch()`,
  ];
}

export function collegeParliH2hRowFromSql(row: {
  season: string;
  tournament: string;
  round: string;
  type: string;
  a_names: string;
  a_school: string;
  b_names: string;
  b_school: string;
  side_a: string;
  winner: string;
  ballots: string;
  judges: string;
  status: string;
  note: string;
  t_order: number;
  r_order: number;
  a_pid: string;
  b_pid: string;
}): CollegeParliH2hRow {
  const names = (value: string): string[] => {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  };
  return [
    row.season,
    row.tournament,
    row.round,
    row.type,
    names(row.a_names),
    row.a_school,
    names(row.b_names),
    row.b_school,
    row.side_a,
    row.winner,
    row.ballots,
    row.judges,
    row.status,
    row.note,
    Number(row.t_order),
    Number(row.r_order),
    row.a_pid,
    row.b_pid,
  ];
}
