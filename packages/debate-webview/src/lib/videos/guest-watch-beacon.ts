/**
 * @fileoverview Fire-and-forget report when a signed-out visitor opens a new
 * distinct video. The guest limit gate calls this after a successful admit;
 * the server hashes the client IP and stores one row for admin analytics.
 *
 * Failures are ignored — analytics must never block playback.
 *
 * @module lib/videos/guest-watch-beacon
 */

/**
 * Tells the server a guest just opened `videoId` for the first time in this
 * browser. Safe to call from effects; never throws.
 */
export function reportGuestVideoWatch(videoId: string): void {
  if (!videoId || typeof fetch === "undefined") return
  void fetch("/api/videos/watch-beacon", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ videoId }),
    keepalive: true,
    credentials: "same-origin",
  }).catch(() => {
    // Beacon is best-effort; a failed report leaves the video playing.
  })
}
