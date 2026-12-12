/**
 * @fileoverview Videos whose yellow result "New" badge the user has dismissed
 * without (or before) watching. Category count badges and per-result badges
 * share this deny-list with watch history via {@link idsClearingNewBadges}.
 *
 * Guests keep it in `localStorage`; signed-in users sync the same records
 * (`debateVideosClearedNew`).
 *
 * @module state/videoNewBadgeDismissals
 */

import {
  mirrorToolRecordDelete,
  mirrorToolRecordSave,
  mirrorToolRecordsClear,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror";
import { requireSignIn } from "@debate-ai/research-evidence/src/account-sync/sign-in-prompt";
import { readLocalRecords, writeLocalRecords } from "./localRecordStore";
import {
  watchedIdsClearingNewBadges,
  watchHistoryById,
  type WatchHistoryEntry,
} from "./videoWatchHistory";

/** The `localStorage` key and sync collection for dismissed New badges. */
export const VIDEO_CLEARED_NEW_KEY = "debateVideosClearedNew";

/** A video whose New badge the user cleared by hand. */
export interface ClearedNewVideo {
  videoId: string;
  /** When it was cleared, ISO-8601. */
  clearedAt: string;
}

/**
 * Reads every cleared-new record, de-duplicating by video id.
 *
 * @returns Records, oldest first.
 */
export function listClearedNewVideos(): ClearedNewVideo[] {
  const byId = new Map<string, ClearedNewVideo>();
  for (const entry of readLocalRecords(VIDEO_CLEARED_NEW_KEY)) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const videoId = typeof record.videoId === "string" ? record.videoId.trim() : "";
    if (videoId === "") continue;
    const clearedAt =
      typeof record.clearedAt === "string" ? record.clearedAt : new Date(0).toISOString();
    byId.set(videoId, { videoId, clearedAt });
  }
  return [...byId.values()];
}

/** Cached id set for `useSyncExternalStore` — must be referentially stable. */
let cachedClearedIds: Set<string> | null = null;

/** Video ids whose New badge was dismissed by hand. */
export function clearedNewVideoIds(): Set<string> {
  if (cachedClearedIds) return cachedClearedIds;
  cachedClearedIds = new Set(listClearedNewVideos().map((entry) => entry.videoId));
  return cachedClearedIds;
}

/**
 * Ids that should no longer show a New badge or inflate a category new count:
 * watched (see {@link watchedIdsClearingNewBadges}) plus manually dismissed.
 *
 * @param history - Optional watch history; defaults to the live store.
 */
export function idsClearingNewBadges(
  history: Iterable<WatchHistoryEntry> | ReadonlyMap<string, WatchHistoryEntry> = watchHistoryById(),
): Set<string> {
  const ids = watchedIdsClearingNewBadges(history);
  for (const videoId of clearedNewVideoIds()) ids.add(videoId);
  return ids;
}

/** Subscribers to re-read the dismiss store. */
const listeners = new Set<() => void>();

/** Whether the cross-tab `storage` listener is attached. */
let storageBound = false;

/** Drops any in-memory assumptions and notifies subscribers. */
function invalidate(): void {
  cachedClearedIds = null;
  for (const listener of listeners) listener();
}

/** Attaches the one-shot `storage` listener for other tabs / account merges. */
function ensureStorageBound(): void {
  if (storageBound || typeof window === "undefined") return;
  storageBound = true;
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === VIDEO_CLEARED_NEW_KEY) invalidate();
  });
}

/**
 * Subscribes to dismiss-store changes (this tab's writes and other tabs).
 *
 * @param listener - Called after any change.
 * @returns Unsubscribe.
 */
export function subscribeToClearedNewVideos(listener: () => void): () => void {
  ensureStorageBound();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const CLEAR_PROMPT = {
  feature: "cleared new video badges",
  message:
    "Cleared New badges are saved in this browser only. Sign in to keep them on your account across devices.",
};

/**
 * Dismisses the New badge for one video.
 *
 * @param videoId - The video to clear.
 * @param now - Injectable clock, for tests.
 * @returns The full cleared list afterwards.
 */
export function clearNewBadgeForVideo(
  videoId: string,
  now: () => Date = () => new Date(),
): ClearedNewVideo[] {
  const id = videoId.trim();
  if (id === "") return listClearedNewVideos();
  const existing = listClearedNewVideos();
  if (existing.some((entry) => entry.videoId === id)) return existing;

  const entry: ClearedNewVideo = { videoId: id, clearedAt: now().toISOString() };
  const next = [...existing, entry];
  writeLocalRecords(VIDEO_CLEARED_NEW_KEY, next);
  mirrorToolRecordSave(VIDEO_CLEARED_NEW_KEY, entry);
  requireSignIn(CLEAR_PROMPT);
  invalidate();
  return next;
}

/**
 * Dismisses New badges for many videos at once ("Clear all new").
 *
 * @param videoIds - Ids to clear.
 * @param now - Injectable clock, for tests.
 * @returns The full cleared list afterwards.
 */
export function clearNewBadgesForVideos(
  videoIds: readonly string[],
  now: () => Date = () => new Date(),
): ClearedNewVideo[] {
  const existing = listClearedNewVideos();
  const byId = new Map(existing.map((entry) => [entry.videoId, entry]));
  const stamp = now().toISOString();
  let changed = false;
  for (const raw of videoIds) {
    const videoId = raw.trim();
    if (videoId === "" || byId.has(videoId)) continue;
    const entry: ClearedNewVideo = { videoId, clearedAt: stamp };
    byId.set(videoId, entry);
    mirrorToolRecordSave(VIDEO_CLEARED_NEW_KEY, entry);
    changed = true;
  }
  if (!changed) return existing;
  const next = [...byId.values()];
  writeLocalRecords(VIDEO_CLEARED_NEW_KEY, next);
  requireSignIn(CLEAR_PROMPT);
  invalidate();
  return next;
}

/**
 * Restores the New badge for one video (used by tests / reset).
 *
 * @param videoId - The video to restore.
 */
export function restoreNewBadgeForVideo(videoId: string): ClearedNewVideo[] {
  const next = listClearedNewVideos().filter((entry) => entry.videoId !== videoId);
  writeLocalRecords(VIDEO_CLEARED_NEW_KEY, next);
  mirrorToolRecordDelete(VIDEO_CLEARED_NEW_KEY, videoId);
  invalidate();
  return next;
}

/** Clears every dismissed New badge (Reset all to default). */
export function clearAllNewBadgeDismissals(): void {
  writeLocalRecords(VIDEO_CLEARED_NEW_KEY, []);
  mirrorToolRecordsClear(VIDEO_CLEARED_NEW_KEY);
  invalidate();
}
