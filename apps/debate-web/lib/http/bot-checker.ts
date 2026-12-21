/**
 * @fileoverview Bot check for `/api/` traffic.
 *
 * The per-IP D1 budget (`lib/http/d1-ip-rate-limit.ts`) caps how fast any one
 * address can read D1. This checker targets the client itself: requests that
 * identify as automation with no signed-in session are refused before they can
 * pull bulk data out of the database, and the SQL dump/export endpoints need a
 * session even when the request looks like a browser. The route still owns the
 * admin check; this layer never lets an anonymous caller reach a dump path at
 * all.
 *
 * Signals:
 * - `cf.verifiedBotCategory` set by Cloudflare's bot management.
 * - A self-declared scraper / automation user-agent (curl, wget,
 *   python-requests, httpx, go-http-client, node-fetch, axios, okhttp,
 *   guzzle, Scrapy, Selenium, Playwright, phantomjs, …).
 * - A named crawler user-agent, reused from the Turnstile gate's crawler list.
 *
 * A caller that carries a session — a browser cookie, or a bearer token from
 * the extension / native wrapper — passes through, and anything that writes is
 * session-gated by its own route anyway. Pages are left to the Turnstile gate
 * so crawlers stay indexable; this check only touches `/api/`.
 *
 * Named crawlers and Cloudflare-verified bots may still GET the public video
 * library (`/api/videos` and `/api/videos/…`). `/videos` fills its grid from
 * those reads, so refusing them left Googlebot and the deploy smoke (which
 * browses as Googlebot to get past Turnstile) with an empty page. Scraper
 * user-agents stay blocked, and every other anonymous `/api/` read stays
 * closed to crawlers.
 */

import { isCrawlerRequest } from "../turnstile/request-filter";

export type GetSignedInUserId = (request: Request) => Promise<string | null>;

/** User-agents that advertise automation rather than a browser. */
const SCRAPER_UA_PATTERN =
  /(curl|curl\/|wget|wget\/|httpie|python-requests|python-urllib|httpx|go-http-client|go-http-client\/|node-fetch|axios|okhttp|guzzlehttp|scrapy|mechanize|phantomjs|selenium|playwright|webdriver|libwww-perl|lwp|httpbin|httpstat|http\.client|apache-httpclient|java\/|okhttp\.|powershell|Invoke-WebRequest)/i;

/** Paths the checker never touches: login, MCP dispatch, the Stripe webhook. */
const EXEMPT_PATHS = ["/api/auth/", "/api/auth/providers", "/api/auth/", "/api/mcp", "/api/stripe/webhook"];

/** True when the request identifies itself as automation or a crawler. */
export function isBotRequest(request: Request): boolean {
  const verifiedBot = (request as { cf?: { verifiedBotCategory?: string } }).cf?.verifiedBotCategory;
  if (verifiedBot) return true;
  const ua = request.headers.get("user-agent") ?? "";
  return SCRAPER_UA_PATTERN.test(ua) || isCrawlerRequest(request);
}

function isScraperUserAgent(request: Request): boolean {
  return SCRAPER_UA_PATTERN.test(request.headers.get("user-agent") ?? "");
}

/**
 * Public library reads the videos pages fetch after HTML loads. GET/HEAD only:
 * the watch beacon and round-fill POST stay behind the anonymous bot block.
 */
export function isPublicVideoLibraryRead(request: Request, path: string): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  return path === "/api/videos" || path.startsWith("/api/videos/");
}

function deniedResponse(reason: string): Response {
  return new Response(JSON.stringify({ error: reason, botBlocked: true }), {
    status: 403,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Bot-Check": "blocked",
    },
  });
}

/**
 * Returns a 403 response when the request looks like an anonymous scraper
 * hitting the API, or when an unauthenticated request asks for a SQL dump;
 * otherwise `null` and the request continues to its route handler.
 *
 * `getSignedInUserId` defaults to the real session lookup; it is a parameter so
 * tests can stub it without touching D1 or better-auth.
 */
export async function enforceBotCheck(
  request: Request,
  getSignedInUserId: GetSignedInUserId = (req) =>
    import("../auth/session").then(({ getUserIdFromRequest }) => getUserIdFromRequest(req)),
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (!path.startsWith("/api/")) return null;

  // Nothing here dumps database contents.
  if (EXEMPT_PATHS.some((prefix) => path.startsWith(prefix))) return null;

  // The SQL dump endpoints stream live rows out of the database: they need a
  // session even when the user-agent looks like a browser.
  if (path.startsWith("/api/admin/db-backup") || path.startsWith("/api/admin/table-export")) {
    const userId = await getSignedInUserId(request);
    if (!userId) {
      return deniedResponse("Database dumps require a signed-in administrator session.");
    }
    return null;
  }

  // Anonymous automation anywhere else under /api is refused before a D1
  // session opens. A signed-in caller passes through. Search crawlers are the
  // exception on the public video library: those responses are already
  // anonymous in a browser, and the grid cannot render without them.
  if (isBotRequest(request)) {
    const userId = await getSignedInUserId(request);
    if (!userId) {
      if (
        !isScraperUserAgent(request) &&
        isCrawlerRequest(request) &&
        isPublicVideoLibraryRead(request, path)
      ) {
        return null;
      }
      return deniedResponse("Automated requests without a signed-in session are not allowed.");
    }
  }

  return null;
}
