-- Rankings JSON from `packages/debate-rankings/data`, projected into D1.
-- NPDL tables match `apps/debate-web/lib/rankings/npdl-rankings-store.ts`
-- (also created on first use). NDT school history is the structured form of
-- `data/ndt-school-history.json`. Seed with `bun run db:seed:rankings`
-- (local) or `bun run db:seed:rankings:d1` (remote).

CREATE TABLE IF NOT EXISTS "npdl_rankings_seasons" (
  "season" text PRIMARY KEY NOT NULL,
  "page_url" text DEFAULT '' NOT NULL,
  "fetched_at" text DEFAULT '' NOT NULL,
  "hash" text DEFAULT '' NOT NULL,
  "team_rows" integer DEFAULT 0 NOT NULL,
  "school_rows" integer DEFAULT 0 NOT NULL,
  "checked_at" integer DEFAULT (unixepoch()) NOT NULL
);

CREATE TABLE IF NOT EXISTS "npdl_rankings" (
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
);

CREATE INDEX IF NOT EXISTS "idx_npdl_rankings_season_tab"
  ON "npdl_rankings" ("season", "tab");

CREATE TABLE IF NOT EXISTS "ndt_schools" (
  "school" text PRIMARY KEY NOT NULL,
  "position" integer NOT NULL
);

CREATE TABLE IF NOT EXISTS "ndt_school_years" (
  "school" text NOT NULL,
  "year" integer NOT NULL,
  PRIMARY KEY ("school", "year")
);

CREATE TABLE IF NOT EXISTS "ndt_team_results" (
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
);

CREATE INDEX IF NOT EXISTS "idx_ndt_team_results_school_kind"
  ON "ndt_team_results" ("school", "kind");

CREATE TABLE IF NOT EXISTS "ndt_speaker_awards" (
  "school" text NOT NULL,
  "position" integer NOT NULL,
  "year" integer NOT NULL,
  "speaker" text NOT NULL,
  "rank" integer,
  PRIMARY KEY ("school", "position")
);

CREATE TABLE IF NOT EXISTS "ndt_coaching_awards" (
  "school" text NOT NULL,
  "position" integer NOT NULL,
  "year" integer NOT NULL,
  "coach" text NOT NULL,
  "award" text NOT NULL,
  PRIMARY KEY ("school", "position")
);

CREATE TABLE IF NOT EXISTS "rankings_json_seeds" (
  "id" text PRIMARY KEY NOT NULL,
  "hash" text DEFAULT '' NOT NULL,
  "row_count" integer DEFAULT 0 NOT NULL,
  "seeded_at" integer DEFAULT (unixepoch()) NOT NULL
);
