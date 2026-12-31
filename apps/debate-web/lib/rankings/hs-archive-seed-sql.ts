/**
 * Pure SQL for the HS tournament archive tables. No `@/` imports, so the
 * rankings seed CLI and the Worker store emit identical statements.
 *
 * @module lib/rankings/hs-archive-seed-sql
 */

import type { HsArchiveEntry, HsArchiveTournament } from "@debate-ai/rankings/src/history/hs-tournament-archive";
import { sqlText } from "./rankings-seed-sql";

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
