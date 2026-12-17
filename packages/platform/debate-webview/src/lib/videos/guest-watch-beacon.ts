/**
 * @fileoverview Fire-and-forget report when a signed-out visitor opens a new
 * distinct video, and when watch-progress accrues playback seconds. The guest
 * limit gate calls this after a successful admit; Amplitude video-watch wiring
 * calls it with `watchedSeconds` deltas. The server hashes the client IP and
 * stores one row per video for admin analytics.
 *
 * Failures are ignored — analytics must never block playback.
 *
 * @module lib/videos/guest-watch-beacon
 */

/** Same seek filter as Amplitude hours — a scrub must not dump a whole round. */
export const GUEST_WATCH_BEACON_MAX_DELTA_SECONDS = 45

/**
 * Tells the server a guest opened `videoId` and/or watched `watchedSeconds`
 * more of it. Safe to call from effects; never throws.
 */
export function reportGuestVideoWatch(videoId: string, watchedSeconds?: number): void {
  if (!videoId || typeof fetch === "undefined") return
  const body: { videoId: string; watchedSeconds?: number } = { videoId }
  if (watchedSeconds != null && Number.isFinite(watchedSeconds) && watchedSeconds > 0) {
    body.watchedSeconds = Math.max(
      1,
      Math.min(Math.floor(watchedSeconds), GUEST_WATCH_BEACON_MAX_DELTA_SECONDS),
    )
  }
  void fetch("/api/videos/watch-beacon", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
    credentials: "same-origin",
  }).catch(() => {
    // Beacon is best-effort; a failed report leaves the video playing.
  })
}
