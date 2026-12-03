/**
 * @fileoverview Creates the tournament_registrations table on a live D1.
 *
 * The app ships no migrations folder for this feature (see
 * lib/database/ensure-columns.ts), so `/api/tournament-registrations` runs
 * this once per isolate before its first query. Every statement is
 * idempotent. The DDL matches `tournamentRegistrations` in
 * lib/database/schema.ts (a test holds them together).
 *
 * @module lib/tournament-registrations/ensure-tables
 */
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { tournamentRegistrations } from "@/lib/database/schema";

export const TOURNAMENT_REGISTRATIONS_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "tournament_registrations" (
  "id" text PRIMARY KEY NOT NULL,
  "tourn_id" integer NOT NULL,
  "tourn_name" text DEFAULT '' NOT NULL,
  "tourn_source" text DEFAULT 'tabroom' NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "email" text NOT NULL,
  "name" text DEFAULT '' NOT NULL,
  "school" text DEFAULT '' NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "idx_tournament_registrations_tourn_user" ON "tournament_registrations" ("tourn_id", "user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_tournament_registrations_tourn" ON "tournament_registrations" ("tourn_id", "created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_tournament_registrations_created" ON "tournament_registrations" ("created_at")`,
];

/** Schema-guard id (not a browser storage key — avoid `*_KEY` so account-sync audits skip it). */
const SCHEMA_GUARD = "tournament-registration-tables";

/** Creates the table (and any column added since) once per isolate. */
export function ensureTournamentRegistrationTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(SCHEMA_GUARD, async () => {
    await createMissingSchemaObjects(db, TOURNAMENT_REGISTRATIONS_DDL);
    await ensureTableColumns(db, tournamentRegistrations);
  });
}

/** Test-only: forget that the table was already created. */
export function resetEnsuredTournamentRegistrationTables(): void {
  forgetSchemaGuard(SCHEMA_GUARD);
}
