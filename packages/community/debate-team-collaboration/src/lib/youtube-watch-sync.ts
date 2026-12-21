/**
 * @fileoverview Drive a group-watch YouTube iframe through the JS API
 * postMessage protocol, without touching the library's persistent player.
 *
 * Solo watch pages keep their own player. A group session mounts a dedicated
 * iframe so opening a lesson never pauses or remounts someone watching alone.
 *
 * Both directions are pinned to the player: commands are posted to the
 * YouTube embed origin rather than `"*"`, and the page only reads a `message`
 * that {@link isYoutubePlayerMessage} says came from its own iframe.
 *
 * @module lib/youtube-watch-sync
 */

/** Origin of every embed URL {@link groupWatchEmbedUrl} builds. */
export const YOUTUBE_EMBED_ORIGIN = "https://www.youtube.com";

/** Embed URL for a group session player. `controls` is off for followers. */
export function groupWatchEmbedUrl(videoId: string, options: { controls: boolean; origin?: string | null }): string {
  const params = new URLSearchParams({
    enablejsapi: "1",
    rel: "0",
    controls: options.controls ? "1" : "0",
    modestbranding: "1",
    playsinline: "1",
  });
  if (options.origin) {
    params.set("origin", options.origin);
    params.set("widget_referrer", options.origin);
  }
  return `${YOUTUBE_EMBED_ORIGIN}/embed/${videoId}?${params.toString()}`;
}

function postCommand(iframe: HTMLIFrameElement, func: string, args: unknown[] = []): void {
  iframe.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), YOUTUBE_EMBED_ORIGIN);
}

/** Tell the iframe we want `infoDelivery` messages (currentTime, playerState). */
export function listenToYoutubePlayer(iframe: HTMLIFrameElement): void {
  iframe.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1 }), YOUTUBE_EMBED_ORIGIN);
}

export function playYoutube(iframe: HTMLIFrameElement): void {
  postCommand(iframe, "playVideo");
}

export function pauseYoutube(iframe: HTMLIFrameElement): void {
  postCommand(iframe, "pauseVideo");
}

export function seekYoutube(iframe: HTMLIFrameElement, seconds: number): void {
  postCommand(iframe, "seekTo", [seconds, true]);
}

export interface YoutubePlayerInfo {
  currentTime?: number;
  playerState?: number;
}

/**
 * True only for a `message` the session's own player sent: its `source` is
 * the iframe's window and its `origin` is the YouTube embed origin. Any other
 * frame or window can post an `infoDelivery`-shaped message too, and without
 * this check it would move the host's published position (or make a follower
 * seek). False while the iframe isn't mounted.
 */
export function isYoutubePlayerMessage(
  event: Pick<MessageEvent, "origin" | "source">,
  iframe: HTMLIFrameElement | null,
): boolean {
  const player = iframe?.contentWindow;
  if (!player) return false;
  return event.source === player && event.origin === YOUTUBE_EMBED_ORIGIN;
}

/** Parse a YouTube `infoDelivery` message; null for anything else. */
export function parseYoutubeInfoMessage(data: unknown): YoutubePlayerInfo | null {
  let payload: unknown = data;
  if (typeof data === "string") {
    try {
      payload = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (typeof payload !== "object" || payload === null) return null;
  const message = payload as { event?: unknown; info?: unknown };
  if (message.event !== "infoDelivery" || typeof message.info !== "object" || message.info === null) return null;
  const info = message.info as { currentTime?: unknown; playerState?: unknown };
  return {
    currentTime: typeof info.currentTime === "number" ? info.currentTime : undefined,
    playerState: typeof info.playerState === "number" ? info.playerState : undefined,
  };
}

/** YouTube playerState: 1 playing, 2 paused. */
export const YOUTUBE_PLAYING = 1;
export const YOUTUBE_PAUSED = 2;
