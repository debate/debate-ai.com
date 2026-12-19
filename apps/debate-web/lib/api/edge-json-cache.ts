/**
 * Isolate + Cache API helpers for anonymous GET JSON that is expensive on D1.
 *
 * Common video and search responses are identical for every signed-out
 * visitor. Caching them cuts request volume into D1. When D1 answers
 * overloaded, a still-warm stale entry is served instead of another query.
 *
 * @module lib/api/edge-json-cache
 */

/** Fresh Cache API TTL for a common search or video page. */
export const EDGE_JSON_CACHE_TTL_SECONDS = 60;
/** How long a stale entry may still answer an overloaded database. */
export const EDGE_JSON_STALE_MS = 10 * 60 * 1000;

const isolateCache = new Map<string, { at: number; body: string; status: number }>();

function edgeCache(): Cache | undefined {
  return (globalThis as { caches?: { default?: Cache } }).caches?.default;
}

/** Cache key request: same URL, GET, no cookies. */
export function edgeCacheKey(url: string): Request {
  return new Request(url, { method: "GET" });
}

/**
 * Reads a cached JSON body if it is still fresh, or stale when `allowStale`.
 */
export async function readEdgeJson(
  url: string,
  ttlMs: number,
  allowStale = false,
): Promise<Response | undefined> {
  const maxAge = allowStale ? EDGE_JSON_STALE_MS : ttlMs;
  const hit = isolateCache.get(url);
  if (hit && Date.now() - hit.at < maxAge) {
    return new Response(hit.body, {
      status: hit.status,
      headers: { "Content-Type": "application/json", "X-Cache": allowStale && Date.now() - hit.at >= ttlMs ? "STALE" : "HIT" },
    });
  }

  const cached = await edgeCache()?.match(edgeCacheKey(url)).catch(() => undefined);
  if (!cached) return undefined;
  const storedAt = Number(cached.headers.get("X-Stored-At") ?? "0");
  const age = storedAt ? Date.now() - storedAt : 0;
  if (!allowStale && storedAt && age >= ttlMs) return undefined;
  if (allowStale && storedAt && age >= EDGE_JSON_STALE_MS) return undefined;
  const body = await cached.text();
  isolateCache.set(url, { at: storedAt || Date.now(), body, status: cached.status });
  return new Response(body, {
    status: cached.status,
    headers: {
      "Content-Type": "application/json",
      "X-Cache": allowStale && storedAt && age >= ttlMs ? "STALE" : "HIT",
    },
  });
}

/** Stores a successful JSON body in the isolate map and the Cache API. */
export async function writeEdgeJson(url: string, body: unknown, ttlSeconds = EDGE_JSON_CACHE_TTL_SECONDS): Promise<Response> {
  const encoded = JSON.stringify(body);
  isolateCache.set(url, { at: Date.now(), body: encoded, status: 200 });
  const response = new Response(encoded, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": `public, max-age=${ttlSeconds}`,
      "X-Stored-At": String(Date.now()),
    },
  });
  await edgeCache()?.put(edgeCacheKey(url), response.clone()).catch(() => undefined);
  return new Response(encoded, {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ttlSeconds}` },
  });
}

/** Test helper: drop isolate entries. */
export function resetEdgeJsonCache(): void {
  isolateCache.clear();
}
