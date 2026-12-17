/**
 * Awards Debater Level XP when an article in extension reading mode is
 * scrolled past 20%. Idempotent per article URL on this device via a local
 * paid-set, then records `article_read` (or dispatches the activity event).
 * The XP `count` is the article's reading-difficulty band from
 * `@debate-ai/reading-mode`'s `articleReadXpCount`.
 *
 * Known gaps: the paid URL set is device-local (like video watches); XP lands
 * in the host origin's `debaterLevel` localStorage and syncs when tool-record
 * sync runs (extension Options / DebateApp).
 *
 * @module state/articleReadXp
 */

import { recordDebaterActivity } from "./debaterLevel";

/** localStorage key holding article URLs that already paid Debater Level XP. */
export const PAID_ARTICLE_READ_XP_KEY = "debaterLevelPaidArticleReads";

/** Activity kind the Debater Level store records for a ≥20% article scroll. */
export const ARTICLE_READ_ACTIVITY_KIND = "article_read" as const;

/** Scroll percent at or above which Debater Level XP is awarded. */
export const ARTICLE_READ_XP_PERCENT = 20;

/** Soft cap so the paid set cannot grow without bound on a busy research device. */
const PAID_ARTICLE_READ_XP_CAP = 500;

/**
 * Canonical key for an article URL: trim, drop hash, drop trailing slash.
 * Empty input stays empty (no award).
 */
export function articleReadXpKey(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    parsed.hash = "";
    let href = parsed.href;
    if (href.endsWith("/") && parsed.pathname !== "/") {
      href = href.slice(0, -1);
    }
    return href;
  } catch {
    return trimmed.replace(/#.*$/, "").replace(/\/$/, "");
  }
}

/**
 * How far through a scroll container the reader has scrolled (0–100).
 * A short article that fits without scrolling counts as 100%.
 */
export function articleScrollPercent(el: {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}): number {
  const max = el.scrollHeight - el.clientHeight;
  if (!Number.isFinite(max) || max <= 0) return 100;
  return Math.min(100, Math.max(0, (el.scrollTop / max) * 100));
}

function readPaidIds(): Set<string> {
  if (typeof localStorage === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(PAID_ARTICLE_READ_XP_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(
      Array.isArray(list)
        ? list.filter((id): id is string => typeof id === "string" && id.trim() !== "")
        : [],
    );
  } catch {
    return new Set();
  }
}

function writePaidIds(ids: Set<string>): void {
  if (typeof localStorage === "undefined") return;
  try {
    let list = [...ids];
    if (list.length > PAID_ARTICLE_READ_XP_CAP) {
      list = list.slice(list.length - PAID_ARTICLE_READ_XP_CAP);
    }
    localStorage.setItem(PAID_ARTICLE_READ_XP_KEY, JSON.stringify(list));
  } catch {
    // Storage full or blocked — the award simply is not remembered as paid.
  }
}

/**
 * Whether this article URL has already paid Debater Level XP on this device.
 *
 * @param articleUrl - Canonical or raw article URL.
 */
export function hasPaidArticleReadXp(articleUrl: string): boolean {
  const id = articleReadXpKey(articleUrl);
  return id !== "" && readPaidIds().has(id);
}

/**
 * Awards Debater Level XP once scroll progress crosses
 * {@link ARTICLE_READ_XP_PERCENT}, at most once per article URL on this device.
 *
 * @param articleUrl - Article URL (normalized via {@link articleReadXpKey}).
 * @param percent - 0–100 scroll percent from {@link articleScrollPercent}.
 * @param xpCount - Multiplier from reading difficulty (`articleReadXpCount`); defaults to 1.
 * @returns `true` when XP was recorded.
 */
export function maybeAwardArticleReadXp(
  articleUrl: string,
  percent: number,
  xpCount = 1,
): boolean {
  const id = articleReadXpKey(articleUrl);
  if (!id) return false;
  if (!Number.isFinite(percent) || percent < ARTICLE_READ_XP_PERCENT) return false;
  const count =
    typeof xpCount === "number" && Number.isFinite(xpCount) && xpCount > 0
      ? Math.floor(xpCount)
      : 1;

  const paid = readPaidIds();
  if (paid.has(id)) return false;
  paid.add(id);
  writePaidIds(paid);

  recordDebaterActivity(ARTICLE_READ_ACTIVITY_KIND, count);
  return true;
}

/** Test helper: clears the paid-article set. */
export function resetPaidArticleReadXp(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(PAID_ARTICLE_READ_XP_KEY);
  } catch {
    // ignore
  }
}
