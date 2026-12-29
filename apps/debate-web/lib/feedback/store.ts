/**
 * @fileoverview D1 store for site feedback sent from the Settings footer's
 * Feedback dialog (`POST /api/feedback`) and read on the admin page's
 * Feedback tab (`/api/admin/feedback`).
 *
 * The app ships no migrations folder, so the table is created here once per
 * isolate. One submission an hour is allowed per client address (kept only as
 * a salted SHA-256 hash), per account and per email address, whichever of the
 * three matches first.
 *
 * @module lib/feedback/store
 */
import { sql } from "drizzle-orm";
import {
  FEEDBACK_COOLDOWN_SECONDS,
  isFeedbackType,
  type AdminFeedbackRow,
  type FeedbackSubmission,
  type FeedbackType,
} from "@debate-ai/webview/lib/feedback/feedback";
import { describeError } from "@/lib/database/errors";
import { BENIGN_ALTER_ERROR } from "@/lib/database/migration-sql";
import type { getDBFromContext } from "@/lib/database/context";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

/** Newest submissions the admin tab loads. */
export const MAX_ADMIN_FEEDBACK_ROWS = 500;

const DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "site_feedback" (
  "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  "email" text NOT NULL,
  "message" text NOT NULL,
  "type" text NOT NULL DEFAULT 'feedback',
  "page" text,
  "user_id" text,
  "ip_hash" text,
  "user_agent" text,
  "recording_key" text,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS "idx_site_feedback_created" ON "site_feedback" ("created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_site_feedback_ip" ON "site_feedback" ("ip_hash", "created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_site_feedback_email" ON "site_feedback" ("email", "created_at")`,
];

let ensured: Promise<void> | null = null;

/** Creates the table once per isolate; a failure is forgotten and retried. */
export function ensureFeedbackTable(db: Database): Promise<void> {
  ensured ??= (async () => {
    for (const statement of DDL) await db.run(sql.raw(statement));
    // Existing isolates created the table before `type` / `recording_key` existed.
    try {
      await db.run(sql.raw(`ALTER TABLE "site_feedback" ADD COLUMN "type" text NOT NULL DEFAULT 'feedback'`));
    } catch (error) {
      if (!BENIGN_ALTER_ERROR.test(describeError(error))) throw error;
    }
    try {
      await db.run(sql.raw(`ALTER TABLE "site_feedback" ADD COLUMN "recording_key" text`));
    } catch (error) {
      if (!BENIGN_ALTER_ERROR.test(describeError(error))) throw error;
    }
  })();
  ensured.catch(() => {
    ensured = null;
  });
  return ensured;
}

/** Salted SHA-256 of a client address, so raw IPs are never stored. */
export async function hashClientAddress(ip: string | null): Promise<string | null> {
  if (!ip) return null;
  const bytes = new TextEncoder().encode(`debate-ai-feedback:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface FeedbackSender {
  ipHash: string | null;
  userId: string | null;
  userAgent: string | null;
}

/**
 * Seconds until this sender may submit again, or 0 when they may now. A match
 * on any of address, account or email counts.
 */
export async function feedbackWaitSeconds(
  db: Database,
  email: string,
  sender: FeedbackSender,
  now: number = Math.floor(Date.now() / 1000),
): Promise<number> {
  const since = now - FEEDBACK_COOLDOWN_SECONDS;
  const [row] = (await db.all(
    sql`SELECT MAX(created_at) AS last FROM site_feedback
        WHERE created_at > ${since}
          AND (email = ${email}
               OR (${sender.ipHash} IS NOT NULL AND ip_hash = ${sender.ipHash})
               OR (${sender.userId} IS NOT NULL AND user_id = ${sender.userId}))`,
  )) as { last: number | null }[];
  const last = row?.last == null ? null : Number(row.last);
  return last == null ? 0 : Math.max(1, last + FEEDBACK_COOLDOWN_SECONDS - now);
}

/** Stores one submission. */
export async function insertFeedback(
  db: Database,
  submission: FeedbackSubmission,
  sender: FeedbackSender,
  now: number = Math.floor(Date.now() / 1000),
  recordingKey: string | null = null,
): Promise<void> {
  await db.run(
    sql`INSERT INTO site_feedback (email, message, type, page, user_id, ip_hash, user_agent, recording_key, created_at)
        VALUES (${submission.email}, ${submission.message}, ${submission.type}, ${submission.page}, ${sender.userId},
                ${sender.ipHash}, ${sender.userAgent?.slice(0, 300) ?? null}, ${recordingKey}, ${now})`,
  );
}

function feedbackTypeOf(value: unknown): FeedbackType {
  return isFeedbackType(value) ? value : "feedback";
}

/** Newest submissions first, with the sender's account name when signed in. */
export async function listFeedback(db: Database): Promise<AdminFeedbackRow[]> {
  const rows = (await db.all(
    sql`SELECT f.id AS id, f.email AS email, f.message AS message, f.type AS type, f.page AS page,
               f.user_id AS userId, u.name AS userName, f.created_at AS createdAt,
               f.recording_key AS recordingKey
        FROM site_feedback f LEFT JOIN "user" u ON u.id = f.user_id
        ORDER BY f.created_at DESC, f.id DESC
        LIMIT ${MAX_ADMIN_FEEDBACK_ROWS}`,
  )) as {
    id: number;
    email: string;
    message: string;
    type: string | null;
    page: string | null;
    userId: string | null;
    userName: string | null;
    createdAt: number;
    recordingKey: string | null;
  }[];
  return rows.map((row) => ({
    id: Number(row.id),
    email: row.email,
    message: row.message,
    type: feedbackTypeOf(row.type),
    page: row.page,
    userId: row.userId,
    userName: row.userName,
    createdAt: new Date(Number(row.createdAt) * 1000).toISOString(),
    recordingKey: row.recordingKey ?? null,
  }));
}

/** One submission's recording key, when present. */
export async function getFeedbackRecordingKey(db: Database, id: number): Promise<string | null> {
  const [row] = (await db.all(
    sql`SELECT recording_key AS recordingKey FROM site_feedback WHERE id = ${id} LIMIT 1`,
  )) as { recordingKey: string | null }[];
  return row?.recordingKey ?? null;
}

/** Deletes one submission by id. Returns its recording key so the route can clear R2. */
export async function deleteFeedback(db: Database, id: number): Promise<string | null> {
  const recordingKey = await getFeedbackRecordingKey(db, id);
  await db.run(sql`DELETE FROM site_feedback WHERE id = ${id}`);
  return recordingKey;
}

/**
 * Anonymises all site feedback tied to a user being deleted, so personal data
 * is removed while the messages stay visible in the admin inbox.
 *
 * Rows the user submitted while signed in match on `user_id`; rows they sent
 * while signed out match on `email` (feedback sent anonymously has no account
 * id, and an email address is the only identifier available). For every row
 * cleared, `email`, `user_id`, `ip_hash` and `recording_key` are nulled and
 * the message body is kept. Returns the recording keys that were cleared, so
 * the caller can delete the objects from R2.
 */
export async function anonymiseFeedbackForUser(
  db: Database,
  userId: string,
  email: string,
): Promise<string[]> {
  const cleared: string[] = [];
  if (userId) {
    const rows = (await db.all(
      sql`SELECT recording_key AS recordingKey FROM site_feedback WHERE user_id = ${userId}`,
    )) as { recordingKey: string | null }[];
    await db.run(
      sql`UPDATE site_feedback SET email = '', user_id = NULL, ip_hash = NULL, recording_key = NULL WHERE user_id = ${userId}`,
    );
    cleared.push(...rows.map((row) => row.recordingKey).filter((key): key is string => key != null));
  }
  if (email) {
    const rows = (await db.all(
      sql`SELECT recording_key AS recordingKey FROM site_feedback
          WHERE email = ${email} AND user_id IS NULL`,
    )) as { recordingKey: string | null }[];
    await db.run(
      sql`UPDATE site_feedback SET email = '', ip_hash = NULL, recording_key = NULL
          WHERE email = ${email} AND user_id IS NULL`,
    );
    cleared.push(...rows.map((row) => row.recordingKey).filter((key): key is string => key != null));
  }
  return cleared;
}

/** Test-only: forget that the table was already created. */
export function resetEnsuredFeedbackTable(): void {
  ensured = null;
}
