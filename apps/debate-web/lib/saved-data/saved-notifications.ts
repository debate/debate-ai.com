/**
 * @fileoverview The caller's account notifications (`/notifications`, the
 * `notifications` table) in their account downloads.
 *
 * Every row is linked to the user (round invites, forum replies, challenges,
 * judge-pool and topic-signup notices…), yet none was in any download.
 * **Download everything** carries them under the top-level `notifications`
 * key, and the Notifications header **Download** (`?export=notifications`,
 * `TOOL_EXPORT_MODES` in `debate-webview`) downloads them on their own.
 *
 * The file holds every notification the account still has, including types
 * whose Notices switch is off in Settings → Notifications: that switch only
 * hides them from the feed, the rows are still kept. Prep-note assignee
 * notifications live in the browser (`prepNoteNotifications.ts` in
 * `debate-round`), not in SQL, so they are not in here.
 *
 * Read-only: **Restore from export…** never writes notifications back (they
 * were sent to the account by someone else or by the site), so it reports them
 * as staying in the file. The table ships as a D1 migration, so a read answers
 * "nothing saved" when it doesn't exist yet rather than failing the export.
 *
 * Kept free of imports from the other `saved-data` modules so they can import
 * it without a cycle.
 */

import { and, asc, eq, gt, or } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { notifications, type NotificationRow } from "@/lib/database/schema";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** The key notifications use in Export all and in their own download. */
export const NOTIFICATIONS_KEY = "notifications";

/** Notifications read per query while exporting. */
export const NOTIFICATION_EXPORT_PAGE_SIZE = 200;

/** One account notification as exported; `user_id` is never written. */
export interface NotificationExport {
  id: number;
  type: string;
  title: string;
  body: string | null;
  /** App-relative path the notification opened (e.g. `/debate/{slug}`). */
  link: string | null;
  createdAt: string | null;
  /** When it was marked read; `null` while unread. */
  readAt: string | null;
}

/** Whether `error` says the `notifications` table hasn't been created on this database yet. */
export function isMissingNotificationsTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?notifications\b/i.test(message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

const iso = (value: unknown): string | null => (value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : null);

/**
 * The caller's notifications, oldest first (then by id), up to `max` rows;
 * `truncated` says whether more were left out. Only the caller's rows are
 * read.
 */
export async function exportOwnNotificationRows(db: AccountDB, userId: string, max: number): Promise<{ rows: NotificationExport[]; truncated: boolean }> {
  const rows: NotificationExport[] = [];
  let truncated = false;
  try {
    let after: { createdAt: Date; id: number } | null = null;
    for (;;) {
      const limit = Math.min(NOTIFICATION_EXPORT_PAGE_SIZE, max - rows.length + 1);
      if (limit <= 0) break;
      const page: NotificationRow[] = await db
        .select()
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, userId),
            after
              ? or(gt(notifications.createdAt, after.createdAt), and(eq(notifications.createdAt, after.createdAt), gt(notifications.id, after.id)))
              : undefined,
          ),
        )
        .orderBy(asc(notifications.createdAt), asc(notifications.id))
        .limit(limit);
      for (const row of page) {
        if (rows.length >= max) {
          truncated = true;
          break;
        }
        rows.push({
          id: row.id,
          type: row.type,
          title: row.title,
          body: row.body ?? null,
          link: row.link ?? null,
          createdAt: iso(row.createdAt),
          readAt: iso(row.readAt),
        });
        after = { createdAt: row.createdAt, id: row.id };
      }
      if (truncated || page.length < limit) break;
    }
  } catch (error) {
    if (isMissingNotificationsTable(error)) return { rows: [], truncated: false };
    throw error;
  }
  return { rows, truncated };
}

/**
 * The caller's notifications as one download for the Notifications header
 * (`?export=notifications`): `{ exportedAt, notifications: [...], truncated,
 * limitPerKind }`, the same `notifications` list **Download everything**
 * writes. Someone with no notifications still gets a file (an empty list).
 */
export async function exportOwnNotifications(db: AccountDB, userId: string, now: Date, max: number): Promise<{ filename: string; body: string }> {
  const { rows, truncated } = await exportOwnNotificationRows(db, userId, max);
  const file = { exportedAt: now.toISOString(), [NOTIFICATIONS_KEY]: rows, truncated: truncated ? [NOTIFICATIONS_KEY] : [], limitPerKind: max };
  return { filename: `debate-ai-notifications-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}
