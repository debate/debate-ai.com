-- Remaining `packages/debate-rankings/data` JSON projected into D1.
-- NPDL/NDT live in 0001_rankings_json.sql. Seed with
-- `bun run db:seed:rankings` / `db:seed:rankings:d1`.

CREATE TABLE IF NOT EXISTS "championship_side_bias" (
  "format" text NOT NULL,
  "year" integer NOT NULL,
  "tabroom_id" integer NOT NULL,
  "rounds" integer NOT NULL,
  "aff_wins" integer NOT NULL,
  "elim_rounds" integer NOT NULL,
  "elim_aff_wins" integer NOT NULL,
  PRIMARY KEY ("format", "year")
);

CREATE TABLE IF NOT EXISTS "championship_side_bias_meta" (
  "id" text PRIMARY KEY NOT NULL,
  "generated_at" text
);

CREATE TABLE IF NOT EXISTS "college_results_participants" (
  "code" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "school" text NOT NULL,
  "first_year" integer,
  "last_year" integer,
  "position" integer NOT NULL
);

CREATE TABLE IF NOT EXISTS "debate_topic_years" (
  "year" integer NOT NULL,
  "source" text NOT NULL,
  "payload" text NOT NULL,
  PRIMARY KEY ("year", "source")
);

CREATE TABLE IF NOT EXISTS "debate_champions" (
  "year" integer PRIMARY KEY NOT NULL,
  "payload" text NOT NULL
);

CREATE TABLE IF NOT EXISTS "debate_tournaments" (
  "position" integer PRIMARY KEY NOT NULL,
  "name" text NOT NULL
);

-- Compact season files (head-to-head, season-side-win-rates) and indexes.
CREATE TABLE IF NOT EXISTS "rankings_data_files" (
  "kind" text NOT NULL,
  "key" text NOT NULL,
  "body" text NOT NULL,
  PRIMARY KEY ("kind", "key")
);

CREATE INDEX IF NOT EXISTS "idx_rankings_data_files_kind"
  ON "rankings_data_files" ("kind");

-- Parli Tabroom rounds: one season meta row + one row per tournament
-- (a full season JSON exceeds D1's 100 KB statement limit).
CREATE TABLE IF NOT EXISTS "npdl_tabroom_seasons" (
  "season" text PRIMARY KEY NOT NULL,
  "circuit_id" integer NOT NULL,
  "fetched_at" text NOT NULL,
  "results" text NOT NULL,
  "skipped" text NOT NULL
);

CREATE TABLE IF NOT EXISTS "npdl_tabroom_tournaments" (
  "season" text NOT NULL,
  "position" integer NOT NULL,
  "payload" text NOT NULL,
  PRIMARY KEY ("season", "position")
);
