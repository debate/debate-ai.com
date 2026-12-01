/**
 * @fileoverview The digest's admin state: whether sending is on (off by
 * default), when the last digest went out and how the last run ended.
 */

import { sql } from "drizzle-orm";
import type { Database } from "@/lib/emails/tables";
import { ensureDigestTable } from "./tables";

export interface DigestState {
  enabled: boolean;
  /** Epoch ms of the last digest sent to users; test sends never move it. */
  lastSentAt: number | null;
  lastRunAt: number | null;
  /** "sent", "skipped: nothing new", "skipped: sending is off", "failed: …". */
  lastStatus: string | null;
  lastRecipientCount: number | null;
}

const DEFAULT_STATE: DigestState = { enabled: false, lastSentAt: null, lastRunAt: null, lastStatus: null, lastRecipientCount: null };

interface Row {
  enabled: number | null;
  last_sent_at: number | null;
  last_run_at: number | null;
  last_status: string | null;
  last_recipient_count: number | null;
}

export async function getDigestState(db: Database): Promise<DigestState> {
  await ensureDigestTable(db);
  const rows = (await db.all(
    sql`SELECT enabled, last_sent_at, last_run_at, last_status, last_recipient_count FROM email_digest_state WHERE id = 1`,
  )) as Row[];
  const row = rows[0];
  if (!row) return { ...DEFAULT_STATE };
  return {
    enabled: row.enabled === 1,
    lastSentAt: row.last_sent_at ?? null,
    lastRunAt: row.last_run_at ?? null,
    lastStatus: row.last_status ?? null,
    lastRecipientCount: row.last_recipient_count ?? null,
  };
}

export async function setDigestEnabled(db: Database, enabled: boolean, by: string | null, nowMs: number = Date.now()): Promise<void> {
  await ensureDigestTable(db);
  await db.run(sql`INSERT INTO email_digest_state (id, enabled, updated_at, updated_by) VALUES (1, ${enabled ? 1 : 0}, ${nowMs}, ${by})
    ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at, updated_by = excluded.updated_by`);
}

/**
 * Takes the right to send the digest due at `nowMs`: moves `last_sent_at` to
 * `nowMs` only if it still holds `expectedLastSentAt`, so two overlapping runs
 * (a retried cron, say) cannot both send. Returns whether this caller won.
 */
export async function claimDigestSend(db: Database, expectedLastSentAt: number | null, nowMs: number): Promise<boolean> {
  await ensureDigestTable(db);
  await db.run(sql`INSERT OR IGNORE INTO email_digest_state (id, enabled) VALUES (1, 0)`);
  const result = (await db.run(
    expectedLastSentAt === null
      ? sql`UPDATE email_digest_state SET last_sent_at = ${nowMs} WHERE id = 1 AND last_sent_at IS NULL`
      : sql`UPDATE email_digest_state SET last_sent_at = ${nowMs} WHERE id = 1 AND last_sent_at = ${expectedLastSentAt}`,
  )) as { rowsAffected?: number; meta?: { changes?: number } };
  return (result.rowsAffected ?? result.meta?.changes ?? 0) > 0;
}

/** Gives back a claim whose send failed outright, so the next tick retries it. */
export async function releaseDigestClaim(db: Database, claimedAt: number, previous: number | null): Promise<void> {
  await db.run(sql`UPDATE email_digest_state SET last_sent_at = ${previous} WHERE id = 1 AND last_sent_at = ${claimedAt}`);
}

export async function recordDigestRun(
  db: Database,
  run: { status: string; recipientCount: number | null; nowMs: number },
): Promise<void> {
  await ensureDigestTable(db);
  await db.run(sql`INSERT INTO email_digest_state (id, enabled, last_run_at, last_status, last_recipient_count)
    VALUES (1, 0, ${run.nowMs}, ${run.status}, ${run.recipientCount})
    ON CONFLICT(id) DO UPDATE SET last_run_at = excluded.last_run_at, last_status = excluded.last_status,
      last_recipient_count = excluded.last_recipient_count`);
}
