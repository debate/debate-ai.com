/**
 * @fileoverview Shared per-IP request limit for Worker traffic that can query D1.
 *
 * D1 refuses work with "D1 DB is overloaded. Too many resources consumed within
 * a 10 second window" when too many statements arrive at once. Indexed reads
 * and the 503 Retry-After path already stop a busy database from being retried;
 * this limit sits in front of those queries so one address cannot flood D1 in
 * the first place.
 *
 * The budget is per D1-bound request, not per SQL statement: a normal page
 * load issues several statements, and a statement-level cap would throttle
 * ordinary browsing. Both windows are shared across API routes and page loads.
 *
 * Production counters live in Cloudflare rate-limit bindings so isolates in
 * the same location share a count. An in-memory window is the fallback when
 * those bindings are absent (unit tests, a local Worker without the binding).
 * The counter is deliberately not stored in D1 — that would add load to the
 * database this limit is meant to protect.
 *
 * The key is Cloudflare's `CF-Connecting-IP` only. `X-Forwarded-For` and the
 * other proxy headers are ignored even when the connecting IP is missing, so
 * a client cannot rotate a spoofed address. `stampVisitorLocationHeaders`
 * copies a trusted fallback onto `CF-Connecting-IP` for analytics; the Worker
 * therefore passes the pristine inbound request here, before that stamp.
 *
 * @module lib/http/d1-ip-rate-limit
 */

import { normalizeClientIp } from "@debate-ai/webview/lib/location";

/** Burst window, matching D1's 10-second overload window. */
export const D1_IP_BURST_LIMIT = 300;
export const D1_IP_BURST_PERIOD_SECONDS = 10;

/** Sustained window, so a client cannot sit at the burst cap all minute. */
export const D1_IP_SUSTAINED_LIMIT = 1200;
export const D1_IP_SUSTAINED_PERIOD_SECONDS = 60;

/** Binding names declared in wrangler.jsonc and cloudflare.config.ts. */
export const D1_IP_BURST_BINDING = "D1_IP_BURST_LIMITER";
export const D1_IP_SUSTAINED_BINDING = "D1_IP_SUSTAINED_LIMITER";

/** Structural slice of Cloudflare's RateLimit binding. */
export interface D1IpRateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface D1IpRateLimitEnv {
  D1_IP_BURST_LIMITER?: D1IpRateLimiter;
  D1_IP_SUSTAINED_LIMITER?: D1IpRateLimiter;
}

/**
 * Paths that reach the Worker without querying D1, or that must not be 429'd
 * because a machine sender retries on failure. Everything else that enters
 * the app handler — pages and `/api/*` — shares the per-IP budget.
 */
const UNLIMITED_PATHS = new Set([
  "/api/stripe/webhook",
  "/health",
  "/healthz",
  "/status",
  "/robots.txt",
  "/sitemap.xml",
  "/llms.txt",
  "/favicon.ico",
  "/favicon.svg",
  "/manifest.json",
  "/manifest.webmanifest",
  "/site.webmanifest",
]);

interface MemoryWindow {
  count: number;
  resetAt: number;
}

const memoryBurst = new Map<string, MemoryWindow>();
const memorySustained = new Map<string, MemoryWindow>();

/** Test helper: drop the in-memory windows between cases. */
export function resetD1IpRateLimitForTests(): void {
  memoryBurst.clear();
  memorySustained.clear();
}

/**
 * Cloudflare's connecting IP, normalized. Returns null when the header is
 * absent or not an IP — never a value taken from X-Forwarded-For.
 */
export function d1RateLimitClientIp(request: Request): string | null {
  return normalizeClientIp(request.headers.get("cf-connecting-ip") ?? "");
}

/** Whether this Worker request is in the shared D1-bound budget. */
export function requestHitsD1RateLimit(request: Request): boolean {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === "/_vinext/image") return false;
  if (UNLIMITED_PATHS.has(path)) return false;
  if (path.startsWith("/_next/") || path.startsWith("/assets/")) return false;
  return true;
}

function takeMemory(store: Map<string, MemoryWindow>, key: string, limit: number, periodSeconds: number, now: number): boolean {
  const current = store.get(key);
  if (!current || now >= current.resetAt) {
    store.set(key, { count: 1, resetAt: now + periodSeconds * 1000 });
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}

async function takeBinding(limiter: D1IpRateLimiter | undefined, key: string): Promise<boolean | null> {
  if (!limiter || typeof limiter.limit !== "function") return null;
  try {
    const result = await limiter.limit({ key });
    return Boolean(result?.success);
  } catch (error) {
    // A limiter outage must not take the site down; D1 still has 503 shedding.
    console.warn("[d1-ip-rate-limit] limiter failed open:", error);
    return true;
  }
}

function limitedResponse(request: Request, retryAfterSeconds: number): Response {
  const headers = {
    "Retry-After": String(retryAfterSeconds),
    "Cache-Control": "no-store",
  };
  const wantsHtml = (request.headers.get("accept") ?? "").includes("text/html");
  if (wantsHtml && !new URL(request.url).pathname.startsWith("/api/")) {
    return new Response("Too many requests from this address. Try again shortly.", {
      status: 429,
      headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return new Response(
    JSON.stringify({
      error: "Too many requests from this address. Try again shortly.",
      rateLimited: true,
    }),
    {
      status: 429,
      headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
    },
  );
}

/**
 * Count this request against the caller's IP budget. Returns a 429 Response
 * when the burst or sustained window is exhausted, otherwise null.
 *
 * Pass the pristine inbound Request so a stamped fallback IP cannot become
 * the key. Requests with no Cloudflare connecting IP are left unlimited:
 * production always sets that header, and local requests without it are not
 * sharing a public address.
 */
export async function enforceD1IpRateLimit(
  request: Request,
  env: D1IpRateLimitEnv | undefined | null,
  now = Date.now(),
): Promise<Response | null> {
  if (!requestHitsD1RateLimit(request)) return null;

  const ip = d1RateLimitClientIp(request);
  if (!ip) return null;

  const burstBinding = await takeBinding(env?.D1_IP_BURST_LIMITER, ip);
  const burstOk =
    burstBinding ?? takeMemory(memoryBurst, ip, D1_IP_BURST_LIMIT, D1_IP_BURST_PERIOD_SECONDS, now);
  if (!burstOk) return limitedResponse(request, D1_IP_BURST_PERIOD_SECONDS);

  const sustainedBinding = await takeBinding(env?.D1_IP_SUSTAINED_LIMITER, ip);
  const sustainedOk =
    sustainedBinding ??
    takeMemory(memorySustained, ip, D1_IP_SUSTAINED_LIMIT, D1_IP_SUSTAINED_PERIOD_SECONDS, now);
  if (!sustainedOk) return limitedResponse(request, D1_IP_SUSTAINED_PERIOD_SECONDS);

  return null;
}
