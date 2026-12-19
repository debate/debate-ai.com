/**
 * @fileoverview Creates `pairing_debate_invites` on a live D1. The table is
 * new, so `ensureTableColumns` cannot add it; this DDL runs once per isolate.
 */

import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { pairingDebateInvites, userSettings } from "@/lib/database/schema";

export const PAIRING_DEBATE_INVITES_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "pairing_debate_invites" (
  "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "tourn_id" integer NOT NULL,
  "round_id" integer NOT NULL,
  "section_id" integer NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "idx_pairing_debate_invites_unique" ON "pairing_debate_invites" ("user_id", "tourn_id", "round_id", "section_id")`,
];

const GUARD_KEY = "pairing-debate-invites";

export function ensurePairingInviteTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(GUARD_KEY, async () => {
    await ensureTableColumns(db, userSettings);
    await createMissingSchemaObjects(db, PAIRING_DEBATE_INVITES_DDL);
    await ensureTableColumns(db, pairingDebateInvites);
  });
}

export function resetEnsuredPairingInviteTables(): void {
  forgetSchemaGuard(GUARD_KEY);
}
