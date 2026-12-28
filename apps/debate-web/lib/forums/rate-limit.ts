/**
 * @fileoverview Posting limits for the forum, counted from the rows already
 * written rather than kept in a separate counter.
 *
 * A Worker isolate has no memory another isolate can see, so an in-process
 * counter would let a member post N times per isolate. Counting their own
 * recent threads, replies or reports is one indexed read
 * (`idx_forum_threads_author`, `idx_comments_author`) and is exact across
 * isolates. Moderators are not limited.
 *
 * @module lib/forums/rate-limit
 */

import { and, eq, gt, sql } from "drizzle-orm";

import type { getDBFromContext } from "@/lib/database/context";
import { comments, forumNewsStories, forumReports, forumThreads } from "@/lib/database/schema";
import type { ForumResult } from "./access";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

export type ForumRateLimitKind = "thread" | "reply" | "report" | "newsStory";

/** How many of each a member may post per window. */
export const FORUM_RATE_LIMITS: Record<ForumRateLimitKind, { max: number; windowSeconds: number; noun: string }> = {
  thread: { max: 5, windowSeconds: 15 * 60, noun: "threads" },
  reply: { max: 12, windowSeconds: 2 * 60, noun: "replies" },
  report: { max: 10, windowSeconds: 60 * 60, noun: "reports" },
  newsStory: { max: 5, windowSeconds: 15 * 60, noun: "stories" },
};

/** How many of `kind` the member has posted since `since`. */
async function countSince(db: Db, kind: ForumRateLimitKind, userId: string, since: Date): Promise<number> {
  const total = sql<number>`count(*)`;
  if (kind === "thread") {
    const [row] = await db
      .select({ total })
      .from(forumThreads)
      .where(and(eq(forumThreads.authorId, userId), gt(forumThreads.createdAt, since)));
    return Number(row?.total ?? 0);
  }
  if (kind === "newsStory") {
    const [row] = await db
      .select({ total })
      .from(forumNewsStories)
      .where(and(eq(forumNewsStories.authorId, userId), gt(forumNewsStories.createdAt, since)));
    return Number(row?.total ?? 0);
  }
  if (kind === "reply") {
    const [row] = await db
      .select({ total })
      .from(comments)
      .where(and(eq(comments.authorId, userId), eq(comments.resourceType, "thread"), gt(comments.createdAt, since)));
    return Number(row?.total ?? 0);
  }
  const [row] = await db
    .select({ total })
    .from(forumReports)
    .where(and(eq(forumReports.reporterId, userId), gt(forumReports.createdAt, since)));
  return Number(row?.total ?? 0);
}

/** Whether the member may post one more `kind` now; a 429 result says how long to wait. */
export async function checkForumRateLimit(
  db: Db,
  { userId, kind, canModerate = false, now = new Date() }: { userId: string; kind: ForumRateLimitKind; canModerate?: boolean; now?: Date },
): Promise<ForumResult<true>> {
  if (canModerate) return { ok: true, value: true };
  const limit = FORUM_RATE_LIMITS[kind];
  const since = new Date(now.getTime() - limit.windowSeconds * 1000);
  const count = await countSince(db, kind, userId, since);
  if (count < limit.max) return { ok: true, value: true };
  const minutes = Math.ceil(limit.windowSeconds / 60);
  return {
    ok: false,
    status: 429,
    error: `You have posted ${limit.max} ${limit.noun} in the last ${minutes} minutes. Take a breather and try again shortly.`,
  };
}
