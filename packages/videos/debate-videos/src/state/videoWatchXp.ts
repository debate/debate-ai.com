/**
 * @fileoverview Awards Debater Level XP when a library video is watched past
 * 20%. Idempotent per video: each `videoId` pays once on this device via a
 * local paid-set, then dispatches `debate-ai:debater-activity` with kind
 * `video_watched` (+1 XP). The app shell's Debater Level listener records it
 * — videos stay free of a `@debate-ai/community` dependency.
 *
 * @module state/videoWatchXp
 */

/** localStorage key holding video ids that already paid Debater Level XP. */
export const PAID_VIDEO_WATCH_XP_KEY = "debaterLevelPaidVideoWatches";

/** Activity kind the Debater Level store records for a ≥20% watch. */
export const VIDEO_WATCHED_ACTIVITY_KIND = "video_watched";

/** Watch percent at or above which Debater Level XP is awarded. */
export const VIDEO_WATCH_XP_PERCENT = 20;

function readPaidIds(): Set<string> {
  if (typeof localStorage === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(PAID_VIDEO_WATCH_XP_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(list) ? list.filter((id): id is string => typeof id === "string" && id.trim() !== "") : []);
  } catch {
    return new Set();
  }
}

function writePaidIds(ids: Set<string>): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(PAID_VIDEO_WATCH_XP_KEY, JSON.stringify([...ids]));
  } catch {
    // Storage full or blocked — the award simply is not remembered as paid.
  }
}

/**
 * Whether this video has already paid Debater Level XP on this device.
 *
 * @param videoId - Library video id.
 */
export function hasPaidVideoWatchXp(videoId: string): boolean {
  const id = videoId.trim();
  return id !== "" && readPaidIds().has(id);
}

/**
 * Awards +1 Debater Level XP once watch progress crosses
 * {@link VIDEO_WATCH_XP_PERCENT}, at most once per video on this device.
 *
 * @param videoId - Library video id.
 * @param percent - 0–100 watch percent from {@link watchPercent}.
 * @returns `true` when an XP event was dispatched.
 */
export function maybeAwardVideoWatchXp(videoId: string, percent: number): boolean {
  const id = videoId.trim();
  if (!id) return false;
  if (!Number.isFinite(percent) || percent < VIDEO_WATCH_XP_PERCENT) return false;

  const paid = readPaidIds();
  if (paid.has(id)) return false;
  paid.add(id);
  writePaidIds(paid);

  if (typeof window !== "undefined" && typeof CustomEvent !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("debate-ai:debater-activity", {
        detail: { kind: VIDEO_WATCHED_ACTIVITY_KIND, count: 1 },
      }),
    );
  }
  return true;
}

/** Test helper: clears the paid-video set. */
export function resetPaidVideoWatchXp(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(PAID_VIDEO_WATCH_XP_KEY);
  } catch {
    // ignore
  }
}
