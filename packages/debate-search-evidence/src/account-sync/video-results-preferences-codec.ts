/**
 * @fileoverview Adapts library results preferences
 * (`@debate-ai/videos`'s `state/videoResultsPreferences.ts`, key
 * `debate-videos:results-preferences`) — one JSON object — to the
 * array-of-records shape `TOOL_RECORD_COLLECTIONS` syncs.
 *
 * Valid debate styles mirror `DEBATE_STYLE_ORDER` in the videos package
 * (repeated here so this leaf package does not import videos). Lecture
 * category slugs are accepted when they look like normalized keys; the
 * videos package re-sanitizes against its hideable list on read.
 *
 * Pure — no storage or network.
 *
 * @module account-sync/video-results-preferences-codec
 */

/** The one record's id; one set of results preferences per account. */
export const VIDEO_RESULTS_PREFERENCES_RECORD_ID = "preferences";

/** Numeric debate styles the library can hide from All Videos results. */
const DEBATE_STYLES: ReadonlySet<number> = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

/** Keeps only known style numbers from an untrusted list. */
function validHiddenStyles(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const out: number[] = [];
  for (const entry of value) {
    if (typeof entry === "number" && DEBATE_STYLES.has(entry) && !out.includes(entry)) {
      out.push(entry);
    }
  }
  return out;
}

/**
 * Keeps slug-shaped lecture category keys (lowercase letters, digits,
 * underscores). Unknown keys are fine here — the videos package drops them.
 */
function validHiddenLectureCategories(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const key = entry.trim().toLowerCase();
    if (!/^[a-z0-9_]+$/.test(key) || out.includes(key)) continue;
    out.push(key);
  }
  return out;
}

/** Positive finite epoch ms, or undefined when missing/invalid. */
function validSeenThroughMs(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return undefined;
  return Math.floor(value);
}

/** Valid preferences from an untrusted object. */
function validPreferences(value: unknown): {
  hiddenStyles?: number[];
  hiddenLectureCategories?: string[];
  newBadgesSeenThroughMs?: number;
} {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const record = value as {
    hiddenStyles?: unknown;
    hiddenLectureCategories?: unknown;
    newBadgesSeenThroughMs?: unknown;
  };
  const styles = validHiddenStyles(record.hiddenStyles);
  const lectureCategories = validHiddenLectureCategories(record.hiddenLectureCategories);
  const seenThrough = validSeenThroughMs(record.newBadgesSeenThroughMs);
  const out: {
    hiddenStyles?: number[];
    hiddenLectureCategories?: string[];
    newBadgesSeenThroughMs?: number;
  } = {};
  if (styles.length) out.hiddenStyles = styles;
  if (lectureCategories.length) out.hiddenLectureCategories = lectureCategories;
  if (seenThrough !== undefined) out.newBadgesSeenThroughMs = seenThrough;
  return out;
}

/** Wraps the stored object as one record; empty preferences yield no records. */
export function decodeVideoResultsPreferences(stored: unknown): unknown[] {
  const prefs = validPreferences(stored);
  if (Object.keys(prefs).length === 0) return [];
  return [{ id: VIDEO_RESULTS_PREFERENCES_RECORD_ID, ...prefs }];
}

/** Rebuilds the stored object from records. */
export function encodeVideoResultsPreferences(records: readonly unknown[]): unknown {
  for (const record of records) {
    if (typeof record !== "object" || record === null || Array.isArray(record)) continue;
    if ((record as { id?: unknown }).id !== VIDEO_RESULTS_PREFERENCES_RECORD_ID) continue;
    const prefs = validPreferences(record);
    if (Object.keys(prefs).length > 0) return prefs;
  }
  return null;
}

/** Merges local and remote preferences; the account wins on hide-set conflicts. */
export function mergeVideoResultsPreferences(local: unknown, remote: unknown): unknown {
  const left = validPreferences(local);
  const right = validPreferences(remote);
  const styles = validHiddenStyles([...(left.hiddenStyles ?? []), ...(right.hiddenStyles ?? [])]);
  // Remote's list wins when both set styles: prefer the account's current hide set.
  const hiddenStyles = right.hiddenStyles?.length ? right.hiddenStyles : styles;
  const lectureKeys = validHiddenLectureCategories([
    ...(left.hiddenLectureCategories ?? []),
    ...(right.hiddenLectureCategories ?? []),
  ]);
  const hiddenLectureCategories = right.hiddenLectureCategories?.length
    ? right.hiddenLectureCategories
    : lectureKeys;
  // Furthest "seen through" wins so Clear all new on either device sticks.
  const seenCandidates = [left.newBadgesSeenThroughMs, right.newBadgesSeenThroughMs].filter(
    (value): value is number => typeof value === "number",
  );
  const newBadgesSeenThroughMs = seenCandidates.length ? Math.max(...seenCandidates) : undefined;
  return {
    id: VIDEO_RESULTS_PREFERENCES_RECORD_ID,
    ...(hiddenStyles.length ? { hiddenStyles } : {}),
    ...(hiddenLectureCategories.length ? { hiddenLectureCategories } : {}),
    ...(newBadgesSeenThroughMs !== undefined ? { newBadgesSeenThroughMs } : {}),
  };
}
