/**
 * @fileoverview Creates the signup teammate-invite table on a live D1.
 *
 * @module lib/onboarding/ensure-tables
 */
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { teammateInvites } from "@/lib/database/schema";

export const TEAMMATE_INVITES_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "teammate_invites" (
  "id" text PRIMARY KEY NOT NULL,
  "inviter_user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "invitee_email" text NOT NULL,
  "school_or_team_name" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'pending',
  "rewarded_at" integer,
  "accepted_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "idx_teammate_invites_inviter_email" ON "teammate_invites" ("inviter_user_id", "invitee_email")`,
  `CREATE INDEX IF NOT EXISTS "idx_teammate_invites_invitee" ON "teammate_invites" ("invitee_email", "status")`,
  `CREATE INDEX IF NOT EXISTS "idx_teammate_invites_inviter_status" ON "teammate_invites" ("inviter_user_id", "status")`,
];

const GUARD_KEY = "teammate-invites";

/** Creates the table (and any column added since) once per isolate. */
export function ensureTeammateInviteTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(GUARD_KEY, async () => {
    await createMissingSchemaObjects(db, TEAMMATE_INVITES_DDL);
    await ensureTableColumns(db, teammateInvites);
  });
}

/** Test-only: forget that the tables were already created. */
export function resetEnsuredTeammateInviteTables(): void {
  forgetSchemaGuard(GUARD_KEY);
}
