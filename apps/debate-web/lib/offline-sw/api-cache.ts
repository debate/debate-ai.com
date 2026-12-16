/**
 * Which `/api` GETs the offline service worker may answer with a stale cache
 * hit while a revalidation runs in the background (stale-while-revalidate).
 *
 * Auth, admin, billing and other account-mutating surfaces stay network-first
 * (or uncached on failure) so a stale cookie-scoped answer cannot leak across
 * a sign-in or out. Public catalogue reads — videos, rankings, topics, news —
 * are safe to serve immediately from this build's cache on a slow phone.
 */

/** Path prefixes that must never be answered from a stale cache first. */
const NETWORK_FIRST_API_PREFIXES = [
  "/api/auth",
  "/api/admin",
  "/api/account",
  "/api/stripe",
  "/api/billing",
  "/api/checkout",
  "/api/webhooks",
  "/api/mcp",
  "/api/collab",
  "/api/emails",
  "/api/downloads/click",
  "/api/videos/watch-beacon",
] as const

/**
 * True when a same-origin GET under `/api/` may use stale-while-revalidate.
 * Non-GET and sensitive prefixes stay on the network-first document path.
 */
export function isStaleWhileRevalidateApi(request: Request, url: URL): boolean {
  if (request.method !== "GET") return false
  if (!url.pathname.startsWith("/api/")) return false
  for (const prefix of NETWORK_FIRST_API_PREFIXES) {
    if (url.pathname === prefix || url.pathname.startsWith(`${prefix}/`)) {
      return false
    }
  }
  return true
}
