/**
 * @fileoverview Request and form validation for the Forums News Feed API.
 *
 * Pure validation helpers shared by the API routes and the story composer so
 * client limits and server rejections cannot drift.
 *
 * @module debate-comments/forums/news-validation
 */

import {
  DEFAULT_FORUM_NEWS_SORT,
  DEFAULT_FORUM_NEWS_TOPIC,
  DEFAULT_NEWS_FEED_LIMIT,
  MAX_NEWS_FEED_LIMIT,
  MAX_NEWS_SEARCH_LENGTH,
  MAX_NEWS_SOURCE_LENGTH,
  MAX_NEWS_SUMMARY_LENGTH,
  MAX_NEWS_TITLE_LENGTH,
  MAX_NEWS_URL_LENGTH,
  deriveSourceName,
  isForumNewsSort,
  isForumNewsTopicId,
  type ForumNewsSort,
  type ForumNewsTopicId,
} from "./news-types";
import { isThreadId, type Parsed } from "./validation";

/** True when `value` is shaped like a news story UUID. */
export function isNewsStoryId(value: unknown): value is string {
  return isThreadId(value);
}

/** Validates a story id route param before hitting D1. */
export function parseNewsStoryId(raw: unknown): Parsed<string> {
  if (!isNewsStoryId(raw)) {
    return { ok: false, error: "That is not a news story." };
  }
  return { ok: true, value: raw };
}

/** Validates a story headline: trimmed, 1..`MAX_NEWS_TITLE_LENGTH` chars. */
export function parseNewsTitle(raw: unknown): Parsed<string> {
  if (typeof raw !== "string") {
    return { ok: false, error: "A story needs a headline." };
  }
  const value = raw.trim();
  if (value.length === 0) {
    return { ok: false, error: "A story needs a headline." };
  }
  if (value.length > MAX_NEWS_TITLE_LENGTH) {
    return { ok: false, error: `Headlines are limited to ${MAX_NEWS_TITLE_LENGTH} characters.` };
  }
  return { ok: true, value };
}

/** Validates a story summary: trimmed, 1..`MAX_NEWS_SUMMARY_LENGTH` chars. */
export function parseNewsSummary(raw: unknown): Parsed<string> {
  if (typeof raw !== "string") {
    return { ok: false, error: "Add a short summary so debaters know why it matters." };
  }
  const value = raw.trim();
  if (value.length === 0) {
    return { ok: false, error: "Add a short summary so debaters know why it matters." };
  }
  if (value.length > MAX_NEWS_SUMMARY_LENGTH) {
    return { ok: false, error: `Summaries are limited to ${MAX_NEWS_SUMMARY_LENGTH} characters.` };
  }
  return { ok: true, value };
}

/**
 * Validates an optional story link.
 *
 * Only `https://`, `http://`, or a single-leading-slash relative path (`/...`,
 * never protocol-relative `//...`) is permitted, blocking `javascript:`,
 * `data:`, and other unsafe schemes at write time.
 */
export function parseNewsUrl(raw: unknown): Parsed<string | null> {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw !== "string") {
    return { ok: false, error: "Story links must be a valid URL." };
  }
  const value = raw.trim();
  if (value.length === 0) return { ok: true, value: null };
  if (value.length > MAX_NEWS_URL_LENGTH) {
    return { ok: false, error: `Links are limited to ${MAX_NEWS_URL_LENGTH} characters.` };
  }
  if (value.startsWith("/")) {
    if (value.startsWith("//") || /\s/.test(value)) {
      return { ok: false, error: "Enter a valid http(s) link or site path." };
    }
    return { ok: true, value };
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, error: "Story links must start with http://, https://, or /." };
    }
    if (!parsed.hostname) {
      return { ok: false, error: "Enter a valid http(s) link." };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false, error: "Enter a valid http(s) link or site path." };
  }
}

/** Validates an optional publication/source label, deriving a fallback from `url` when empty. */
export function parseNewsSourceName(raw: unknown, url: string | null): Parsed<string> {
  if (raw !== undefined && raw !== null && typeof raw !== "string") {
    return { ok: false, error: "Source name must be text." };
  }
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (trimmed.length > MAX_NEWS_SOURCE_LENGTH) {
    return { ok: false, error: `Source names are limited to ${MAX_NEWS_SOURCE_LENGTH} characters.` };
  }
  return { ok: true, value: deriveSourceName(url, trimmed) };
}

/** Validates the topic on story creation; defaults to `community` when omitted. */
export function parseNewsTopic(raw: unknown): Parsed<ForumNewsTopicId> {
  if (raw === null || raw === undefined || raw === "") {
    return { ok: true, value: DEFAULT_FORUM_NEWS_TOPIC };
  }
  if (!isForumNewsTopicId(raw)) {
    return { ok: false, error: "That is not a news topic." };
  }
  return { ok: true, value: raw };
}

/** Validates the `topic` filter on `GET /api/forums/news`; absent or `all` returns `null`. */
export function parseNewsFeedTopic(raw: unknown): Parsed<ForumNewsTopicId | null> {
  if (raw === null || raw === undefined || raw === "" || raw === "all") {
    return { ok: true, value: null };
  }
  if (!isForumNewsTopicId(raw)) {
    return { ok: false, error: "That is not a news topic." };
  }
  return { ok: true, value: raw };
}

/** Validates the `sort` query param; unknown values fall back to `trending`. */
export function parseNewsFeedSort(raw: unknown): ForumNewsSort {
  return isForumNewsSort(raw) ? raw : DEFAULT_FORUM_NEWS_SORT;
}

/** Validates and clamps `limit`; non-numeric values fall back to the default page size. */
export function parseNewsFeedLimit(raw: unknown): number {
  if (raw === null || raw === undefined || raw === "") return DEFAULT_NEWS_FEED_LIMIT;
  const value = typeof raw === "string" ? Number(raw) : raw;
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_NEWS_FEED_LIMIT;
  const rounded = Math.floor(value);
  if (rounded < 1) return 1;
  return Math.min(rounded, MAX_NEWS_FEED_LIMIT);
}

/** Normalizes a search query: collapses whitespace and caps length. */
export function parseNewsSearchQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.replace(/\s+/g, " ").trim().slice(0, MAX_NEWS_SEARCH_LENGTH);
  return value.length > 0 ? value : null;
}
