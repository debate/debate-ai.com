/**
 * @fileoverview Whether the pathname is the Practice hub (`/practice/debates`),
 * as opposed to Practice vs AI or other standalone practice routes.
 *
 * The Discord-style secondary column (`PracticeSidebarNav`: Practice and
 * Practice Debates groups) mounts only on this exact hub so standalone routes
 * keep their own chrome.
 *
 * @module lib/practice-hub-path
 */

/** The Practice hub route (no trailing slash). */
export const PRACTICE_HUB_ROUTE = "/practice/debates"

/**
 * Normalizes a pathname for exact matching: drops query/hash and a trailing
 * slash, so `/practice/debates/` and `/practice/debates?section=practice`
 * still count as the hub.
 */
function normalize(pathname: string): string {
  const withoutQuery = pathname.split("?")[0]?.split("#")[0] ?? ""
  return withoutQuery.replace(/\/+$/, "") || "/"
}

/**
 * True when `pathname` is exactly the Practice hub (`/practice/debates`).
 *
 * @param pathname - Current path, or null when the router has none.
 */
export function isPracticeHubPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  return normalize(pathname) === PRACTICE_HUB_ROUTE
}
