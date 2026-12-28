/**
 * @fileoverview Browser API client and pure state helpers for the Forums News
 * Feed (`/api/forums/news`).
 *
 * Follows the same contract as `./client.ts`: every call resolves to a typed
 * payload or throws an `Error` carrying a user-facing message.
 *
 * @module debate-comments/forums/news-client
 */

import type { ForumClientOptions } from "./client";
import {
  DEFAULT_NEWS_FEED_LIMIT,
  MAX_NEWS_FEED_LIMIT,
  type ForumNewsFeedResponse,
  type ForumNewsSort,
  type ForumNewsStory,
  type ForumNewsTopicId,
  type ForumNewsVoteResult,
} from "./news-types";

const DEFAULT_NEWS_BASE_PATH = "/api/forums/news";

export interface ForumNewsFeedQuery extends ForumClientOptions {
  limit?: number;
  cursor?: string | null;
  topic?: ForumNewsTopicId | null;
  sort?: ForumNewsSort;
  q?: string | null;
}

export interface NewForumNewsStory extends ForumClientOptions {
  title: string;
  summary: string;
  url?: string | null;
  sourceName?: string | null;
  topic?: ForumNewsTopicId;
}

async function errorFrom(response: Response, fallback: string): Promise<Error> {
  try {
    const payload = (await response.json()) as { error?: unknown };
    if (typeof payload?.error === "string" && payload.error.length > 0) {
      return new Error(payload.error);
    }
  } catch {
    // Non-JSON error bodies fall back to the caller-provided message.
  }
  return new Error(fallback);
}

function newsRequester(options: ForumClientOptions | undefined) {
  const basePath = options?.basePath ?? DEFAULT_NEWS_BASE_PATH;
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

/** Fetches one page of Forums News Feed stories. */
export async function fetchForumNewsStories({
  limit = DEFAULT_NEWS_FEED_LIMIT,
  cursor,
  topic,
  sort,
  q,
  ...options
}: ForumNewsFeedQuery = {}): Promise<ForumNewsFeedResponse> {
  const request = newsRequester(options);
  const requested = Math.floor(Number(limit));
  const size = Number.isFinite(requested)
    ? Math.min(Math.max(1, requested), MAX_NEWS_FEED_LIMIT)
    : DEFAULT_NEWS_FEED_LIMIT;

  const query = new URLSearchParams({ limit: String(size) });
  if (cursor) query.set("cursor", cursor);
  if (topic) query.set("topic", topic);
  if (sort) query.set("sort", sort);
  if (q && q.trim()) query.set("q", q.trim());

  return request<ForumNewsFeedResponse>(
    `?${query.toString()}`,
    undefined,
    "Could not load the news feed.",
  );
}

/** Submits a new story to the Forums News Feed. Account-only. */
export async function createForumNewsStory({
  title,
  summary,
  url,
  sourceName,
  topic,
  ...options
}: NewForumNewsStory): Promise<ForumNewsStory> {
  const request = newsRequester(options);
  return request<ForumNewsStory>(
    "",
    {
      method: "POST",
      body: JSON.stringify({
        title: title.trim(),
        summary: summary.trim(),
        ...(url && url.trim() ? { url: url.trim() } : {}),
        ...(sourceName && sourceName.trim() ? { sourceName: sourceName.trim() } : {}),
        ...(topic ? { topic } : {}),
      }),
    },
    "Could not share your story.",
  );
}

/** Toggles the signed-in viewer's upvote on a story. Account-only. */
export async function toggleForumNewsVote(
  storyId: string,
  options: ForumClientOptions = {},
): Promise<ForumNewsVoteResult> {
  const request = newsRequester(options);
  return request<ForumNewsVoteResult>(
    `/${encodeURIComponent(storyId)}/vote`,
    { method: "POST" },
    "Could not update your vote.",
  );
}

/** Soft-deletes a story (author or moderator only). */
export async function deleteForumNewsStory(
  storyId: string,
  options: ForumClientOptions = {},
): Promise<void> {
  const request = newsRequester(options);
  await request<unknown>(
    `/${encodeURIComponent(storyId)}`,
    { method: "DELETE" },
    "Could not remove that story.",
  );
}

/** Pure state update applying a settled vote result to a story list. */
export function applyNewsVoteUpdate(
  stories: readonly ForumNewsStory[],
  update: ForumNewsVoteResult,
): ForumNewsStory[] {
  return stories.map((story) =>
    story.id === update.storyId
      ? { ...story, viewerHasVoted: update.voted, voteCount: update.voteCount }
      : story,
  );
}
