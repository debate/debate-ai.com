/**
 * @fileoverview Request validation for the forum API.
 *
 * A thread is two pieces of free text and a cursor, and all three reach a
 * query — so the limits live here, apart from the route handlers, for the same
 * reason the comment API's do: a limit enforced in two places is two limits
 * that will drift, and the one that drifts is the one nobody reads.
 *
 * Nothing here talks to the database. A cursor that names no thread is
 * rejected by shape, not by a lookup — the one question that needs a query
 * (does this thread exist) is the route's to answer.
 *
 * @module debate-comments/forums/validation
 */

import {
  DEFAULT_FORUM_CATEGORY,
  DEFAULT_FORUM_SORT,
  isForumCategoryId,
  isForumReaction,
  isForumReportReason,
  isForumSort,
  type ForumCategoryId,
  type ForumReactionEmoji,
  type ForumReactionTarget,
  type ForumReportReason,
  type ForumSort,
  type ForumThreadUpdate,
  DEFAULT_FEED_LIMIT,
  MAX_FEED_LIMIT,
  MAX_FORUM_SEARCH_LENGTH,
  MAX_REPORT_DETAILS_LENGTH,
  MAX_THREAD_BODY_LENGTH,
  MAX_THREAD_TITLE_LENGTH,
} from "./types";
/** A parsed request field: the value, or the message to send back. */
export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };


/**
 * The shared limits, re-exported from the web package's wire types rather than
 * restated: the UI needs them to cap its inputs and to label its counters, and
 * a second copy of `140` here is a number that will one day differ from the
 * one the composer enforces.
 */
export {
  DEFAULT_FEED_LIMIT,
  MAX_FEED_LIMIT,
  MAX_THREAD_BODY_LENGTH,
  MAX_THREAD_TITLE_LENGTH,
};

/** The UUIDs the API mints, checked before a cursor or id costs a query. */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True for a value shaped like one of the ids {@link parseThreadId} accepts. */
export function isThreadId(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/**
 * Reads a thread title: trimmed, and between one character and
 * {@link MAX_THREAD_TITLE_LENGTH}.
 *
 * Trimming before the length check is deliberate, for the reason it is in
 * `lib/comments/validation.ts`: a title of 140 characters and 140 spaces is
 * not a title, it is a way around the limit, and it would otherwise be stored,
 * shipped to every reader of the feed, and rendered as a blank row.
 */
export function parseThreadTitle(raw: unknown): Parsed<string> {
  if (typeof raw !== "string") {
    return { ok: false, error: "A thread needs a title." };
  }

  const value = raw.trim();
  if (value.length === 0) {
    return { ok: false, error: "A thread needs a title." };
  }
  if (value.length > MAX_THREAD_TITLE_LENGTH) {
    return {
      ok: false,
      error: `Titles are limited to ${MAX_THREAD_TITLE_LENGTH} characters.`,
    };
  }

  return { ok: true, value };
}

/** Reads an opening post: trimmed, and between one character and {@link MAX_THREAD_BODY_LENGTH}. */
export function parseThreadBody(raw: unknown): Parsed<string> {
  if (typeof raw !== "string") {
    return { ok: false, error: "A thread needs an opening post." };
  }

  const value = raw.trim();
  if (value.length === 0) {
    return { ok: false, error: "A thread needs an opening post." };
  }
  if (value.length > MAX_THREAD_BODY_LENGTH) {
    return {
      ok: false,
      error: `Posts are limited to ${MAX_THREAD_BODY_LENGTH.toLocaleString()} characters.`,
    };
  }

  return { ok: true, value };
}

/** Reads a thread id off a route param. */
export function parseThreadId(raw: unknown): Parsed<string> {
  if (!isThreadId(raw)) {
    return { ok: false, error: "That is not a thread." };
  }
  return { ok: true, value: raw };
}

/**
 * Reads the feed's page size.
 *
 * A non-numeric or out-of-range limit falls back to the default rather than
 * failing the read: the limit is a hint about how much to send, not a claim
 * about what is being asked for, and a feed that 400s on `?limit=abc` teaches
 * a client that the feed is fragile.
 */
export function parseFeedLimit(raw: unknown): number {
  if (raw === null || raw === undefined || raw === "") return DEFAULT_FEED_LIMIT;

  const value = typeof raw === "string" ? Number(raw) : raw;
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_FEED_LIMIT;

  const rounded = Math.floor(value);
  if (rounded < 1) return 1;
  return Math.min(rounded, MAX_FEED_LIMIT);
}

/**
 * Reads the category a new thread is filed under. Absent means the default
 * board; anything else must be one of the fixed list, so a thread can never be
 * filed somewhere that has no page.
 */
export function parseThreadCategory(raw: unknown): Parsed<ForumCategoryId> {
  if (raw === null || raw === undefined || raw === "") {
    return { ok: true, value: DEFAULT_FORUM_CATEGORY };
  }
  if (!isForumCategoryId(raw)) {
    return { ok: false, error: "That is not a forum category." };
  }
  return { ok: true, value: raw };
}

/**
 * Reads the feed's category filter: absent (or `all`) is every board, a known
 * id is that board, and anything else is refused rather than read as "all" — a
 * mistyped board URL that silently showed the whole forum would look like a
 * category full of threads that do not belong in it.
 */
export function parseFeedCategory(raw: unknown): Parsed<ForumCategoryId | null> {
  if (raw === null || raw === undefined || raw === "" || raw === "all") {
    return { ok: true, value: null };
  }
  if (!isForumCategoryId(raw)) {
    return { ok: false, error: "That is not a forum category." };
  }
  return { ok: true, value: raw };
}

/** Reads the feed's order; an unknown order falls back to the default, like the limit. */
export function parseFeedSort(raw: unknown): ForumSort {
  return isForumSort(raw) ? raw : DEFAULT_FORUM_SORT;
}

/**
 * Reads a feed search: trimmed and whitespace-collapsed, `null` when empty, and
 * cut to {@link MAX_FORUM_SEARCH_LENGTH} rather than refused — a search is a
 * hint, like the limit.
 */
export function parseSearchQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.replace(/\s+/g, " ").trim().slice(0, MAX_FORUM_SEARCH_LENGTH);
  return value.length > 0 ? value : null;
}

/** Reads what a reaction or report is on. */
export function parseReactionTarget(raw: unknown): Parsed<ForumReactionTarget> {
  if (raw === "thread" || raw === "reply") return { ok: true, value: raw };
  return { ok: false, error: "Reactions go on a thread or a reply." };
}

/** Reads a reaction emoji; only the palette is accepted. */
export function parseReactionEmoji(raw: unknown): Parsed<ForumReactionEmoji> {
  if (isForumReaction(raw)) return { ok: true, value: raw };
  return { ok: false, error: "That reaction is not available." };
}

/** Reads a report: a reason from the list, and an optional note. */
export function parseReport(raw: { reason?: unknown; details?: unknown }): Parsed<{ reason: ForumReportReason; details: string }> {
  if (!isForumReportReason(raw.reason)) {
    return { ok: false, error: "Choose why you are reporting this." };
  }
  if (raw.details !== undefined && raw.details !== null && typeof raw.details !== "string") {
    return { ok: false, error: "The note must be text." };
  }
  const details = (raw.details ?? "").trim();
  if (details.length > MAX_REPORT_DETAILS_LENGTH) {
    return { ok: false, error: `Notes are limited to ${MAX_REPORT_DETAILS_LENGTH.toLocaleString()} characters.` };
  }
  return { ok: true, value: { reason: raw.reason, details } };
}

/**
 * Reads a `PATCH /api/forums/:id` body. Only the fields present are checked
 * and returned; who may change which field is the route's to decide.
 */
export function parseThreadUpdate(raw: Record<string, unknown>): Parsed<ForumThreadUpdate> {
  const update: ForumThreadUpdate = {};
  if (raw.title !== undefined) {
    const title = parseThreadTitle(raw.title);
    if (!title.ok) return title;
    update.title = title.value;
  }
  if (raw.body !== undefined) {
    const body = parseThreadBody(raw.body);
    if (!body.ok) return body;
    update.body = body.value;
  }
  if (raw.category !== undefined) {
    if (!isForumCategoryId(raw.category)) return { ok: false, error: "That is not a forum category." };
    update.category = raw.category;
  }
  for (const flag of ["pinned", "locked"] as const) {
    if (raw[flag] === undefined) continue;
    if (typeof raw[flag] !== "boolean") return { ok: false, error: `"${flag}" must be true or false.` };
    update[flag] = raw[flag];
  }
  if (Object.keys(update).length === 0) {
    return { ok: false, error: "Nothing to change." };
  }
  return { ok: true, value: update };
}
