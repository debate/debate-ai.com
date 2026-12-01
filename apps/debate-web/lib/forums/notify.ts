/**
 * @fileoverview In-app notifications for forum activity: an @mention, and a
 * reply to your thread or to your reply.
 *
 * Written to the shared `notifications` table, so they show up wherever the
 * app already lists notifications. Best-effort: a failed notification never
 * fails the post it announces.
 *
 * @module lib/forums/notify
 */

import { inArray } from "drizzle-orm";
import { extractMentions, plainTextExcerpt } from "@debate-ai/comments/forums/text";

import type { getDBFromContext } from "@/lib/database/context";
import { notifications, staffRoles, user } from "@/lib/database/schema";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

/** How much of a post a notification quotes. */
const NOTIFICATION_EXCERPT_LENGTH = 140;

/** The link a notification opens: the thread, scrolled to the reply when there is one. */
export function forumPostLink(threadId: string, replyId?: string | null): string {
  return `/practice/forums/${threadId}${replyId ? `#reply-${replyId}` : ""}`;
}

/**
 * Notifies the members a post mentions, plus (for a reply) the thread's author
 * and the author of the reply being answered. Each member is notified once,
 * as a mention if they were mentioned; the poster is never notified.
 */
export async function notifyForumPost(
  db: Db,
  {
    threadId,
    threadTitle,
    replyId = null,
    body,
    authorId,
    authorName,
    threadAuthorId = null,
    parentAuthorId = null,
  }: {
    threadId: string;
    threadTitle: string;
    replyId?: string | null;
    body: string;
    authorId: string;
    authorName: string;
    threadAuthorId?: string | null;
    parentAuthorId?: string | null;
  },
): Promise<number> {
  try {
    const mentioned = extractMentions(body)
      .map((mention) => mention.id)
      .filter((id) => id !== authorId);
    const existing = mentioned.length
      ? new Set(
          (await db.select({ id: user.id }).from(user).where(inArray(user.id, mentioned))).map(
            (row: { id: string }) => row.id,
          ),
        )
      : new Set<string>();

    const link = forumPostLink(threadId, replyId);
    const excerpt = plainTextExcerpt(body, NOTIFICATION_EXCERPT_LENGTH);
    const createdAt = new Date();
    const rows: (typeof notifications.$inferInsert)[] = [];
    const notified = new Set<string>();

    for (const id of mentioned) {
      if (!existing.has(id) || notified.has(id)) continue;
      notified.add(id);
      rows.push({
        userId: id,
        type: "forum_mention",
        title: `${authorName} mentioned you in “${threadTitle}”`,
        body: excerpt,
        link,
        createdAt,
      });
    }
    if (replyId) {
      for (const id of [parentAuthorId, threadAuthorId]) {
        if (!id || id === authorId || notified.has(id)) continue;
        notified.add(id);
        rows.push({
          userId: id,
          type: "forum_reply",
          title:
            id === parentAuthorId
              ? `${authorName} replied to you in “${threadTitle}”`
              : `${authorName} replied to your thread “${threadTitle}”`,
          body: excerpt,
          link,
          createdAt,
        });
      }
    }

    if (rows.length > 0) await db.insert(notifications).values(rows);
    return rows.length;
  } catch (error) {
    console.warn("Failed to write forum notifications", error);
    return 0;
  }
}

/** Drops a notification on every admin and moderator with an account. Best-effort. */
export async function notifyForumModerators(
  db: Db,
  adminEmails: string[],
  message: { title: string; body: string; link: string },
): Promise<number> {
  try {
    const moderators = await db.select({ email: staffRoles.email }).from(staffRoles);
    const emails = [
      ...new Set([...adminEmails, ...moderators.map((row: { email: string }) => row.email.toLowerCase())]),
    ];
    if (emails.length === 0) return 0;

    const recipients = await db.select({ id: user.id }).from(user).where(inArray(user.email, emails));
    if (recipients.length === 0) return 0;

    const createdAt = new Date();
    await db.insert(notifications).values(
      recipients.map((recipient: { id: string }) => ({
        userId: recipient.id,
        type: "forum_report",
        title: message.title,
        body: message.body,
        link: message.link,
        createdAt,
      })),
    );
    return recipients.length;
  } catch (error) {
    console.error("Failed to notify moderators of a forum report:", error);
    return 0;
  }
}
