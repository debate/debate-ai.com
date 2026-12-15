/**
 * @fileoverview Library results preferences: which debate-style and lecture
 * categories to hide from search/results listings. Kept as one JSON object so
 * account sync can mirror it like watch preferences.
 *
 * @module state/videoResultsPreferences
 */

import { notifyLocalRecordChange } from "./localRecordStore";
import { LECTURE_CATEGORIES } from "../data/lecture-classifier";
import { normalizeCategoryKey } from "../data/video-rows";
import { DEBATE_STYLE_ORDER, type DebateStyle } from "../types/videos";

/** Where results preferences live in `localStorage`. */
export const VIDEO_RESULTS_PREFERENCES_KEY = "debate-videos:results-preferences";

/** Canonical lecture-category keys the Hide categories dialog can toggle. */
export const HIDEABLE_LECTURE_CATEGORY_KEYS: readonly string[] = LECTURE_CATEGORIES.map((label) =>
  normalizeCategoryKey(label),
);

/** Remembered results-listing choices. */
export interface VideoResultsPreferences {
  /** Debate styles the user has chosen to hide from All Videos results. */
  hiddenStyles?: DebateStyle[];
  /**
   * Lecture category slugs to omit from All Videos results and the gallery
   * (see {@link normalizeCategoryKey}). Own-page access still works.
   */
  hiddenLectureCategories?: string[];
  /**
   * Epoch ms: uploads published at or before this no longer count as New
   * (result badges and category new-count pills). Set by Clear all new.
   */
  newBadgesSeenThroughMs?: number;
}

/** What a viewer who never chose gets. */
export const DEFAULT_VIDEO_RESULTS_PREFERENCES: Required<VideoResultsPreferences> = {
  hiddenStyles: [],
  hiddenLectureCategories: [],
  newBadgesSeenThroughMs: 0,
};

/** Whether an untrusted value is a known {@link DebateStyle}. */
export function isDebateStyle(value: unknown): value is DebateStyle {
  return typeof value === "number" && (DEBATE_STYLE_ORDER as readonly number[]).includes(value);
}

const HIDEABLE_LECTURE_KEY_SET = new Set(HIDEABLE_LECTURE_CATEGORY_KEYS);

/** Whether an untrusted value is a hideable lecture category slug. */
export function isHideableLectureCategoryKey(value: unknown): value is string {
  return typeof value === "string" && HIDEABLE_LECTURE_KEY_SET.has(normalizeCategoryKey(value));
}

/**
 * Keeps only valid choices from an untrusted value.
 *
 * @param value - Parsed store or account record.
 */
export function sanitizeVideoResultsPreferences(value: unknown): VideoResultsPreferences {
  if (typeof value !== "object" || value === null) return {};
  const record = value as Record<string, unknown>;
  const styles = Array.isArray(record.hiddenStyles)
    ? record.hiddenStyles.filter(isDebateStyle)
    : undefined;
  const lectureKeys = Array.isArray(record.hiddenLectureCategories)
    ? record.hiddenLectureCategories
        .filter(isHideableLectureCategoryKey)
        .map((key) => normalizeCategoryKey(key))
    : undefined;
  const out: VideoResultsPreferences = {};
  if (styles && styles.length) {
    out.hiddenStyles = [...new Set(styles)] as DebateStyle[];
  }
  if (lectureKeys && lectureKeys.length) {
    out.hiddenLectureCategories = HIDEABLE_LECTURE_CATEGORY_KEYS.filter((key) =>
      lectureKeys.includes(key),
    );
  }
  const seenThrough = record.newBadgesSeenThroughMs;
  if (typeof seenThrough === "number" && Number.isFinite(seenThrough) && seenThrough > 0) {
    out.newBadgesSeenThroughMs = Math.floor(seenThrough);
  }
  return out;
}

/** Cached snapshot for `useSyncExternalStore` — must be referentially stable. */
let cachedPreferences: Required<VideoResultsPreferences> | null = null;

/** Reads the stored preferences, falling back to defaults on any failure. */
export function readVideoResultsPreferences(): Required<VideoResultsPreferences> {
  if (cachedPreferences) return cachedPreferences;
  if (typeof localStorage === "undefined") {
    cachedPreferences = { ...DEFAULT_VIDEO_RESULTS_PREFERENCES };
    return cachedPreferences;
  }
  try {
    const raw = localStorage.getItem(VIDEO_RESULTS_PREFERENCES_KEY);
    if (!raw) {
      cachedPreferences = { ...DEFAULT_VIDEO_RESULTS_PREFERENCES };
      return cachedPreferences;
    }
    const sanitized = sanitizeVideoResultsPreferences(JSON.parse(raw));
    cachedPreferences = {
      hiddenStyles: sanitized.hiddenStyles ?? [],
      hiddenLectureCategories: sanitized.hiddenLectureCategories ?? [],
      newBadgesSeenThroughMs: sanitized.newBadgesSeenThroughMs ?? 0,
    };
    return cachedPreferences;
  } catch {
    cachedPreferences = { ...DEFAULT_VIDEO_RESULTS_PREFERENCES };
    return cachedPreferences;
  }
}

/**
 * Writes preferences and notifies this tab's listeners.
 *
 * @param next - Full preferences to store.
 */
export function writeVideoResultsPreferences(next: VideoResultsPreferences): void {
  const sanitized = sanitizeVideoResultsPreferences(next);
  cachedPreferences = {
    hiddenStyles: sanitized.hiddenStyles ?? [],
    hiddenLectureCategories: sanitized.hiddenLectureCategories ?? [],
    newBadgesSeenThroughMs: sanitized.newBadgesSeenThroughMs ?? 0,
  };
  const value = JSON.stringify(sanitized);
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(VIDEO_RESULTS_PREFERENCES_KEY, value);
    } catch {
      // Quota / private mode: keep the in-memory write via the notify below.
    }
  }
  notifyLocalRecordChange(VIDEO_RESULTS_PREFERENCES_KEY, value);
  for (const listener of listeners) listener();
}

/** Drops the cached snapshot so the next read re-parses storage (tests). */
export function resetVideoResultsPreferencesCache(): void {
  cachedPreferences = null;
}

/** Hidden debate styles as a Set. */
export function hiddenStyleSet(
  prefs: VideoResultsPreferences = readVideoResultsPreferences(),
): Set<DebateStyle> {
  return new Set(prefs.hiddenStyles ?? []);
}

/** Hidden lecture category slugs as a Set. */
export function hiddenLectureCategorySet(
  prefs: VideoResultsPreferences = readVideoResultsPreferences(),
): Set<string> {
  return new Set(prefs.hiddenLectureCategories ?? []);
}

/**
 * Toggles whether a debate style is hidden from results.
 *
 * @param style - Style to hide or show.
 * @param hidden - When true, hide it.
 */
export function setStyleHidden(style: DebateStyle, hidden: boolean): Required<VideoResultsPreferences> {
  const current = readVideoResultsPreferences();
  const set = new Set(current.hiddenStyles);
  if (hidden) set.add(style);
  else set.delete(style);
  const next: Required<VideoResultsPreferences> = {
    hiddenStyles: DEBATE_STYLE_ORDER.filter((s) => set.has(s)),
    hiddenLectureCategories: current.hiddenLectureCategories,
    newBadgesSeenThroughMs: current.newBadgesSeenThroughMs,
  };
  writeVideoResultsPreferences(next);
  return next;
}

/**
 * Toggles whether a lecture category is hidden from results.
 *
 * @param categoryKey - Canonical slug (see {@link normalizeCategoryKey}).
 * @param hidden - When true, hide it.
 */
export function setLectureCategoryHidden(
  categoryKey: string,
  hidden: boolean,
): Required<VideoResultsPreferences> {
  const key = normalizeCategoryKey(categoryKey);
  if (!HIDEABLE_LECTURE_KEY_SET.has(key)) {
    return readVideoResultsPreferences();
  }
  const current = readVideoResultsPreferences();
  const set = new Set(current.hiddenLectureCategories);
  if (hidden) set.add(key);
  else set.delete(key);
  const next: Required<VideoResultsPreferences> = {
    hiddenStyles: current.hiddenStyles,
    hiddenLectureCategories: HIDEABLE_LECTURE_CATEGORY_KEYS.filter((k) => set.has(k)),
    newBadgesSeenThroughMs: current.newBadgesSeenThroughMs,
  };
  writeVideoResultsPreferences(next);
  return next;
}

/**
 * Marks every currently-new upload as seen so result New badges and category
 * new-count pills clear (Clear all new). Later uploads still count as new.
 *
 * @param nowMs - Injectable clock, for tests.
 */
export function markAllNewBadgesSeen(nowMs: number = Date.now()): Required<VideoResultsPreferences> {
  const current = readVideoResultsPreferences();
  const next: Required<VideoResultsPreferences> = {
    hiddenStyles: current.hiddenStyles,
    hiddenLectureCategories: current.hiddenLectureCategories,
    newBadgesSeenThroughMs: Math.max(current.newBadgesSeenThroughMs, nowMs),
  };
  writeVideoResultsPreferences(next);
  return next;
}

/** Restores every results preference to its default. */
export function resetVideoResultsPreferences(): Required<VideoResultsPreferences> {
  writeVideoResultsPreferences({ ...DEFAULT_VIDEO_RESULTS_PREFERENCES });
  return { ...DEFAULT_VIDEO_RESULTS_PREFERENCES };
}

const listeners = new Set<() => void>();
let storageBound = false;

function invalidatePreferencesCache(): void {
  cachedPreferences = null;
  for (const listener of listeners) listener();
}

function ensureStorageBound(): void {
  if (storageBound || typeof window === "undefined") return;
  storageBound = true;
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === VIDEO_RESULTS_PREFERENCES_KEY) {
      invalidatePreferencesCache();
    }
  });
}

/**
 * Subscribes to preference changes.
 *
 * @param listener - Called after any change.
 */
export function subscribeToVideoResultsPreferences(listener: () => void): () => void {
  ensureStorageBound();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
