/**
 * @fileoverview Changing and removing a thread: author edits, moves between
 * channels, and the moderator's pin, lock and delete.
 *
 * Who may change what is decided per field, so one `PATCH` can carry an
 * author's edit or a moderator's action without two endpoints that drift:
 *
 * - `title` / `body`: the author, and not while the thread is locked unless
 *   they moderate. Moderators do not rewrite other people's words; they
 *   delete, lock or move.
 * - `category`: the author or a moderator; a staff-only channel needs a
 *   moderator.
 * - `pinned` / `locked`: moderators only.
 *
 * @module lib/forums/moderation
 */

import { and, eq, isNull } from "drizzle-orm";
import {
  isStaffOnlyCategory,
  type ForumThreadDetail,
  type ForumThreadUpdate,
} from "@debate-ai/comments/forums/types";

import type { getDBFromContext } from "@/lib/database/context";
import { forumThreads } from "@/lib/database/schema";
import type { ForumResult } from "./access";
import { getForumThread } from "./queries";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

async function loadThread(db: Db, threadId: string) {
  const [row] = await db
    .select({ authorId: forumThreads.authorId, lockedAt: forumThreads.lockedAt, category: forumThreads.category })
    .from(forumThreads)
    .where(and(eq(forumThreads.id, threadId), isNull(forumThreads.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** Applies a validated update, checking each field against the member's rights. */
export async function updateForumThread(
  db: Db,
  {
    threadId,
    update,
    userId,
    canModerate = false,
  }: { threadId: string; update: ForumThreadUpdate; userId: string; canModerate?: boolean },
): Promise<ForumResult<ForumThreadDetail>> {
  const thread = await loadThread(db, threadId);
  if (!thread) return { ok: false, status: 404, error: "That thread no longer exists." };
  const isAuthor = thread.authorId === userId;

  const editsText = update.title !== undefined || update.body !== undefined;
  if (editsText && !isAuthor) {
    return { ok: false, status: 403, error: "You can only edit your own threads." };
  }
  if (editsText && thread.lockedAt && !canModerate) {
    return { ok: false, status: 403, error: "This thread is locked." };
  }
  if (update.category !== undefined) {
    if (!isAuthor && !canModerate) {
      return { ok: false, status: 403, error: "Only the author or a moderator can move this thread." };
    }
    if (isStaffOnlyCategory(update.category) && !canModerate) {
      return { ok: false, status: 403, error: "Only moderators can post in that channel." };
    }
  }
  if ((update.pinned !== undefined || update.locked !== undefined) && !canModerate) {
    return { ok: false, status: 403, error: "Only moderators can pin or lock threads." };
  }

  const now = new Date();
  const set: Partial<typeof forumThreads.$inferInsert> = { updatedAt: now };
  if (update.title !== undefined) set.title = update.title;
  if (update.body !== undefined) set.body = update.body;
  if (editsText) set.editedAt = now;
  if (update.category !== undefined) set.category = update.category;
  if (update.pinned !== undefined) set.pinnedAt = update.pinned ? now : null;
  if (update.locked !== undefined) set.lockedAt = update.locked ? now : null;

  await db.update(forumThreads).set(set).where(eq(forumThreads.id, threadId));

  const updated = await getForumThread(db, { threadId, viewerId: userId });
  if (!updated) return { ok: false, status: 404, error: "That thread no longer exists." };
  return { ok: true, value: updated };
}

/** Soft-deletes a thread: its author, or a moderator. The feed and the thread page stop showing it. */
export async function deleteForumThread(
  db: Db,
  { threadId, userId, canModerate = false }: { threadId: string; userId: string; canModerate?: boolean },
): Promise<ForumResult<{ deleted: true }>> {
  const thread = await loadThread(db, threadId);
  if (!thread) return { ok: false, status: 404, error: "That thread no longer exists." };
  if (thread.authorId !== userId && !canModerate) {
    return { ok: false, status: 403, error: "You can only delete your own threads." };
  }
  const now = new Date();
  await db.update(forumThreads).set({ deletedAt: now, updatedAt: now }).where(eq(forumThreads.id, threadId));
  return { ok: true, value: { deleted: true } };
}
