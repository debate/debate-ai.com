/**
 * @fileoverview Creates the tournament judge signup tables on a live D1.
 *
 * `/api/tournament-judge-signups` runs this once per isolate before its first
 * query. Every statement is idempotent. The DDL matches
 * `tournamentJudgeSignups` and `tournamentJudgeNeeds` in lib/database/schema.ts.
 *
 * @module lib/tournament-judge-signups/ensure-tables
 */
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { tournamentJudgeNeeds, tournamentJudgeSignups } from "@/lib/database/schema";

export const TOURNAMENT_JUDGE_SIGNUPS_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "tournament_judge_signups" (
  "id" text PRIMARY KEY NOT NULL,
  "tourn_id" integer NOT NULL,
  "tourn_name" text DEFAULT '' NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "name" text DEFAULT '' NOT NULL,
  "school" text DEFAULT '' NOT NULL,
  "volunteer" integer DEFAULT true NOT NULL,
  "paid" integer DEFAULT false NOT NULL,
  "formats" text DEFAULT '[]' NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "idx_tournament_judge_signups_tourn_user" ON "tournament_judge_signups" ("tourn_id", "user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_tournament_judge_signups_tourn" ON "tournament_judge_signups" ("tourn_id", "created_at")`,
  `CREATE TABLE IF NOT EXISTS "tournament_judge_needs" (
  "id" text PRIMARY KEY NOT NULL,
  "tourn_id" integer NOT NULL,
  "tourn_name" text DEFAULT '' NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "school" text DEFAULT '' NOT NULL,
  "event" text DEFAULT '' NOT NULL,
  "judges_needed" integer DEFAULT 1 NOT NULL,
  "kind" text DEFAULT 'either' NOT NULL,
  "offer" text DEFAULT '' NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "idx_tournament_judge_needs_tourn_user" ON "tournament_judge_needs" ("tourn_id", "user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_tournament_judge_needs_tourn" ON "tournament_judge_needs" ("tourn_id", "created_at")`,
];

/** Schema-guard id (not a browser storage key — avoid `*_KEY` so account-sync audits skip it). */
const SCHEMA_GUARD = "tournament-judge-signup-tables";

export function ensureTournamentJudgeSignupTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(SCHEMA_GUARD, async () => {
    await createMissingSchemaObjects(db, TOURNAMENT_JUDGE_SIGNUPS_DDL);
    await ensureTableColumns(db, tournamentJudgeSignups);
    await ensureTableColumns(db, tournamentJudgeNeeds);
  });
}

export function resetEnsuredTournamentJudgeSignupTables(): void {
  forgetSchemaGuard(SCHEMA_GUARD);
}
