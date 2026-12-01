/**
 * @fileoverview Reports of forum posts, and the moderators' queue.
 *
 * A member reports a thread's opening post or one reply with a reason from a
 * fixed list and an optional note. One report per member per post (a unique
 * index), so a second click answers "already reported" instead of stuffing the
 * queue. Moderators read open reports with enough of the post to judge it and
 * mark each resolved (acted on) or dismissed.
 *
 * @module lib/forums/reports
 */

import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import {
  FORUM_REPORT_REASONS,
  isForumReportReason,
  type ForumReactionTarget,
  type ForumReport,
  type ForumReportReason,
  type ForumReportStatus,
} from "@debate-ai/comments/forums/types";
import { plainTextExcerpt } from "@debate-ai/comments/forums/text";
import { isThreadId } from "@debate-ai/comments/forums/validation";

import type { getDBFromContext } from "@/lib/database/context";
import { comments, forumReports, forumThreads, user } from "@/lib/database/schema";
import type { ForumResult } from "./access";
import { THREAD_COMMENT_TYPE, toWireTime } from "./queries";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

/** How much of a reported post the queue shows. */
const REPORT_EXCERPT_LENGTH = 240;

/** The most reports one queue read returns. */
const MAX_REPORTS = 100;

/** The thread and author of a reportable post, or why it cannot be reported. */
async function resolveReportTarget(
  db: Db,
  targetType: ForumReactionTarget,
  targetId: string,
): Promise<ForumResult<{ threadId: string; threadTitle: string; authorId: string }>> {
  if (targetType === "thread") {
    if (!isThreadId(targetId)) return { ok: false, status: 404, error: "That thread no longer exists." };
    const [row] = await db
      .select({ id: forumThreads.id, title: forumThreads.title, authorId: forumThreads.authorId })
      .from(forumThreads)
      .where(and(eq(forumThreads.id, targetId), isNull(forumThreads.deletedAt)))
      .limit(1);
    if (!row) return { ok: false, status: 404, error: "That thread no longer exists." };
    return { ok: true, value: { threadId: row.id, threadTitle: row.title, authorId: row.authorId } };
  }

  const [row] = await db
    .select({
      threadId: forumThreads.id,
      threadTitle: forumThreads.title,
      threadDeletedAt: forumThreads.deletedAt,
      authorId: comments.authorId,
      deletedAt: comments.deletedAt,
    })
    .from(comments)
    .innerJoin(forumThreads, eq(forumThreads.id, comments.resourceId))
    .where(and(eq(comments.id, targetId), eq(comments.resourceType, THREAD_COMMENT_TYPE)))
    .limit(1);
  if (!row || row.deletedAt || row.threadDeletedAt) {
    return { ok: false, status: 404, error: "That reply no longer exists." };
  }
  return { ok: true, value: { threadId: row.threadId, threadTitle: row.threadTitle, authorId: row.authorId } };
}

/** Files a report. `duplicate` is set when this member had already reported the post. */
export async function fileForumReport(
  db: Db,
  {
    targetType,
    targetId,
    reason,
    details,
    reporterId,
    id = crypto.randomUUID(),
  }: {
    targetType: ForumReactionTarget;
    targetId: string;
    reason: ForumReportReason;
    details: string;
    reporterId: string;
    id?: string;
  },
): Promise<ForumResult<{ id: string; duplicate: boolean; threadId: string; threadTitle: string }>> {
  const target = await resolveReportTarget(db, targetType, targetId);
  if (!target.ok) return target;
  if (target.value.authorId === reporterId) {
    return { ok: false, status: 400, error: "You cannot report your own post." };
  }

  const inserted = await db
    .insert(forumReports)
    .values({
      id,
      targetType,
      targetId,
      threadId: target.value.threadId,
      reporterId,
      reason,
      details,
      status: "open",
      createdAt: new Date(),
    })
    .onConflictDoNothing()
    .returning({ id: forumReports.id });

  return {
    ok: true,
    value: {
      id: inserted[0]?.id ?? id,
      duplicate: inserted.length === 0,
      threadId: target.value.threadId,
      threadTitle: target.value.threadTitle,
    },
  };
}

/** The label a moderator reads for a reason id. */
export function reportReasonLabel(reason: string): string {
  return FORUM_REPORT_REASONS.find((entry) => entry.id === reason)?.label ?? reason;
}

interface ReportRow {
  id: string;
  targetType: string;
  targetId: string;
  threadId: string;
  reason: string;
  details: string;
  status: string;
  createdAt: Date;
  reporterId: string;
  reporterName: string;
  reporterImage: string | null;
  threadTitle: string;
  threadBody: string;
  threadDeletedAt: Date | null;
  threadAuthorId: string;
  threadAuthorName: string;
  threadAuthorImage: string | null;
}

interface ReportedReplyRow {
  id: string;
  body: string;
  deletedAt: Date | null;
  authorId: string;
  authorName: string;
  authorImage: string | null;
}

/** Reports in one status (open by default), newest first, with the reported post's author and excerpt. */
export async function listForumReports(
  db: Db,
  { status = "open" }: { status?: ForumReportStatus | "all" } = {},
): Promise<ForumReport[]> {
  const reporter = alias(user, "reporter");
  const threadAuthor = alias(user, "thread_author");

  // Annotated: the three-way aliased join is past what the compiler infers.
  const rows: ReportRow[] = await db
    .select({
      id: forumReports.id,
      targetType: forumReports.targetType,
      targetId: forumReports.targetId,
      threadId: forumReports.threadId,
      reason: forumReports.reason,
      details: forumReports.details,
      status: forumReports.status,
      createdAt: forumReports.createdAt,
      reporterId: reporter.id,
      reporterName: reporter.name,
      reporterImage: reporter.image,
      threadTitle: forumThreads.title,
      threadBody: forumThreads.body,
      threadDeletedAt: forumThreads.deletedAt,
      threadAuthorId: threadAuthor.id,
      threadAuthorName: threadAuthor.name,
      threadAuthorImage: threadAuthor.image,
    })
    .from(forumReports)
    .innerJoin(reporter, eq(reporter.id, forumReports.reporterId))
    .innerJoin(forumThreads, eq(forumThreads.id, forumReports.threadId))
    .innerJoin(threadAuthor, eq(threadAuthor.id, forumThreads.authorId))
    .where(status === "all" ? undefined : eq(forumReports.status, status))
    .orderBy(desc(forumReports.createdAt), desc(forumReports.id))
    .limit(MAX_REPORTS);

  const replyIds = rows.filter((row) => row.targetType === "reply").map((row) => row.targetId);
  const replies: ReportedReplyRow[] = replyIds.length
    ? await db
        .select({
          id: comments.id,
          body: comments.body,
          deletedAt: comments.deletedAt,
          authorId: user.id,
          authorName: user.name,
          authorImage: user.image,
        })
        .from(comments)
        .innerJoin(user, eq(user.id, comments.authorId))
        .where(inArray(comments.id, replyIds))
    : [];
  const replyById = new Map(replies.map((reply) => [reply.id, reply]));

  return rows.map((row): ForumReport => {
    const isReply = row.targetType === "reply";
    const reply = isReply ? replyById.get(row.targetId) : undefined;
    const removed = isReply ? !reply || reply.deletedAt !== null : row.threadDeletedAt !== null;
    const author = isReply
      ? reply
        ? { id: reply.authorId, name: reply.authorName, imageUrl: reply.authorImage }
        : null
      : { id: row.threadAuthorId, name: row.threadAuthorName, imageUrl: row.threadAuthorImage };
    return {
      id: row.id,
      targetType: isReply ? "reply" : "thread",
      targetId: row.targetId,
      threadId: row.threadId,
      threadTitle: row.threadTitle,
      reason: isForumReportReason(row.reason) ? row.reason : "other",
      details: row.details,
      status: row.status as ForumReportStatus,
      createdAt: toWireTime(row.createdAt),
      reporter: { id: row.reporterId, name: row.reporterName, imageUrl: row.reporterImage },
      targetAuthor: author,
      excerpt: removed ? "" : plainTextExcerpt(isReply ? (reply?.body ?? "") : row.threadBody, REPORT_EXCERPT_LENGTH),
    };
  });
}

/** Marks a report resolved, dismissed, or open again. */
export async function setForumReportStatus(
  db: Db,
  { id, status, resolvedBy }: { id: string; status: ForumReportStatus; resolvedBy: string },
): Promise<ForumResult<{ id: string; status: ForumReportStatus }>> {
  const [row] = await db.select({ id: forumReports.id }).from(forumReports).where(eq(forumReports.id, id)).limit(1);
  if (!row) return { ok: false, status: 404, error: "That report no longer exists." };
  await db
    .update(forumReports)
    .set({
      status,
      resolvedBy: status === "open" ? null : resolvedBy,
      resolvedAt: status === "open" ? null : new Date(),
    })
    .where(eq(forumReports.id, id));
  return { ok: true, value: { id, status } };
}
