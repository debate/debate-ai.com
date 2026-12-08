/**
 * @fileoverview Creates the `school_messages` table on a live D1.
 *
 * School message routes run this once per isolate before their first query.
 * Every statement is idempotent. The DDL matches `schoolMessages` in
 * `lib/database/schema.ts` (and `migrations/0009_school_messages.sql`).
 *
 * @module lib/school-claims/ensure-message-tables
 */
import { ensureTableColumns } from "@/lib/database/ensure-columns"
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard"
import { schoolMessages } from "@/lib/database/schema"

export const SCHOOL_MESSAGES_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "school_messages" (
  "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  "school_slug" text NOT NULL,
  "sender_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "body" text NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "read_at" integer
)`,
  `CREATE INDEX IF NOT EXISTS "idx_school_messages_school_created" ON "school_messages" ("school_slug", "created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_school_messages_school_unread" ON "school_messages" ("school_slug", "read_at")`,
]

/** Isolate memo key for `ensureSchemaOnce` — not a localStorage store. */
const SCHOOL_MESSAGE_TABLES_GUARD = "school-message-tables"

/** Creates the table (and any column added since) once per isolate. */
export function ensureSchoolMessageTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(SCHOOL_MESSAGE_TABLES_GUARD, async () => {
    await createMissingSchemaObjects(db, SCHOOL_MESSAGES_DDL)
    await ensureTableColumns(db, schoolMessages)
  })
}

/** Test-only: forget that the table was already created. */
export function resetEnsuredSchoolMessageTables(): void {
  forgetSchemaGuard(SCHOOL_MESSAGE_TABLES_GUARD)
}
