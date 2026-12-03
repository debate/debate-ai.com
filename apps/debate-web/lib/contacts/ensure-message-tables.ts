/**
 * @fileoverview Creates the `direct_messages` table on a live D1.
 *
 * Message routes run this once per isolate before their first query. Every
 * statement is idempotent. The DDL matches `directMessages` in
 * `lib/database/schema.ts` (and `migrations/0008_direct_messages.sql`).
 *
 * @module lib/contacts/ensure-message-tables
 */
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { directMessages } from "@/lib/database/schema";

export const DIRECT_MESSAGES_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "direct_messages" (
  "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  "sender_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "recipient_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "body" text NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "read_at" integer
)`,
  `CREATE INDEX IF NOT EXISTS "idx_direct_messages_pair_created" ON "direct_messages" ("sender_id", "recipient_id", "created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_direct_messages_recipient" ON "direct_messages" ("recipient_id", "read_at")`,
];

/** Isolate memo key for `ensureSchemaOnce` — not a localStorage store. */
const DIRECT_MESSAGE_TABLES_GUARD = "direct-message-tables";

/** Creates the table (and any column added since) once per isolate. */
export function ensureDirectMessageTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(DIRECT_MESSAGE_TABLES_GUARD, async () => {
    await createMissingSchemaObjects(db, DIRECT_MESSAGES_DDL);
    await ensureTableColumns(db, directMessages);
  });
}

/** Test-only: forget that the table was already created. */
export function resetEnsuredDirectMessageTables(): void {
  forgetSchemaGuard(DIRECT_MESSAGE_TABLES_GUARD);
}
