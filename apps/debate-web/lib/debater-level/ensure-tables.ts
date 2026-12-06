/**
 * @fileoverview Creates the Debater Level pending-XP-grant table on a live D1.
 *
 * The app ships no migrations folder for every table (see
 * lib/database/ensure-columns.ts), so grant routes and caselist team sync run
 * this once per isolate before their first query. Every statement is
 * idempotent. The DDL matches `debaterXpGrants` in lib/database/schema.ts.
 *
 * @module lib/debater-level/ensure-tables
 */
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { debaterXpGrants } from "@/lib/database/schema";

export const DEBATER_XP_GRANTS_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "debater_xp_grants" (
  "id" text PRIMARY KEY NOT NULL,
  "recipient_name_key" text NOT NULL,
  "school_key" text DEFAULT '' NOT NULL,
  "source" text NOT NULL,
  "source_id" text NOT NULL,
  "activity_kind" text NOT NULL,
  "xp" integer DEFAULT 1 NOT NULL,
  "label" text DEFAULT '' NOT NULL,
  "claimed_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
  "claimed_at" integer,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "idx_debater_xp_grants_source_recipient" ON "debater_xp_grants" ("source", "source_id", "recipient_name_key")`,
  `CREATE INDEX IF NOT EXISTS "idx_debater_xp_grants_recipient" ON "debater_xp_grants" ("recipient_name_key", "claimed_by_user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_debater_xp_grants_claimed" ON "debater_xp_grants" ("claimed_by_user_id")`,
];

const GUARD_KEY = "debater-xp-grants";

/** Creates the table (and any column added since) once per isolate. */
export function ensureDebaterXpGrantTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(GUARD_KEY, async () => {
    await createMissingSchemaObjects(db, DEBATER_XP_GRANTS_DDL);
    await ensureTableColumns(db, debaterXpGrants);
  });
}

/** Test-only: forget that the tables were already created. */
export function resetEnsuredDebaterXpGrantTables(): void {
  forgetSchemaGuard(GUARD_KEY);
}
