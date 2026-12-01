/**
 * @fileoverview The browser half of the forum API — the three calls the forum
 * pages make, and nothing else.
 *
 * Every call returns a typed result or throws an `Error` carrying a message fit
 * to show the reader, so a component never has to inspect a `Response`. Reading
 * the feed needs no session: a signed-out reader gets the threads and a
 * `viewer` of `null`, which is what swaps the new-thread form for a sign-in
 * prompt.
 *
 * Replies are not here. They are comments, so a thread page posts them through
 * `debate-comments`' client and renders them with its `CommentSection` — which
 * is the whole reason forum threads hang off the `comments` table.
 *
 * @module debate-comments/forums/client
 */

import {
  DEFAULT_FEED_LIMIT,
  MAX_FEED_LIMIT,
  MAX_THREAD_BODY_LENGTH,
  MAX_THREAD_TITLE_LENGTH,
  type ForumCategoryId,
  type ForumFeedResponse,
  type ForumReactionEmoji,
  type ForumReactionResult,
  type ForumReactionTarget,
  type ForumRepliesResponse,
  type ForumReply,
  type ForumReportReason,
  type ForumReportStatus,
  type ForumReportsResponse,
  type ForumSort,
  type ForumThreadDetail,
  type ForumThreadLikeResult,
  type ForumThreadUpdate,
} from "./types";

/** Where the forum API lives. Overridable so a host can mount it elsewhere. */
const DEFAULT_BASE_PATH = "/api/forums";

export interface ForumClientOptions {
  /** Prefix for the API routes. Defaults to `/api/forums`. */
  basePath?: string;
  /** Injected for tests; defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
}

export interface ForumFeedQuery extends ForumClientOptions {
  /** Page size; clamped here as well as on the server, so a bad value costs a request, not a 400. */
  limit?: number;
  /** Where to resume, from a previous response's `nextCursor`. */
  cursor?: string | null;
  /** One board, or every board when absent. */
  category?: ForumCategoryId | null;
  /** The feed's order; the server's default (`active`) when absent. */
  sort?: ForumSort;
  /** A search over titles and opening posts. */
  q?: string | null;
}

export interface NewThread extends ForumClientOptions {
  title: string;
  body: string;
  /** The board to file it under; the server's default when absent. */
  category?: ForumCategoryId;
}

/** Everything `fetch` is allowed to be blamed for, said the way a reader should read it. */
async function errorFrom(response: Response, fallback: string): Promise<Error> {
  try {
    const payload = (await response.json()) as { error?: unknown };
    if (typeof payload?.error === "string" && payload.error.length > 0) {
      return new Error(payload.error);
    }
  } catch {
    // A non-JSON error body (a proxy's HTML 502, an empty 500) is not worth
    // parsing twice; the fallback already says something useful.
  }
  return new Error(fallback);
}

function requester(options: ForumClientOptions | undefined) {
  const basePath = options?.basePath ?? DEFAULT_BASE_PATH;
  const doFetch = options?.fetchImpl ?? globalThis.fetch.bind(globalThis);
  return async <T>(path: string, init?: RequestInit, fallback?: string): Promise<T> => {
    const response = await doFetch(`${basePath}${path}`, {
      ...init,
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
    if (!response.ok) {
      throw await errorFrom(response, fallback ?? `Request failed (${response.status}).`);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  };
}

/** One page of the forum, plus who the server thinks is reading it. */
export async function fetchForumThreads({
  limit = DEFAULT_FEED_LIMIT,
  cursor,
  category,
  sort,
  q,
  ...options
}: ForumFeedQuery): Promise<ForumFeedResponse> {
  const request = requester(options);
  // Clamped exactly as the server clamps it, so the two never disagree about
  // what page two is: a limit of 0 is one thread on both sides, and a nonsense
  // one is the default on both.
  const requested = Math.floor(Number(limit));
  const size = Number.isFinite(requested)
    ? Math.min(Math.max(1, requested), MAX_FEED_LIMIT)
    : DEFAULT_FEED_LIMIT;
  const query = new URLSearchParams({ limit: String(size) });
  if (cursor) query.set("cursor", cursor);
  if (category) query.set("category", category);
  if (sort) query.set("sort", sort);
  if (q && q.trim()) query.set("q", q.trim());

  return request<ForumFeedResponse>(
    `?${query.toString()}`,
    undefined,
    "Could not load the latest news.",
  );
}

/** One thread, opening post whole. */
export async function fetchForumThread(
  threadId: string,
  options: ForumClientOptions = {},
): Promise<ForumThreadDetail> {
  const request = requester(options);
  return request<ForumThreadDetail>(
    `/${encodeURIComponent(threadId)}`,
    undefined,
    "Could not load that thread.",
  );
}

/** Opens a thread, and returns it as the feed will show it. */
export async function createForumThread({
  title,
  body,
  category,
  ...options
}: NewThread): Promise<ForumThreadDetail> {
  const request = requester(options);
  return request<ForumThreadDetail>(
    "",
    {
      method: "POST",
      // Sent trimmed: the server trims anyway, and trimming here means the
      // character counter a reader is watching counts what will be stored.
      body: JSON.stringify({
        title: title.trim(),
        body: body.trim(),
        ...(category ? { category } : {}),
      }),
    },
    "Could not post your thread.",
  );
}

/** Flips the viewer's like on a thread's opening post. Account-only. */
export async function toggleForumThreadLike(
  threadId: string,
  options: ForumClientOptions = {},
): Promise<ForumThreadLikeResult> {
  const request = requester(options);
  return request<ForumThreadLikeResult>(
    `/${encodeURIComponent(threadId)}/like`,
    { method: "POST" },
    "Could not update your like.",
  );
}

/** An author's edit or a moderator's action on a thread (pin, lock, move). */
export async function updateForumThread(
  threadId: string,
  update: ForumThreadUpdate,
  options: ForumClientOptions = {},
): Promise<ForumThreadDetail> {
  return requester(options)<ForumThreadDetail>(
    `/${encodeURIComponent(threadId)}`,
    { method: "PATCH", body: JSON.stringify(update) },
    "Could not update the thread.",
  );
}

/** Removes a thread: its author, or a moderator. */
export async function deleteForumThread(threadId: string, options: ForumClientOptions = {}): Promise<void> {
  await requester(options)<unknown>(
    `/${encodeURIComponent(threadId)}`,
    { method: "DELETE" },
    "Could not delete the thread.",
  );
}

/** A thread's replies, flat and oldest first, plus the viewer. */
export async function fetchForumReplies(
  threadId: string,
  options: ForumClientOptions = {},
): Promise<ForumRepliesResponse> {
  return requester(options)<ForumRepliesResponse>(
    `/${encodeURIComponent(threadId)}/replies`,
    undefined,
    "Could not load the replies.",
  );
}

/** Posts a reply, optionally answering another reply in the thread. */
export async function createForumReply(
  threadId: string,
  { body, parentId = null }: { body: string; parentId?: string | null },
  options: ForumClientOptions = {},
): Promise<ForumReply> {
  return requester(options)<ForumReply>(
    `/${encodeURIComponent(threadId)}/replies`,
    { method: "POST", body: JSON.stringify({ body: body.trim(), parentId }) },
    "Could not post your reply.",
  );
}

/** Rewrites one of the viewer's replies. */
export async function editForumReply(
  threadId: string,
  replyId: string,
  body: string,
  options: ForumClientOptions = {},
): Promise<ForumReply> {
  return requester(options)<ForumReply>(
    `/${encodeURIComponent(threadId)}/replies/${encodeURIComponent(replyId)}`,
    { method: "PATCH", body: JSON.stringify({ body: body.trim() }) },
    "Could not save your edit.",
  );
}

/** Removes a reply: its author, or a moderator. */
export async function deleteForumReply(
  threadId: string,
  replyId: string,
  options: ForumClientOptions = {},
): Promise<void> {
  await requester(options)<unknown>(
    `/${encodeURIComponent(threadId)}/replies/${encodeURIComponent(replyId)}`,
    { method: "DELETE" },
    "Could not delete the reply.",
  );
}

/** Adds or takes back the viewer's emoji on a post. */
export async function toggleForumReaction(
  { targetType, targetId, emoji }: { targetType: ForumReactionTarget; targetId: string; emoji: ForumReactionEmoji },
  options: ForumClientOptions = {},
): Promise<ForumReactionResult> {
  return requester(options)<ForumReactionResult>(
    "/reactions",
    { method: "POST", body: JSON.stringify({ targetType, targetId, emoji }) },
    "Could not update your reaction.",
  );
}

/** Records that the viewer has seen a thread. */
export async function markForumThreadRead(threadId: string, options: ForumClientOptions = {}): Promise<void> {
  await requester(options)<unknown>(`/${encodeURIComponent(threadId)}/read`, { method: "POST" }, "Could not mark the thread read.");
}

/** Marks one channel (or every channel, for `null`) read; answers with the unread counts afterwards. */
export async function markForumChannelRead(
  category: ForumCategoryId | null,
  options: ForumClientOptions = {},
): Promise<{ unreadByCategory: Partial<Record<ForumCategoryId, number>> }> {
  return requester(options)<{ unreadByCategory: Partial<Record<ForumCategoryId, number>> }>(
    "/read",
    { method: "POST", body: JSON.stringify(category ? { category } : {}) },
    "Could not mark the channel read.",
  );
}

/** Reports a post to the moderators. */
export async function reportForumPost(
  report: { targetType: ForumReactionTarget; targetId: string; reason: ForumReportReason; details?: string },
  options: ForumClientOptions = {},
): Promise<{ id: string; duplicate: boolean }> {
  return requester(options)<{ id: string; duplicate: boolean }>(
    "/reports",
    { method: "POST", body: JSON.stringify(report) },
    "Could not send your report.",
  );
}

/** The moderators' report queue. */
export async function fetchForumReports(
  status: ForumReportStatus | "all" = "open",
  options: ForumClientOptions = {},
): Promise<ForumReportsResponse> {
  return requester(options)<ForumReportsResponse>(
    `/reports?status=${encodeURIComponent(status)}`,
    undefined,
    "Could not load the reports.",
  );
}

/** Marks a report resolved, dismissed or open again. */
export async function setForumReportStatus(
  id: string,
  status: ForumReportStatus,
  options: ForumClientOptions = {},
): Promise<{ id: string; status: ForumReportStatus }> {
  return requester(options)<{ id: string; status: ForumReportStatus }>(
    "/reports",
    { method: "PATCH", body: JSON.stringify({ id, status }) },
    "Could not update the report.",
  );
}

export { MAX_THREAD_BODY_LENGTH, MAX_THREAD_TITLE_LENGTH };
