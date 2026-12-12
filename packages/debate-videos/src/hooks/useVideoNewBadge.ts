/**
 * @fileoverview Whether a results card/row should show a dismissible New badge.
 *
 * Subscribes per video so a dismiss click re-renders only that card, matching
 * the watch-history pattern on memoised grids.
 *
 * @module hooks/useVideoNewBadge
 */

import { useCallback, useSyncExternalStore } from "react";
import {
  clearNewBadgeForVideo,
  clearedNewVideoIds,
  subscribeToClearedNewVideos,
} from "../state/videoNewBadgeDismissals";
import { isRecentlyPublished, publishedMsForDate } from "../data/video-rows";
import { useWatchStatus } from "./useWatchHistory";

/** Server snapshot: nothing is cleared until the client reads storage. */
const EMPTY_CLEARED: Set<string> = new Set();

/** Every dismissed New-badge id, kept current across tabs. */
export function useClearedNewVideoIds(): Set<string> {
  return useSyncExternalStore(subscribeToClearedNewVideos, clearedNewVideoIds, () => EMPTY_CLEARED);
}

/**
 * Whether this video should show a New badge on results, and how to dismiss it.
 *
 * @param videoId - YouTube id.
 * @param publishDate - Tuple date string (index 2).
 */
export function useVideoNewBadge(
  videoId: string,
  publishDate: string,
): { showNew: boolean; dismissNew: () => void } {
  const cleared = useClearedNewVideoIds();
  const status = useWatchStatus(videoId);
  const publishedMs = publishedMsForDate(publishDate);
  const recent = isRecentlyPublished(publishedMs);
  const showNew = recent && status === "unwatched" && !cleared.has(videoId);

  const dismissNew = useCallback(() => {
    if (!videoId) return;
    clearNewBadgeForVideo(videoId);
  }, [videoId]);

  return { showNew, dismissNew };
}
