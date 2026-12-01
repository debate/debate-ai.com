/**
 * @fileoverview Forum replies: read, post, edit and delete.
 *
 * A reply is a `comments` row with `resource_type = 'thread'` and the thread's
 * id, exactly as before — so replies posted from the old comment UI and from
 * the forum page are the same rows, nesting is checked by the same
 * `resolveReplyParent`, and a reply still bumps its thread through
 * `insertComment`. What this module adds is forum policy on top: locked
 * threads, moderator deletes, author edits, and reactions in the read.
 *
 * Edits reuse `comments.updated_at` rather than a new column, because Drizzle
 * names every column of `comments` on insert, and a column a live D1 had not
 * gained yet would fail every comment on the site. A reply is "edited" when
 * `updated_at` is later than `created_at` and it is not deleted (a delete
 * also stamps `updated_at`, but a deleted reply shows no body to be edited).
 *
 * @module lib/forums/replies
 */

import { and, eq, sql } from "drizzle-orm";
import type { ForumRepliesResponse, ForumReply } from "@debate-ai/comments/forums/types";

import type { getDBFromContext } from "@/lib/database/context";
import { commentLikes, comments, forumThreads, user } from "@/lib/database/schema";
import { insertComment, resolveReplyParent } from "@/lib/comments/queries";
import type { ForumResult } from "./access";
import { hydrateViewer, markThreadRead, THREAD_COMMENT_TYPE, toWireTime } from "./queries";
import { reactionKey, reactionsForThread } from "./reactions";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

/** How many replies one read returns; past it, the newest are sent and `truncated` is set. */
export const MAX_FORUM_REPLY_ROWS = 500;

interface ReplyRow {
  id: string;
  parentId: string | null;
  body: string;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  authorId: string;
  authorName: string;
  authorImage: string | null;
  likeCount: number;
  viewerHasLiked: number;
}

const replyColumns = (viewerId: string | null | undefined) => ({
  id: comments.id,
  parentId: comments.parentId,
  body: comments.body,
  deletedAt: comments.deletedAt,
  createdAt: comments.createdAt,
  updatedAt: comments.updatedAt,
  authorId: user.id,
  authorName: user.name,
  authorImage: user.image,
  likeCount: sql<number>`count(${commentLikes.userId})`,
  viewerHasLiked: sql<number>`max(case when ${commentLikes.userId} = ${viewerId ?? ""} then 1 else 0 end)`,
});

function toReply(row: ReplyRow, threadId: string, reactions: ForumReply["reactions"]): ForumReply {
  const deleted = row.deletedAt !== null;
  const edited = !deleted && row.updatedAt.getTime() > row.createdAt.getTime();
  return {
    id: row.id,
    threadId,
    parentId: row.parentId,
    // A deleted reply's text never leaves the database.
    body: deleted ? "" : row.body,
    author: { id: row.authorId, name: row.authorName, imageUrl: row.authorImage },
    likeCount: deleted ? 0 : Number(row.likeCount ?? 0),
    viewerHasLiked: deleted ? false : Number(row.viewerHasLiked ?? 0) === 1,
    reactions: deleted ? [] : reactions,
    createdAt: toWireTime(row.createdAt),
    editedAt: edited ? toWireTime(row.updatedAt) : null,
    deletedAt: deleted ? toWireTime(row.deletedAt!) : null,
  };
}

/** The live thread a reply is being written to, or why it cannot be. */
export async function getReplyableThread(
  db: Db,
  { threadId, canModerate = false }: { threadId: string; canModerate?: boolean },
): Promise<ForumResult<{ id: string; title: string; authorId: string }>> {
  const [thread] = await db
    .select({
      id: forumThreads.id,
      title: forumThreads.title,
      authorId: forumThreads.authorId,
      deletedAt: forumThreads.deletedAt,
      lockedAt: forumThreads.lockedAt,
    })
    .from(forumThreads)
    .where(eq(forumThreads.id, threadId))
    .limit(1);
  if (!thread || thread.deletedAt) return { ok: false, status: 404, error: "That thread no longer exists." };
  if (thread.lockedAt && !canModerate) {
    return { ok: false, status: 403, error: "This thread is locked. New replies are closed." };
  }
  return { ok: true, value: { id: thread.id, title: thread.title, authorId: thread.authorId } };
}

/** Every reply in a thread, oldest first, with reactions and the viewer; `null` for a missing thread. */
export async function listForumReplies(
  db: Db,
  { threadId, viewerId, canModerate = false }: { threadId: string; viewerId?: string | null; canModerate?: boolean },
): Promise<ForumRepliesResponse | null> {
  const [thread] = await db
    .select({ deletedAt: forumThreads.deletedAt, lockedAt: forumThreads.lockedAt })
    .from(forumThreads)
    .where(eq(forumThreads.id, threadId))
    .limit(1);
  if (!thread || thread.deletedAt) return null;

  const rows = (await db
    .select(replyColumns(viewerId))
    .from(comments)
    .innerJoin(user, eq(comments.authorId, user.id))
    .leftJoin(commentLikes, eq(commentLikes.commentId, comments.id))
    .where(and(eq(comments.resourceType, THREAD_COMMENT_TYPE), eq(comments.resourceId, threadId)))
    .groupBy(comments.id)
    // Newest first so the cap falls off the old end; flipped back below.
    // `created_at` is whole seconds, so replies posted in the same second
    // fall back to insertion order rather than to their random ids.
    .orderBy(sql`${comments.createdAt} desc`, sql`"comments"."rowid" desc`)
    .limit(MAX_FORUM_REPLY_ROWS + 1)) as ReplyRow[];

  const truncated = rows.length > MAX_FORUM_REPLY_ROWS;
  const page = (truncated ? rows.slice(0, MAX_FORUM_REPLY_ROWS) : rows).reverse();
  const reactions = await reactionsForThread(db, { threadId, viewerId });

  return {
    replies: page.map((row) => toReply(row, threadId, reactions.get(reactionKey("reply", row.id)) ?? [])),
    viewer: await hydrateViewer(db, viewerId, canModerate),
    truncated,
    locked: thread.lockedAt !== null,
  };
}

/** One reply in the wire shape, or `null` if it is not a reply in this thread. */
export async function getForumReply(
  db: Db,
  { threadId, replyId, viewerId }: { threadId: string; replyId: string; viewerId?: string | null },
): Promise<ForumReply | null> {
  const [row] = (await db
    .select(replyColumns(viewerId))
    .from(comments)
    .innerJoin(user, eq(comments.authorId, user.id))
    .leftJoin(commentLikes, eq(commentLikes.commentId, comments.id))
    .where(
      and(eq(comments.id, replyId), eq(comments.resourceType, THREAD_COMMENT_TYPE), eq(comments.resourceId, threadId)),
    )
    .groupBy(comments.id)
    .limit(1)) as ReplyRow[];
  if (!row) return null;
  const reactions = await reactionsForThread(db, { threadId, viewerId });
  return toReply(row, threadId, reactions.get(reactionKey("reply", row.id)) ?? []);
}

/**
 * Posts a reply: the thread must be live and (for members) unlocked, and the
 * parent, when given, a live reply in the same thread with room under it.
 * Answers with the reply and who it should notify.
 */
export async function createForumReply(
  db: Db,
  {
    threadId,
    parentId,
    body,
    authorId,
    canModerate = false,
    id = crypto.randomUUID(),
  }: { threadId: string; parentId: string | null; body: string; authorId: string; canModerate?: boolean; id?: string },
): Promise<ForumResult<{ reply: ForumReply; threadTitle: string; threadAuthorId: string; parentAuthorId: string | null }>> {
  const thread = await getReplyableThread(db, { threadId, canModerate });
  if (!thread.ok) return thread;

  const resource = { resourceType: "thread" as const, resourceId: threadId };
  const parent = await resolveReplyParent(db, { ok: true, value: parentId }, resource);
  if (!parent.ok) return { ok: false, status: 400, error: parent.error };

  let parentAuthorId: string | null = null;
  if (parent.value.parentId) {
    const [row] = await db
      .select({ authorId: comments.authorId })
      .from(comments)
      .where(eq(comments.id, parent.value.parentId))
      .limit(1);
    parentAuthorId = row?.authorId ?? null;
  }

  await insertComment(db, { ...resource, parentId: parent.value.parentId, authorId, body, id });
  await markThreadRead(db, { userId: authorId, threadId });

  const reply = await getForumReply(db, { threadId, replyId: id, viewerId: authorId });
  if (!reply) throw new Error("The reply could not be saved.");
  return { ok: true, value: { reply, threadTitle: thread.value.title, threadAuthorId: thread.value.authorId, parentAuthorId } };
}

/** The reply a member is acting on, checked against the thread it is addressed under. */
async function loadOwnedReply(db: Db, threadId: string, replyId: string) {
  const [row] = await db
    .select({ authorId: comments.authorId, deletedAt: comments.deletedAt, createdAt: comments.createdAt })
    .from(comments)
    .where(
      and(eq(comments.id, replyId), eq(comments.resourceType, THREAD_COMMENT_TYPE), eq(comments.resourceId, threadId)),
    )
    .limit(1);
  return row ?? null;
}

/** Rewrites a reply's text. Its author only, and not on a locked thread unless they moderate. */
export async function editForumReply(
  db: Db,
  {
    threadId,
    replyId,
    body,
    userId,
    canModerate = false,
  }: { threadId: string; replyId: string; body: string; userId: string; canModerate?: boolean },
): Promise<ForumResult<ForumReply>> {
  const row = await loadOwnedReply(db, threadId, replyId);
  if (!row || row.deletedAt) return { ok: false, status: 404, error: "That reply no longer exists." };
  if (row.authorId !== userId) return { ok: false, status: 403, error: "You can only edit your own replies." };
  const thread = await getReplyableThread(db, { threadId, canModerate });
  if (!thread.ok) return thread;

  // At least a second after it was written, so an edit made in the same second
  // still reads as one.
  const updatedAt = new Date(Math.max(Date.now(), row.createdAt.getTime() + 1000));
  await db.update(comments).set({ body, updatedAt }).where(eq(comments.id, replyId));

  const reply = await getForumReply(db, { threadId, replyId, viewerId: userId });
  if (!reply) return { ok: false, status: 404, error: "That reply no longer exists." };
  return { ok: true, value: reply };
}

/**
 * Soft-deletes a reply: its author, or a moderator. The row and the replies
 * under it stay; its text is blanked.
 */
export async function deleteForumReply(
  db: Db,
  {
    threadId,
    replyId,
    userId,
    canModerate = false,
  }: { threadId: string; replyId: string; userId: string; canModerate?: boolean },
): Promise<ForumResult<{ deleted: true }>> {
  const row = await loadOwnedReply(db, threadId, replyId);
  if (!row || row.deletedAt) return { ok: false, status: 404, error: "That reply no longer exists." };
  if (row.authorId !== userId && !canModerate) {
    return { ok: false, status: 403, error: "You can only delete your own replies." };
  }
  const now = new Date();
  await db.update(comments).set({ body: "", deletedAt: now, updatedAt: now }).where(eq(comments.id, replyId));
  return { ok: true, value: { deleted: true } };
}
