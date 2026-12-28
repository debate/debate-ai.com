/**
 * @fileoverview Whether the pathname uses the Teamwork secondary sidebar:
 * the Teamwork hub (`/research`) or a standalone Team & Research destination
 * listed in it (`/research/market`, Outlines Market / File Market), as opposed
 * to Research Agents, Shared Cites, or the QwkSearch docs workspace.
 *
 * The Discord-style secondary column (Team & Research / Round Prep / Coaching /
 * Practice / Progress & Rewards) mounts on these routes so clicking Outlines
 * Market keeps the section list open, while `/research/cards` and
 * `/research/agents` keep their own chrome.
 *
 * @module lib/teamwork-hub-path
 */

/** The Teamwork hub route (no trailing slash). */
export const TEAMWORK_HUB_ROUTE = "/research"

/** Outlines Market (File Market) route kept inside the Teamwork secondary sidebar. */
export const TEAMWORK_MARKET_ROUTE = "/research/market"

/**
 * Normalizes a pathname for exact matching: drops query/hash and a trailing
 * slash, so `/research/` and `/research?section=sprint` still count as the hub.
 */
function normalize(pathname: string): string {
  const withoutQuery = pathname.split("?")[0]?.split("#")[0] ?? ""
  return withoutQuery.replace(/\/+$/, "") || "/"
}

/**
 * True when `pathname` is the Teamwork hub (`/research`) or Outlines Market
 * (`/research/market` and its detail pages).
 *
 * @param pathname - Current path, or null when the router has none.
 */
export function isTeamworkHubPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  const path = normalize(pathname)
  return (
    path === TEAMWORK_HUB_ROUTE ||
    path === TEAMWORK_MARKET_ROUTE ||
    path.startsWith(`${TEAMWORK_MARKET_ROUTE}/`)
  )
}
