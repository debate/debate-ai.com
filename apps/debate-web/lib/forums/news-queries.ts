/**
 * @fileoverview Lightweight D1 read and write queries for the Forums News Feed
 * (`forum_news_stories` and `forum_news_story_votes`).
 *
 * Keeps reads small and indexed:
 * - `new` and `top` orders walk keyset cursors directly through
 *   `idx_forum_news_stories_created` and `idx_forum_news_stories_votes` using
 *   `limit + 1` (no `COUNT(*)` scan).
 * - `trending` reads a bounded candidate window (`MAX_TRENDING_CANDIDATES`)
 *   and scores with the shared `storyTrendingScore` formula so client and
 *   server agree on the ranking.
 * - `viewerHasVoted` uses a correlated `EXISTS` subquery on the vote table's
 *   primary key `(story_id, user_id)` rather than a fan-out join.
 * - Every vote toggle recomputes `vote_count` from `COUNT(*)` so concurrent
 *   clicks cannot drift.
 *
 * @module lib/forums/news-queries
 */

import { and, desc, eq, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import {
  DEFAULT_FORUM_NEWS_SORT,
  DEFAULT_FORUM_NEWS_TOPIC,
  isForumNewsTopicId,
  storyTrendingScore,
  type ForumNewsFeedResponse,
  type ForumNewsSort,
  type ForumNewsStory,
  type ForumNewsTopicId,
  type ForumNewsVoteResult,
} from "@debate-ai/comments/forums/news-types";
import { isNewsStoryId } from "@debate-ai/comments/forums/news-validation";
import type { Parsed } from "@debate-ai/comments/forums/validation";

import type { getDBFromContext } from "@/lib/database/context";
import { forumNewsStories, forumNewsStoryVotes, user } from "@/lib/database/schema";
import type { ForumResult } from "./access";
import { hydrateViewer, toWireTime } from "./queries";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

/** Upper bound on rows read to rank a `trending` page on D1. */
export const MAX_TRENDING_CANDIDATES = 200;

interface StoryRow {
  id: string;
  title: string;
  summary: string;
  url: string | null;
  sourceName: string;
  topic: string;
  authorId: string | null;
  authorName: string;
  userName: string | null;
  userImage: string | null;
  voteCount: number;
  viewerHasVoted: number | boolean | null;
  featuredAt: Date | null;
  createdAt: Date;
}

function nowSeconds(now?: number): number {
  return now ?? Math.floor(Date.now() / 1000);
}

function containsPattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

const storyColumns = (viewerId: string | null | undefined) => ({
  id: forumNewsStories.id,
  title: forumNewsStories.title,
  summary: forumNewsStories.summary,
  url: forumNewsStories.url,
  sourceName: forumNewsStories.sourceName,
  topic: forumNewsStories.topic,
  authorId: forumNewsStories.authorId,
  authorName: forumNewsStories.authorName,
  userName: user.name,
  userImage: user.image,
  voteCount: forumNewsStories.voteCount,
  viewerHasVoted: viewerId
    ? sql<number>`exists (select 1 from ${forumNewsStoryVotes} where ${forumNewsStoryVotes.storyId} = ${forumNewsStories.id} and ${forumNewsStoryVotes.userId} = ${viewerId})`
    : sql<number>`0`,
  featuredAt: forumNewsStories.featuredAt,
  createdAt: forumNewsStories.createdAt,
});

function toStory(row: StoryRow): ForumNewsStory {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    url: row.url ?? null,
    sourceName: row.sourceName || "Debate AI",
    topic: isForumNewsTopicId(row.topic) ? row.topic : DEFAULT_FORUM_NEWS_TOPIC,
    author: {
      id: row.authorId ?? "editorial",
      name: row.userName ?? row.authorName ?? "Debate AI",
      imageUrl: row.userImage ?? null,
    },
    voteCount: Number(row.voteCount ?? 0),
    viewerHasVoted: Boolean(Number(row.viewerHasVoted ?? 0)),
    featured: row.featuredAt !== null,
    createdAt: toWireTime(row.createdAt),
  };
}

/** Opaque pagination cursor for the Forums News Feed. */
export type ForumNewsCursor =
  | { kind: "new"; at: number; id: string }
  | { kind: "top"; votes: number; at: number; id: string }
  | { kind: "trending"; offset: number };

function encodeBase64Url(raw: string): string {
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Encodes a news feed cursor as an opaque base64url string. */
export function encodeNewsCursor(cursor: ForumNewsCursor): string {
  if (cursor.kind === "trending") {
    return encodeBase64Url(`o.${cursor.offset}`);
  }
  if (cursor.kind === "top") {
    return encodeBase64Url(`t.${cursor.votes}.${cursor.at}.${cursor.id}`);
  }
  return encodeBase64Url(`n.${cursor.at}.${cursor.id}`);
}

/** Decodes a news feed cursor and checks that it matches `sort`. */
export function decodeNewsCursor(raw: unknown, sort: ForumNewsSort): Parsed<ForumNewsCursor | null> {
  if (raw === null || raw === undefined || raw === "") {
    return { ok: true, value: null };
  }
  if (typeof raw !== "string") {
    return { ok: false, error: "That is not a page of the news feed." };
  }

  let decoded: string;
  try {
    decoded = atob(raw.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return { ok: false, error: "That is not a page of the news feed." };
  }

  const parts = decoded.split(".");
  if (sort === "trending") {
    if (parts.length !== 2 || parts[0] !== "o") {
      return { ok: false, error: "That is not a page of the news feed." };
    }
    const offset = Number(parts[1]);
    if (!Number.isInteger(offset) || offset < 0 || offset > MAX_TRENDING_CANDIDATES) {
      return { ok: false, error: "That is not a page of the news feed." };
    }
    return { ok: true, value: { kind: "trending", offset } };
  }

  if (sort === "top") {
    if (parts.length !== 4 || parts[0] !== "t") {
      return { ok: false, error: "That is not a page of the news feed." };
    }
    const votes = Number(parts[1]);
    const at = Number(parts[2]);
    const id = parts[3];
    if (!Number.isInteger(votes) || votes < 0 || !Number.isFinite(at) || !isNewsStoryId(id)) {
      return { ok: false, error: "That is not a page of the news feed." };
    }
    return { ok: true, value: { kind: "top", votes, at, id } };
  }

  if (parts.length !== 3 || parts[0] !== "n") {
    return { ok: false, error: "That is not a page of the news feed." };
  }
  const at = Number(parts[1]);
  const id = parts[2];
  if (!Number.isFinite(at) || !isNewsStoryId(id)) {
    return { ok: false, error: "That is not a page of the news feed." };
  }
  return { ok: true, value: { kind: "new", at, id } };
}

function afterNewsCursor(cursor: ForumNewsCursor): SQL | undefined {
  if (cursor.kind === "trending") return undefined;
  if (cursor.kind === "top") {
    const at = new Date(cursor.at * 1000);
    return or(
      lt(forumNewsStories.voteCount, cursor.votes),
      and(eq(forumNewsStories.voteCount, cursor.votes), lt(forumNewsStories.createdAt, at)),
      and(
        eq(forumNewsStories.voteCount, cursor.votes),
        eq(forumNewsStories.createdAt, at),
        lt(forumNewsStories.id, cursor.id),
      ),
    );
  }
  const at = new Date(cursor.at * 1000);
  return or(
    lt(forumNewsStories.createdAt, at),
    and(eq(forumNewsStories.createdAt, at), lt(forumNewsStories.id, cursor.id)),
  );
}

/** Lists one page of Forums News Feed stories in the requested sort order. */
export async function listForumNewsStories(
  db: Db,
  {
    limit,
    cursor,
    viewerId,
    canModerate = false,
    topic = null,
    sort = DEFAULT_FORUM_NEWS_SORT,
    q = null,
    now,
  }: {
    limit: number;
    cursor: ForumNewsCursor | null;
    viewerId?: string | null;
    canModerate?: boolean;
    topic?: ForumNewsTopicId | null;
    sort?: ForumNewsSort;
    q?: string | null;
    /** Unix seconds; overridable in tests. */
    now?: number;
  },
): Promise<ForumNewsFeedResponse> {
  const at = nowSeconds(now);
  const search = q
    ? or(
        sql`${forumNewsStories.title} like ${containsPattern(q)} escape '\\'`,
        sql`${forumNewsStories.summary} like ${containsPattern(q)} escape '\\'`,
        sql`${forumNewsStories.sourceName} like ${containsPattern(q)} escape '\\'`,
      )
    : undefined;

  const baseWhere = and(
    isNull(forumNewsStories.deletedAt),
    topic ? eq(forumNewsStories.topic, topic) : undefined,
    search,
  );

  if (sort === "trending") {
    const offset = cursor?.kind === "trending" ? cursor.offset : 0;
    const candidates = (await db
      .select(storyColumns(viewerId))
      .from(forumNewsStories)
      .leftJoin(user, eq(forumNewsStories.authorId, user.id))
      .where(baseWhere)
      .orderBy(desc(forumNewsStories.createdAt), desc(forumNewsStories.id))
      .limit(MAX_TRENDING_CANDIDATES)) as StoryRow[];

    const ranked = candidates
      .map((row) => {
        const story = toStory(row);
        return {
          story,
          score: storyTrendingScore(story.voteCount, story.createdAt, at),
        };
      })
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.story.voteCount !== a.story.voteCount) return b.story.voteCount - a.story.voteCount;
        if (b.story.createdAt !== a.story.createdAt) return b.story.createdAt - a.story.createdAt;
        return b.story.id.localeCompare(a.story.id);
      });

    const page = ranked.slice(offset, offset + limit).map((entry) => entry.story);
    const nextOffset = offset + page.length;
    const hasMore = nextOffset < ranked.length;

    return {
      stories: page,
      viewer: await hydrateViewer(db, viewerId, canModerate),
      nextCursor: hasMore ? encodeNewsCursor({ kind: "trending", offset: nextOffset }) : null,
      topic,
      sort,
      q,
    };
  }

  const rows = (await db
    .select(storyColumns(viewerId))
    .from(forumNewsStories)
    .leftJoin(user, eq(forumNewsStories.authorId, user.id))
    .where(and(baseWhere, cursor ? afterNewsCursor(cursor) : undefined))
    .orderBy(
      ...(sort === "top"
        ? [desc(forumNewsStories.voteCount), desc(forumNewsStories.createdAt), desc(forumNewsStories.id)]
        : [desc(forumNewsStories.createdAt), desc(forumNewsStories.id)]),
    )
    .limit(limit + 1)) as StoryRow[];

  const page = rows.slice(0, limit).map(toStory);
  const last = page.at(-1);
  const hasMore = rows.length > limit;

  const nextCursor =
    hasMore && last
      ? sort === "top"
        ? encodeNewsCursor({ kind: "top", votes: last.voteCount, at: last.createdAt, id: last.id })
        : encodeNewsCursor({ kind: "new", at: last.createdAt, id: last.id })
      : null;

  return {
    stories: page,
    viewer: await hydrateViewer(db, viewerId, canModerate),
    nextCursor,
    topic,
    sort,
    q,
  };
}

/** Reads a single live news story by id, or `null` if missing or soft-deleted. */
export async function getForumNewsStory(
  db: Db,
  { storyId, viewerId }: { storyId: string; viewerId?: string | null },
): Promise<ForumNewsStory | null> {
  if (!isNewsStoryId(storyId)) return null;
  const [row] = (await db
    .select(storyColumns(viewerId))
    .from(forumNewsStories)
    .leftJoin(user, eq(forumNewsStories.authorId, user.id))
    .where(and(eq(forumNewsStories.id, storyId), isNull(forumNewsStories.deletedAt)))
    .limit(1)) as StoryRow[];

  return row ? toStory(row) : null;
}

/** Inserts one story and returns it in the wire shape. */
export async function insertForumNewsStory(
  db: Db,
  {
    id,
    title,
    summary,
    url = null,
    sourceName,
    topic = DEFAULT_FORUM_NEWS_TOPIC,
    authorId,
    authorName,
  }: {
    id: string;
    title: string;
    summary: string;
    url?: string | null;
    sourceName: string;
    topic?: ForumNewsTopicId;
    authorId: string;
    authorName: string;
  },
): Promise<ForumNewsStory> {
  const now = new Date();
  await db.insert(forumNewsStories).values({
    id,
    title,
    summary,
    url,
    sourceName,
    topic,
    authorId,
    authorName,
    voteCount: 0,
    createdAt: now,
    updatedAt: now,
  });

  const created = await getForumNewsStory(db, { storyId: id, viewerId: authorId });
  if (!created) {
    throw new Error("The story could not be saved.");
  }
  return created;
}

/**
 * Toggles one member's upvote on a story and returns the settled state.
 *
 * Re-reads `count(*)` from `forum_news_story_votes` and writes it back to
 * `forum_news_stories.vote_count` rather than incrementing, so concurrent
 * requests settle on an exact row-backed tally.
 */
export async function toggleForumNewsStoryVote(
  db: Db,
  { storyId, userId }: { storyId: string; userId: string },
): Promise<Parsed<ForumNewsVoteResult>> {
  if (!isNewsStoryId(storyId)) {
    return { ok: false, error: "That is not a news story." };
  }

  const [target] = await db
    .select({ id: forumNewsStories.id })
    .from(forumNewsStories)
    .where(and(eq(forumNewsStories.id, storyId), isNull(forumNewsStories.deletedAt)))
    .limit(1);
  if (!target) {
    return { ok: false, error: "That story no longer exists." };
  }

  const existing = await db
    .select({ userId: forumNewsStoryVotes.userId })
    .from(forumNewsStoryVotes)
    .where(and(eq(forumNewsStoryVotes.storyId, storyId), eq(forumNewsStoryVotes.userId, userId)))
    .limit(1);

  const voted = existing.length === 0;
  if (voted) {
    await db.insert(forumNewsStoryVotes).values({ storyId, userId }).onConflictDoNothing();
  } else {
    await db
      .delete(forumNewsStoryVotes)
      .where(and(eq(forumNewsStoryVotes.storyId, storyId), eq(forumNewsStoryVotes.userId, userId)));
  }

  const [counted] = await db
    .select({ total: sql<number>`count(*)` })
    .from(forumNewsStoryVotes)
    .where(eq(forumNewsStoryVotes.storyId, storyId));
  const voteCount = Number(counted?.total ?? 0);

  await db
    .update(forumNewsStories)
    .set({ voteCount })
    .where(eq(forumNewsStories.id, storyId));

  return { ok: true, value: { storyId, voted, voteCount } };
}

/** Soft-deletes a story; allowed for its author or a forum moderator. */
export async function deleteForumNewsStory(
  db: Db,
  { storyId, userId, canModerate = false }: { storyId: string; userId: string; canModerate?: boolean },
): Promise<ForumResult<{ id: string }>> {
  if (!isNewsStoryId(storyId)) {
    return { ok: false, status: 404, error: "That is not a news story." };
  }

  const [target] = await db
    .select({ id: forumNewsStories.id, authorId: forumNewsStories.authorId })
    .from(forumNewsStories)
    .where(and(eq(forumNewsStories.id, storyId), isNull(forumNewsStories.deletedAt)))
    .limit(1);

  if (!target) {
    return { ok: false, status: 404, error: "That story no longer exists." };
  }

  if (target.authorId !== userId && !canModerate) {
    return { ok: false, status: 403, error: "Only the author or a moderator can remove this story." };
  }

  const now = new Date();
  await db
    .update(forumNewsStories)
    .set({ deletedAt: now, updatedAt: now })
    .where(eq(forumNewsStories.id, storyId));

  return { ok: true, value: { id: storyId } };
}
