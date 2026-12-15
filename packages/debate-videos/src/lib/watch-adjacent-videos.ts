/**
 * @fileoverview Next / previous targets for the watch-page playlist menu.
 *
 * Prefer neighbors in the stacked playlist (round + analysis, split uploads).
 * When the current video is alone in its stack — or has no stack — fall through
 * to the related feed: next is the first related row, previous is unavailable.
 * @module lib/watch-adjacent-videos
 */

import type { VideoType } from "../types/videos"

/** Neighbor videos the watch toolbar can navigate to. */
export interface WatchAdjacentVideos {
  previous: VideoType | null
  next: VideoType | null
}

/**
 * Picks previous / next for the current watch page.
 *
 * @param currentId - The video on screen.
 * @param stack - Stacked playlist members in order (may be empty or just current).
 * @param related - Related feed rows already filtered of stack companions.
 */
export function watchAdjacentVideos(
  currentId: string,
  stack: readonly VideoType[],
  related: readonly VideoType[],
): WatchAdjacentVideos {
  if (stack.length >= 2) {
    const index = stack.findIndex((member) => member[0] === currentId)
    if (index >= 0) {
      return {
        previous: index > 0 ? stack[index - 1]! : null,
        next: index < stack.length - 1 ? stack[index + 1]! : related[0] ?? null,
      }
    }
  }

  return {
    previous: null,
    next: related[0] ?? null,
  }
}
