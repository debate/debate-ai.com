/**
 * @fileoverview Emits a browser event when watch progress is stored so the
 * app shell can send Amplitude video-watch analytics without this package
 * depending on `@debate-ai/webview` or the Amplitude SDK.
 *
 * Mirrors {@link maybeAwardVideoWatchXp}: videos stay free of analytics
 * clients; the host listens once.
 *
 * @module state/videoWatchAnalytics
 */

/** Dispatched on `window` after a successful {@link recordWatchProgress} write. */
export const VIDEO_WATCH_PROGRESS_EVENT = "debate-ai:video-watch-progress"

export interface VideoWatchProgressEventDetail {
  videoId: string
  positionSeconds: number
  /** Furthest position before this write (`0` when the video is new). */
  previousPositionSeconds: number
  durationSeconds: number
  title: string
}

/**
 * Notifies listeners that a watch-history row advanced. Safe to call from
 * stores; never throws.
 */
export function emitVideoWatchProgress(detail: VideoWatchProgressEventDetail): void {
  if (typeof window === "undefined" || typeof CustomEvent === "undefined") return
  const videoId = detail.videoId?.trim()
  if (!videoId) return
  try {
    window.dispatchEvent(
      new CustomEvent(VIDEO_WATCH_PROGRESS_EVENT, {
        detail: {
          videoId,
          positionSeconds: detail.positionSeconds,
          previousPositionSeconds: detail.previousPositionSeconds,
          durationSeconds: detail.durationSeconds,
          title: detail.title,
        } satisfies VideoWatchProgressEventDetail,
      }),
    )
  } catch {
    // Analytics must never break playback or history writes.
  }
}
