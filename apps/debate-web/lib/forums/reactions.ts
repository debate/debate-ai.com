/**
 * @fileoverview Emoji reactions on forum posts, over `forum_reactions`.
 *
 * A reaction is one row per member per emoji per post, so the toggle is an
 * insert-or-delete on the composite key and a tally is a `GROUP BY`. Every row
 * carries its thread's id, which is what lets a thread page fetch the
 * reactions for the opening post and every reply with one indexed read.
 *
 * @module lib/forums/reactions
 */

import { and, eq, isNull, sql } from "drizzle-orm";
import {
  FORUM_REACTIONS,
  isForumReaction,
  type ForumReactionEmoji,
  type ForumReactionResult,
  type ForumReactionSummary,
  type ForumReactionTarget,
} from "@debate-ai/comments/forums/types";
import { isThreadId, type Parsed } from "@debate-ai/comments/forums/validation";

import type { getDBFromContext } from "@/lib/database/context";
import { comments, forumReactions, forumThreads } from "@/lib/database/schema";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

/** The key a post's reactions are grouped under: `thread:<id>` or `reply:<id>`. */
export function reactionKey(targetType: ForumReactionTarget, targetId: string): string {
  return `${targetType}:${targetId}`;
}

/** Palette order, so chips do not reshuffle as counts change. */
const PALETTE_ORDER = new Map<string, number>(FORUM_REACTIONS.map((emoji, index) => [emoji, index]));

interface TallyRow {
  targetType: string;
  targetId: string;
  emoji: string;
  count: number;
  mine: number;
}

function toSummaries(rows: TallyRow[]): Map<string, ForumReactionSummary[]> {
  const byTarget = new Map<string, ForumReactionSummary[]>();
  for (const row of rows) {
    if (!isForumReaction(row.emoji)) continue;
    const key = reactionKey(row.targetType as ForumReactionTarget, row.targetId);
    const list = byTarget.get(key) ?? [];
    list.push({ emoji: row.emoji, count: Number(row.count), viewerReacted: Number(row.mine) === 1 });
    byTarget.set(key, list);
  }
  for (const list of byTarget.values()) {
    list.sort((a, b) => (PALETTE_ORDER.get(a.emoji) ?? 0) - (PALETTE_ORDER.get(b.emoji) ?? 0));
  }
  return byTarget;
}

const tallyColumns = (viewerId: string | null | undefined) => ({
  targetType: forumReactions.targetType,
  targetId: forumReactions.targetId,
  emoji: forumReactions.emoji,
  count: sql<number>`count(*)`,
  mine: sql<number>`max(case when ${forumReactions.userId} = ${viewerId ?? ""} then 1 else 0 end)`,
});

/** Every reaction in a thread, keyed by {@link reactionKey}. */
export async function reactionsForThread(
  db: Db,
  { threadId, viewerId }: { threadId: string; viewerId?: string | null },
): Promise<Map<string, ForumReactionSummary[]>> {
  const rows = await db
    .select(tallyColumns(viewerId))
    .from(forumReactions)
    .where(eq(forumReactions.threadId, threadId))
    .groupBy(forumReactions.targetType, forumReactions.targetId, forumReactions.emoji);
  return toSummaries(rows as TallyRow[]);
}

/** The thread a reaction target belongs to, or why it cannot be reacted to. */
async function resolveTargetThread(
  db: Db,
  targetType: ForumReactionTarget,
  targetId: string,
): Promise<Parsed<string>> {
  if (targetType === "thread") {
    if (!isThreadId(targetId)) return { ok: false, error: "That is not a thread." };
    const [row] = await db
      .select({ id: forumThreads.id })
      .from(forumThreads)
      .where(and(eq(forumThreads.id, targetId), isNull(forumThreads.deletedAt)))
      .limit(1);
    return row ? { ok: true, value: row.id } : { ok: false, error: "That thread no longer exists." };
  }

  const [row] = await db
    .select({ threadId: comments.resourceId, deletedAt: comments.deletedAt, threadDeletedAt: forumThreads.deletedAt })
    .from(comments)
    .innerJoin(forumThreads, eq(forumThreads.id, comments.resourceId))
    .where(and(eq(comments.id, targetId), eq(comments.resourceType, "thread")))
    .limit(1);
  if (!row || row.threadDeletedAt) return { ok: false, error: "That reply no longer exists." };
  if (row.deletedAt) return { ok: false, error: "That reply was deleted." };
  return { ok: true, value: row.threadId };
}

/**
 * Flips one member's emoji on a post and answers with the post's reactions as
 * the rows hold them afterwards.
 */
export async function toggleForumReaction(
  db: Db,
  {
    targetType,
    targetId,
    emoji,
    userId,
  }: { targetType: ForumReactionTarget; targetId: string; emoji: ForumReactionEmoji; userId: string },
): Promise<Parsed<ForumReactionResult>> {
  const thread = await resolveTargetThread(db, targetType, targetId);
  if (!thread.ok) return thread;

  const match = and(
    eq(forumReactions.targetType, targetType),
    eq(forumReactions.targetId, targetId),
    eq(forumReactions.userId, userId),
    eq(forumReactions.emoji, emoji),
  );
  const [existing] = await db.select({ emoji: forumReactions.emoji }).from(forumReactions).where(match).limit(1);
  if (existing) {
    await db.delete(forumReactions).where(match);
  } else {
    await db
      .insert(forumReactions)
      .values({ targetType, targetId, threadId: thread.value, userId, emoji, createdAt: new Date() })
      .onConflictDoNothing();
  }

  const rows = await db
    .select(tallyColumns(userId))
    .from(forumReactions)
    .where(and(eq(forumReactions.targetType, targetType), eq(forumReactions.targetId, targetId)))
    .groupBy(forumReactions.targetType, forumReactions.targetId, forumReactions.emoji);
  const reactions = toSummaries(rows as TallyRow[]).get(reactionKey(targetType, targetId)) ?? [];
  return { ok: true, value: { targetType, targetId, reactions } };
}
