/**
 * @fileoverview The D1 table behind the digest's admin controls. The same DDL
 * is migration `0004_email_digest.sql`; this creates it once per isolate on a
 * database the migration has not reached yet.
 */

import { sql } from "drizzle-orm";
import type { Database } from "@/lib/emails/tables";

export const DIGEST_STATE_DDL = `CREATE TABLE IF NOT EXISTS "email_digest_state" (
  "id" integer PRIMARY KEY NOT NULL,
  "enabled" integer DEFAULT 0 NOT NULL,
  "last_sent_at" integer,
  "last_run_at" integer,
  "last_status" text,
  "last_recipient_count" integer,
  "updated_at" integer,
  "updated_by" text
)`;

let ensured: Promise<void> | null = null;

/** Creates the table once per isolate; a failure is forgotten and retried. */
export function ensureDigestTable(db: Database): Promise<void> {
  const pending = (ensured ??= (async () => {
    await db.run(sql.raw(DIGEST_STATE_DDL));
  })());
  pending.catch(() => {
    if (ensured === pending) ensured = null;
  });
  return pending;
}

/** Forgets that the table was created (tests, which swap databases). */
export function resetDigestTables(): void {
  ensured = null;
}
