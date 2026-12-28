/**
 * @fileoverview Wire types, limits, topic catalog and ranking formula for the
 * Forums News Feed — stories submitted by members or highlighted by Debate AI
 * that debaters can browse, filter, and vote on.
 *
 * Kept framework-free so both the React UI (`./ui/ForumNewsFeed`) and the app's
 * D1 query layer (`apps/debate-web/lib/forums/news-queries.ts`) enforce the
 * exact same limits, topic ids and trending score.
 *
 * @module debate-comments/forums/news-types
 */

import type { ForumAuthor, ForumViewer } from "./types";

/** Maximum length of a news story headline, in characters. */
export const MAX_NEWS_TITLE_LENGTH = 160;

/** Maximum length of a news story summary, in characters. */
export const MAX_NEWS_SUMMARY_LENGTH = 600;

/** Maximum length of a story's source URL, in characters. */
export const MAX_NEWS_URL_LENGTH = 1000;

/** Maximum length of a story's source publication label, in characters. */
export const MAX_NEWS_SOURCE_LENGTH = 80;

/** Default page size for `GET /api/forums/news`. */
export const DEFAULT_NEWS_FEED_LIMIT = 20;

/** Maximum page size for `GET /api/forums/news`. */
export const MAX_NEWS_FEED_LIMIT = 50;

/** Maximum search query length for `GET /api/forums/news?q=`. */
export const MAX_NEWS_SEARCH_LENGTH = 100;

/** One topic bucket in the Forums News Feed. */
export interface ForumNewsTopicConfig {
  readonly id: string;
  readonly label: string;
  readonly description: string;
}

/**
 * Fixed topic list for the Forums News Feed. Ids are stored in
 * `forum_news_stories.topic`, so an id is never renamed — only its label.
 */
export const FORUM_NEWS_TOPICS = [
  {
    id: "topics",
    label: "Topics",
    description: "Resolution releases, topic analyses and current events shaping rounds.",
  },
  {
    id: "tournaments",
    label: "Tournaments",
    description: "Circuit results, bid updates, schedules and tournament recaps.",
  },
  {
    id: "research",
    label: "Research",
    description: "Evidence briefs, caselist drops and research workflows.",
  },
  {
    id: "formats",
    label: "Formats",
    description: "Policy, Lincoln-Douglas, Public Forum, Parli and Congress updates.",
  },
  {
    id: "community",
    label: "Community",
    description: "Squad spotlights, coaching notes and community announcements.",
  },
] as const satisfies readonly ForumNewsTopicConfig[];

export type ForumNewsTopicId = (typeof FORUM_NEWS_TOPICS)[number]["id"];

/** Default topic when a submitted story does not specify one. */
export const DEFAULT_FORUM_NEWS_TOPIC: ForumNewsTopicId = "community";

/** Narrows an untrusted value to a valid news topic id. */
export function isForumNewsTopicId(value: unknown): value is ForumNewsTopicId {
  return typeof value === "string" && FORUM_NEWS_TOPICS.some((topic) => topic.id === value);
}

/** Topic config for one id, or `undefined` if unknown. */
export function forumNewsTopicConfig(id: string | null | undefined): ForumNewsTopicConfig | undefined {
  return FORUM_NEWS_TOPICS.find((topic) => topic.id === id);
}

/** Display label for a news topic id; unknown ids fall back to the raw value. */
export function forumNewsTopicLabel(id: string): string {
  return forumNewsTopicConfig(id)?.label ?? id;
}

/**
 * Sort orders supported by the Forums News Feed:
 * - `trending` — time-decayed vote ranking so fresh stories with votes rise.
 * - `top` — highest vote count first.
 * - `new` — most recently shared first.
 */
export const FORUM_NEWS_SORTS = ["trending", "top", "new"] as const;

export type ForumNewsSort = (typeof FORUM_NEWS_SORTS)[number];

export const DEFAULT_FORUM_NEWS_SORT: ForumNewsSort = "trending";

/** Narrows an untrusted value to a valid news feed sort. */
export function isForumNewsSort(value: unknown): value is ForumNewsSort {
  return typeof value === "string" && (FORUM_NEWS_SORTS as readonly string[]).includes(value);
}

/** One story card in the Forums News Feed. */
export interface ForumNewsStory {
  id: string;
  title: string;
  summary: string;
  /** Optional external (`https://...`) or internal (`/...`) link for the story. */
  url: string | null;
  /** Publication or domain label shown beside the headline. */
  sourceName: string;
  topic: ForumNewsTopicId;
  author: ForumAuthor;
  /** Total member upvotes on this story. */
  voteCount: number;
  /** Whether the signed-in viewer has upvoted this story. */
  viewerHasVoted: boolean;
  /** Highlighted by Debate AI staff. */
  featured: boolean;
  /** Unix seconds. */
  createdAt: number;
}

/** Response shape for `GET /api/forums/news`. */
export interface ForumNewsFeedResponse {
  stories: ForumNewsStory[];
  viewer: ForumViewer | null;
  nextCursor: string | null;
  topic: ForumNewsTopicId | null;
  sort: ForumNewsSort;
  q?: string | null;
}

/** Response shape for `POST /api/forums/news/:storyId/vote`. */
export interface ForumNewsVoteResult {
  storyId: string;
  voted: boolean;
  voteCount: number;
}

/**
 * Deterministic time-decay gravity score for `trending` order.
 *
 * Fresh stories start on a level footing (`voteCount + 1`), and each upvote
 * lifts a story above older entries while older stories gently cool off.
 */
export function storyTrendingScore(voteCount: number, createdAtSeconds: number, nowSeconds: number): number {
  const ageHours = Math.max(0, (nowSeconds - createdAtSeconds) / 3600);
  const votes = Math.max(0, Number.isFinite(voteCount) ? voteCount : 0);
  return (votes + 1) / Math.pow(ageHours + 2, 1.5);
}

/**
 * Derives a clean publication label when the submitter leaves `sourceName`
 * empty: internal paths read as `"Debate AI"`, external URLs use their bare
 * hostname (without `www.`), and linkless stories read as `"Community"`.
 */
export function deriveSourceName(url: string | null | undefined, explicit?: string | null): string {
  const custom = typeof explicit === "string" ? explicit.trim() : "";
  if (custom.length > 0) return custom;
  const trimmedUrl = typeof url === "string" ? url.trim() : "";
  if (!trimmedUrl) return "Community";
  if (trimmedUrl.startsWith("/")) return "Debate AI";
  try {
    const parsed = new URL(trimmedUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.hostname.replace(/^www\./i, "") || "Web";
    }
  } catch {
    // Unparseable URL falls back to a neutral label; validation rejects bad URLs on write.
  }
  return "Community";
}

/** Accessible vote count text: `"0 votes"`, `"1 vote"`, `"14 votes"`. */
export function voteCountLabel(voteCount: number): string {
  return voteCount === 1 ? "1 vote" : `${voteCount} votes`;
}
