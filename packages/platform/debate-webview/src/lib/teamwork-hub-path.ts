/**
 * @fileoverview Whether the pathname is the Teamwork hub (`/research`), as
 * opposed to Research Agents, Shared Cites, or the QwkSearch docs workspace.
 *
 * The Discord-style secondary column (Team & Research / Round Prep / Coaching /
 * Progress & Rewards) mounts only on this exact hub — the same place the in-page
 * tab strip lives — so `/research/cards` and `/research/agents` keep their own
 * chrome.
 *
 * @module lib/teamwork-hub-path
 */

/** The Teamwork hub route (no trailing slash). */
export const TEAMWORK_HUB_ROUTE = "/research"

/**
 * Normalizes a pathname for exact matching: drops query/hash and a trailing
 * slash, so `/research/` and `/research?section=sprint` still count as the hub.
 */
function normalize(pathname: string): string {
  const withoutQuery = pathname.split("?")[0]?.split("#")[0] ?? ""
  return withoutQuery.replace(/\/+$/, "") || "/"
}

/**
 * True when `pathname` is exactly the Teamwork hub (`/research`).
 *
 * @param pathname - Current path, or null when the router has none.
 */
export function isTeamworkHubPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  return normalize(pathname) === TEAMWORK_HUB_ROUTE
}
