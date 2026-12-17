/**
 * @fileoverview HTML embed snippets for a watch page.
 *
 * An embed loads the same watch URL with `?embed=1`, which drops the app
 * sidebar, related videos, and team-stats column so only the player, titles,
 * controls and speech tabs remain — suitable for an iframe on another site.
 *
 * @module lib/video-embed
 */

/** Query key that turns a watch page into the compact embed layout. */
export const VIDEO_EMBED_PARAM = "embed"

/** Value that enables embed layout (`?embed=1`). */
export const VIDEO_EMBED_VALUE = "1"

/** Whether a search string (with or without `?`) asks for the embed layout. */
export function isVideoEmbedSearch(search: string | URLSearchParams | null | undefined): boolean {
  if (search == null) return false
  const params =
    typeof search === "string"
      ? new URLSearchParams(search.startsWith("?") ? search.slice(1) : search)
      : search
  const value = params.get(VIDEO_EMBED_PARAM)
  return value === VIDEO_EMBED_VALUE || value === "true"
}

/**
 * The watch page URL with `embed=1` set, preserving any other query keys.
 * Accepts a path (`/videos/…`) or an absolute URL.
 */
export function videoEmbedUrl(href: string): string {
  const absolute = /^https?:\/\//i.test(href)
  const url = absolute
    ? new URL(href)
    : new URL(href, typeof window !== "undefined" ? window.location.origin : "https://debate-ai.com")
  url.searchParams.set(VIDEO_EMBED_PARAM, VIDEO_EMBED_VALUE)
  if (absolute) return url.toString()
  return `${url.pathname}${url.search}${url.hash}`
}

/**
 * Default iframe height attribute. Percentage alone needs a sized parent; the
 * companion {@link DEFAULT_EMBED_STYLE} uses `100vh` so the frame fills the
 * host viewport and chrome under the player stays reachable by scrolling.
 */
export const DEFAULT_EMBED_HEIGHT = "100%"

/** Default iframe width attribute (responsive via `style`). */
export const DEFAULT_EMBED_WIDTH = "100%"

/**
 * Inline style for pasteable embeds: full viewport height so the framed
 * watch page can scroll titles, controls and speech tabs below the player.
 */
export const DEFAULT_EMBED_STYLE =
  "border:0;width:100%;max-width:100%;height:100vh;min-height:100vh"

/** What {@link buildVideoEmbedHtml} needs. */
export interface VideoEmbedHtmlOptions {
  /** Absolute URL of the embed page (`…?embed=1`). */
  src: string
  /** Accessible title for the iframe. */
  title: string
  /** iframe `width` attribute; defaults to {@link DEFAULT_EMBED_WIDTH}. */
  width?: string | number
  /** iframe `height` attribute; defaults to {@link DEFAULT_EMBED_HEIGHT}. */
  height?: string | number
  /** iframe `style` attribute; defaults to {@link DEFAULT_EMBED_STYLE}. */
  style?: string
}

/**
 * An `<iframe>` snippet sites can paste. Escapes attribute values so a title
 * with quotes cannot break out of the markup.
 */
export function buildVideoEmbedHtml({
  src,
  title,
  width = DEFAULT_EMBED_WIDTH,
  height = DEFAULT_EMBED_HEIGHT,
  style = DEFAULT_EMBED_STYLE,
}: VideoEmbedHtmlOptions): string {
  const attrs = [
    `src="${escapeAttr(src)}"`,
    `title="${escapeAttr(title)}"`,
    `width="${escapeAttr(String(width))}"`,
    `height="${escapeAttr(String(height))}"`,
    `style="${escapeAttr(style)}"`,
    `allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"`,
    `allowfullscreen`,
    `loading="lazy"`,
    `referrerpolicy="strict-origin-when-cross-origin"`,
  ]
  return `<iframe\n  ${attrs.join("\n  ")}\n></iframe>`
}

/** Escapes a value for use inside a double-quoted HTML attribute. */
function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}
