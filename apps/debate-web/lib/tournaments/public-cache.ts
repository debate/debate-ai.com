/**
 * Cache API wrapper for the public Tabroom reads that 500'd during the
 * 2026-12-23 D1 overload (`/pages/invite/*`, `/rest/tourns`,
 * `/rest/circuits/*`). Invite lists change slowly. A fresh Cache API hit
 * skips D1; on overload a still-warm stale entry is served, otherwise 503
 * with Retry-After. `/host` is not cached. Cookies do not skip the cache:
 * Cloudflare bot cookies ride on almost every browser request, and these
 * invite / tourns / circuits lists are the same public payload either way.
 *
 * @module lib/tournaments/public-cache
 */

import { isD1Overloaded } from "@/lib/database/errors";
import { busyResponse } from "@/lib/api/route-errors";
import { readEdgeJson, writeEdgeJson } from "@/lib/api/edge-json-cache";

/** Fresh Cache API TTL for a public Tabroom list, in milliseconds. */
export const TABROOM_PUBLIC_CACHE_TTL_MS = 5 * 60_000;

/** Cache-Control max-age written with a cached public Tabroom body. */
export const TABROOM_PUBLIC_CACHE_TTL_SECONDS = 300;

const PUBLIC_TABROOM_PATH =
  /^\/api\/tabroom(?:\/v1)?\/(?:pages\/invite(?:\/|$)|rest\/tourns\/?$|rest\/circuits(?:\/|$)|rest\/tourns\/[^/]+\/invite\/?$)/;

/** Whether this request is an anonymous GET of a slowly changing Tabroom list. */
export function isPublicTabroomCacheRequest(request: Request): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  const path = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
  return PUBLIC_TABROOM_PATH.test(path);
}

/**
 * Serves a cached public Tabroom GET when one is fresh, otherwise runs
 * `inner`. Overload answers stale cache or `503 busy`. Successful JSON is
 * stored for the next caller.
 */
export async function withPublicTabroomCache(
  request: Request,
  inner: (request: Request) => Promise<Response>,
): Promise<Response> {
  if (!isPublicTabroomCacheRequest(request)) return inner(request);

  const cached = await readEdgeJson(request.url, TABROOM_PUBLIC_CACHE_TTL_MS);
  if (cached) return cached;

  try {
    const response = await inner(request);
    if (response.ok) {
      const body = await response.clone().json().catch(() => undefined);
      if (body !== undefined) {
        return writeEdgeJson(request.url, body, TABROOM_PUBLIC_CACHE_TTL_SECONDS);
      }
    }
    if (response.status === 503 || response.status === 500) {
      const stale = await readEdgeJson(request.url, TABROOM_PUBLIC_CACHE_TTL_MS, true);
      if (stale) return stale;
      if (response.status === 500) {
        const text = await response.clone().text();
        if (/overloaded|Too many resources consumed/i.test(text)) return busyResponse();
      }
    }
    return response;
  } catch (error) {
    if (isD1Overloaded(error)) {
      const stale = await readEdgeJson(request.url, TABROOM_PUBLIC_CACHE_TTL_MS, true);
      if (stale) return stale;
      return busyResponse();
    }
    throw error;
  }
}

/** Public Tabroom URLs the hourly cron warms. */
export const TABROOM_CACHE_WARM_PATHS = [
  "/api/tabroom/pages/invite/upcoming",
  "/api/tabroom/pages/invite/nextweek",
  "/api/tabroom/rest/tourns",
  "/api/tabroom/rest/circuits/active",
] as const;
