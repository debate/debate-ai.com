/// <reference lib="webworker" />
import { VERSION } from "./version";
import { APP_FILE_LIST } from "./app-file-list";
import { isStaleWhileRevalidateApi } from "./api-cache";

const sw: ServiceWorkerGlobalScope = self as unknown as ServiceWorkerGlobalScope;

// One cache per build. `VERSION` is derived from the contents of `dist/client`
// (see generate.cjs), so a deploy that changes any client asset lands in a new
// cache and `onActivate` drops the previous one. Keying the cache on the
// package version instead meant every deploy reused the same cache: entries
// from an older build survived forever and were served in preference to the
// files the new build actually shipped.
const CACHE_NAME = `debate-ai-${VERSION}`;
// Build caches are `debate-ai-<semver>[-<digest>]`. The origin also holds
// unrelated caches that share the `debate-ai-` prefix (`debate-ai-models`,
// the speech-model cache), so match the version shape rather than the prefix.
const BUILD_CACHE = /^debate-ai-\d+\.\d+\.\d+/;

// Everything the build emitted, for cache-first serving. These are the only
// same-origin paths we trust to be immutable within a build.
const PRECACHED = new Set<string>(APP_FILE_LIST);

/**
 * Precache one URL without ever failing the install.
 *
 * `cache.add` / `addAll` reject on any non-2xx response, and each rejection
 * surfaced in the console as "Cache.add() failed … Response status 404". A
 * precache entry is an optimisation, not a requirement: anything that is
 * missing (a stale list, a file removed mid-deploy, a flaky connection) is
 * skipped and picked up lazily by the cache-first fetch handler instead.
 * `cache: "reload"` bypasses the HTTP cache so a stale copy is never pinned
 * into this build's cache.
 */
async function precache(cache: Cache, url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { cache: "reload" });
    if (!response.ok || response.redirected || response.type === "opaqueredirect") {
      return false;
    }
    await cache.put(url, response);
    return true;
  } catch {
    return false;
  }
}

async function onInstall() {
  console.info("SW : Install : " + VERSION);
  const cache = await caches.open(CACHE_NAME);

  // The app is server-rendered (no static index.html), so the navigation shell is
  // the root document `/`; the rest comes from the generated build manifest.
  const assetsToCache = ["/", ...APP_FILE_LIST];
  const results = await Promise.all(assetsToCache.map((url) => precache(cache, url)));
  const cachedCount = results.filter(Boolean).length;
  const skipped = assetsToCache.length - cachedCount;

  console.info(
    `SW : Cached ${cachedCount}/${assetsToCache.length} critical assets` +
      (skipped > 0 ? ` (${skipped} unavailable, will be cached on first use)` : ""),
  );
}

async function onActivate() {
  console.info("SW : Activate : " + VERSION);
  const cacheNames = await caches.keys();
  await Promise.all(
    cacheNames
      .filter((name) => BUILD_CACHE.test(name) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)),
  );
  // Safe here in a way `skipWaiting()` is not: the browser only activates a
  // waiting worker once every page the previous one controlled has gone, so
  // claiming takes over pages that either have no controller yet or are
  // already running this build's code. See `mayTakeOverOpenPages`.
  return sw.clients.claim();
}

/**
 * Whether this worker may take over the pages that are open right now.
 *
 * A build's client chunks only exist for as long as that build is the one
 * deployed — every path under `/_next/static/` is content-hashed, and a deploy
 * replaces the whole set. A page can therefore only ever finish loading the
 * chunks of the build it started from. Calling `skipWaiting()` while a page
 * from the *previous* build is open activates this worker under it, and
 * `onActivate` immediately deletes the cache that page's chunks were coming
 * from; from then on every module it lazily imports misses the cache, misses
 * the network (the origin now serves the new build's hashes), and the
 * half-initialised module graph surfaces as a chunk 404 followed by
 * `ReferenceError: Cannot access '<name>' before initialization` thrown out of
 * whichever component rendered next — a blank route behind the error boundary.
 *
 * So only take over immediately when there is nothing to disturb: a first
 * install, or an update that lands with every tab closed. Otherwise stay in
 * `waiting`, leaving the old worker and its cache serving the pages that need
 * them, and let the browser activate this one when the last of those pages
 * goes away — which is exactly when the swap is free.
 */
async function mayTakeOverOpenPages(): Promise<boolean> {
  // `includeUncontrolled` covers the first-install case, where the page that
  // registered this worker is open but not yet controlled by anything. There
  // is no previous worker to wait behind then, so declining to skip waiting
  // costs nothing: with no active worker the browser activates this one
  // straight away regardless.
  const windows = await sw.clients.matchAll({ includeUncontrolled: true, type: "window" });
  return windows.length === 0;
}

/**
 * Documents — the HTML shell and the React Server Component payloads the
 * router fetches for client-side navigations.
 *
 * The RSC payload for a route names the exact hashed client chunks of the
 * build that produced it, so it has to be treated like the HTML document and
 * never served from an older build's cache: doing so hands the running app
 * chunk URLs that the current deploy no longer serves, the router's dynamic
 * import rejects, and the destination route renders as a blank page.
 * vinext requests them as `<pathname>.rsc`; Next's own convention is a
 * `?_rsc=` query on the route. Both send `Accept: text/x-component`.
 */
function isDocumentRequest(request: Request, url: URL): boolean {
  if (request.mode === "navigate") return true;
  if (request.method !== "GET") return false;
  const accept = request.headers.get("accept") ?? "";
  if (accept.includes("text/html")) return true;
  if (accept.includes("text/x-component")) return true;
  if (url.pathname.endsWith(".rsc")) return true;
  if (url.searchParams.has("_rsc")) return true;
  return false;
}

/**
 * Speculative fetches the browser makes on its behalf: `<link
 * rel="prefetch">` (which vinext's router injects for in-viewport links when
 * the RSC navigator is unavailable), Speculation Rules prerenders, and
 * `<link rel="preload">` when the browser marks them with Purpose.
 *
 * These must never be answered from this worker. Declining to call
 * `respondWith` leaves them to the browser, where a failure is silently
 * discarded the way it is with no service worker at all. Answering a
 * prefetch used to turn a dropped speculative fetch into a hard 502 on the
 * real navigation that followed; answering a preload can orphan it across
 * service-worker worlds ("resource mismatch" / unused-preload warnings).
 *
 * Ordinary image/script/style loads are *not* treated as speculative here
 * (they share `destination` with preloads but still need cache-first for
 * this build's immutable assets). Unmarked same-origin preloads of
 * non-immutable paths are left alone by {@link shouldHandleRequest}, which
 * no longer catch-all `respondWith`s every GET.
 */
function isSpeculativeRequest(request: Request): boolean {
  // `Sec-Purpose: prefetch|preload` (current) / `Purpose:` (legacy) are set
  // by the browser and are not forgeable by page script.
  const secPurpose = request.headers.get("sec-purpose") ?? "";
  const purpose = request.headers.get("purpose") ?? "";
  if (secPurpose.includes("prefetch") || purpose === "prefetch") return true;
  if (secPurpose.includes("preload") || purpose === "preload") return true;
  // `<link rel="prefetch" as="document">` in browsers that send neither
  // header: a document request that is not a navigation.
  return request.destination === "document" && request.mode !== "navigate";
}

/**
 * Requests this worker should answer. Everything else (obscure same-origin
 * GETs the build did not emit, odd subresources) stays on the browser's
 * native path: calling `respondWith` just to `fetch` and then returning
 * `Response.error()` on failure is what logged
 * `SW : Network fetch failed` + `FetchEvent resulted in a network error`
 * for journal URLs that were not navigations (RSC soft-loads already go
 * through the document branch below).
 */
function shouldHandleRequest(request: Request, url: URL): boolean {
  if (isDocumentRequest(request, url)) return true;
  if (url.pathname.startsWith("/api/")) return true;
  if (isImmutableAsset(url)) return true;
  return false;
}

function isNavigationRequest(request: Request): boolean {
  return request.mode === "navigate" ||
         (request.method === 'GET' && request.headers.get("accept")?.includes("text/html") === true);
}

/**
 * Build output is content-hashed under `/assets/`, and the remaining precached
 * paths (icons, manifest, favicons) are regenerated by every build. Only those
 * are safe to answer from cache before hitting the network; anything else
 * same-origin is generated per request and must go to the network first.
 */
function isImmutableAsset(url: URL): boolean {
  if (url.origin !== sw.location.origin) return false;
  return url.pathname.startsWith("/assets/") || PRECACHED.has(url.pathname);
}

/**
 * Look a request up in *this build's* cache only.
 *
 * `caches.match(request)` without a `cacheName` searches every cache in the
 * origin, so while a new build is installing — its cache created, the previous
 * build's cache not yet dropped by `onActivate` — it can answer a request from
 * the older build. The hashed paths under `/assets/` are safe either way, but
 * the rest of `PRECACHED` (the app shell `/`, icons, the manifest) keeps the
 * same path in every build and would come back as the *previous* build's copy:
 * an app shell naming chunk URLs this deploy no longer serves. Scoping every
 * read to `CACHE_NAME` means a cache entry and the build it belongs to can
 * never be separated.
 */
async function matchInCache(request: Request): Promise<Response | undefined> {
  const cache = await caches.open(CACHE_NAME);
  return cache.match(request);
}

/**
 * This build's cached copy of the page a navigation asks for: the exact URL,
 * else the same path under another query string (`/research/cards?q=…` falls
 * back to `/research/cards`). Only an HTML response counts, so a cached RSC
 * payload (`?_rsc=`) can never be handed to the browser as a page.
 */
async function matchPageInCache(request: Request): Promise<Response | undefined> {
  const cache = await caches.open(CACHE_NAME);
  const exact = await cache.match(request);
  if (exact) return exact;
  const samePath = await cache.matchAll(request, { ignoreSearch: true, ignoreVary: true });
  return samePath.find((response) => response.headers.get("content-type")?.includes("text/html"));
}

// Cache.put rejects for non-GET requests and can throw on opaque/odd
// responses; it's fire-and-forget by design (the response is already on its
// way back to the page), so failures here must never surface as unhandled
// rejections or fail the request they were piggybacking on.
async function putInCache(request: Request, response: Response): Promise<void> {
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response);
  } catch (err) {
    console.warn(`SW : Failed to cache response for: ${request.url}`, err);
  }
}

/**
 * What a failed network request has to look like when there is nothing cached
 * to fall back on.
 *
 * `Response.error()` is a network error: the page's `fetch` rejects and a
 * navigation shows the browser's own offline page, exactly as it would with no
 * service worker installed. A synthesized `new Response("…", { status: 502 })`
 * is something else entirely — a *successful* exchange reporting an HTTP
 * error — and the browser treats it as one: it is a valid response, so it can
 * be stored for a speculative request and replayed into the real navigation
 * that follows. That is how a single dropped prefetch turned into the hard
 * "502 (Network Error)" on `/practice/versus-ai` in the console, and why
 * `isSpeculativeRequest` alone was not enough to stop it: any request this
 * worker answers but the browser classifies as speculative (a `<link
 * rel="prefetch">` that sends no `Sec-Purpose` header and reports an empty
 * `destination`) walks the same path. Never manufacture an HTTP status the
 * origin did not send.
 */
function networkError(request: Request, err: unknown): Response {
  console.warn("SW : Network fetch failed:", request.url, err);
  return Response.error();
}

/**
 * One more try for a page load whose first `fetch` threw.
 *
 * A navigation that fails while the browser is online is nearly always a
 * dropped connection — a pooled HTTP/2 or QUIC connection that died while
 * the tab sat idle — and the second request opens a fresh one. Without this,
 * one such drop on `/<topic>/…` went straight to `Response.error()` and
 * the tab showed Chrome's "This site can't be reached" page. Only real
 * navigations are retried here; RSC / soft HTML document fetches get the
 * same one-shot retry from {@link retryDocumentFetch}.
 */
async function retryNavigation(request: Request): Promise<Response | undefined> {
  if (request.mode !== "navigate") return undefined;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return undefined;
  try {
    return await fetch(request);
  } catch {
    return undefined;
  }
}

/**
 * The page shown when a navigation can't reach the network and nothing is
 * cached for it: a short "You're offline" page that reloads itself as soon
 * as the connection is back, in place of the browser's own error page.
 *
 * This is the one place the worker synthesises a response (see
 * `networkError` for why it otherwise never does). It is safe here because
 * it only answers `mode: "navigate"` requests — speculative fetches are
 * never handed to `onFetch` — and a 503 is never written to the cache, so it
 * can't be replayed into a later visit.
 */
function offlinePage(): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Offline · Debate AI</title>
<style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:Canvas;color:CanvasText}main{max-width:28rem;padding:1.5rem;text-align:center}button{font:inherit;padding:.5rem 1.25rem;border-radius:.5rem;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer}</style>
</head><body><main><h1>Can't reach Debate AI</h1>
<p>This page couldn't load. Check your connection; it will reload by itself when you're back online.</p>
<button onclick="location.reload()">Try again</button></main>
<script>addEventListener("online",function(){location.reload()})</script></body></html>`;
  return new Response(html, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "5" },
  });
}

/**
 * Stale-while-revalidate for public GET `/api/*`: answer from this build's
 * cache immediately when present, and refresh in the background. On a cold
 * cache (or a miss) wait on the network the way network-first does. Auth and
 * other sensitive prefixes stay on the network-first branch below — see
 * {@link isStaleWhileRevalidateApi}.
 *
 * Older phones on flaky LTE used to wait the full round-trip before any list
 * painted; serving the last good catalogue response cuts that to a cache hit
 * while the revalidation still updates the entry for the next visit.
 */
async function staleWhileRevalidateApi(event: FetchEvent): Promise<Response> {
  const cached = await matchInCache(event.request);
  const refresh = fetch(event.request)
    .then(async (networkResponse) => {
      if (networkResponse.ok) {
        await putInCache(event.request, networkResponse.clone());
      }
      return networkResponse;
    })
    .catch((err) => {
      // Background refresh failures must not become unhandled rejections; the
      // page already has the stale body (or will see the miss path below).
      console.warn("SW : SWR revalidate failed:", event.request.url, err);
      return undefined;
    });

  if (cached) {
    // Keep the worker alive long enough for the refresh to land in cache.
    event.waitUntil(refresh);
    return cached;
  }

  const networkResponse = await refresh;
  if (networkResponse) return networkResponse;
  return networkError(event.request, new TypeError("Failed to fetch"));
}

async function onFetch(event: FetchEvent): Promise<Response> {
  const url = new URL(event.request.url);

  // Public catalogue APIs: stale-while-revalidate (instant paint on repeat
  // visits / slow phones). Documents and sensitive APIs stay network-first.
  if (isStaleWhileRevalidateApi(event.request, url)) {
    return staleWhileRevalidateApi(event);
  }

  // Network-first for documents, RSC payloads and non-SWR API routes (fresh
  // data when online, cached copy only as an offline fallback).
  if (isDocumentRequest(event.request, url) || url.pathname.startsWith('/api/')) {
    try {
      const networkResponse = await fetch(event.request);
      if (networkResponse.ok) {
        // Large journal/docs HTML can exceed cache quotas; a failed put must
        // never fail the page load (putInCache already swallows errors).
        await putInCache(event.request, networkResponse.clone());
      } else if (networkResponse.status >= 500 && event.request.mode === "navigate") {
        // The origin is up but failing (a Worker error, or D1 shedding load
        // while the page renders): a copy of this page from this build beats
        // an error page. Never the app shell — that is a different route.
        const cachedPage = await matchPageInCache(event.request);
        if (cachedPage) return cachedPage;
      }
      return networkResponse;
    } catch (error) {
      // The page that asked has gone (another link was clicked, the tab was
      // closed or stopped): nobody will see this response, so don't log it.
      if (event.request.signal?.aborted) return Response.error();
      // Navigations already retry once. RSC / HTML soft-loads for big journal
      // pages hit the same dropped-connection pattern and used to fall
      // straight through to `networkError` ("SW : Network fetch failed" for
      // `/journal/…` plus Chrome's FetchEvent network-error warning).
      const retried = (await retryNavigation(event.request)) ?? (await retryDocumentFetch(event.request));
      if (retried) return retried;
      const cachedResponse = isNavigationRequest(event.request)
        ? await matchPageInCache(event.request)
        : (await matchPageInCache(event.request)) ?? (await matchInCache(event.request));
      if (cachedResponse) return cachedResponse;
      // Last resort: serve app shell for navigation requests
      if (isNavigationRequest(event.request)) {
        const cache = await caches.open(CACHE_NAME);
        const offlineShell = await cache.match('/');
        if (offlineShell) return offlineShell;
      }
      if (event.request.mode === "navigate") {
        console.warn("SW : Navigation failed, showing the offline page:", event.request.url, error);
        return offlinePage();
      }
      return networkError(event.request, error);
    }
  }

  // Cache-first for this build's static assets (JS, CSS, images, fonts).
  if (isImmutableAsset(url)) {
    const cachedResponse = await matchInCache(event.request);
    if (cachedResponse) return cachedResponse;

    try {
      const networkResponse = await fetch(event.request);
      if (networkResponse.ok) {
        await putInCache(event.request, networkResponse.clone());
      }
      return networkResponse;
    } catch (err) {
      const fallback = await matchInCache(event.request);
      if (fallback) return fallback;
      return networkError(event.request, err);
    }
  }

  // Caller should not reach here: `shouldHandleRequest` gates respondWith.
  return fetch(event.request);
}

/**
 * One retry for a non-navigation document/RSC fetch whose first attempt threw.
 * Same rationale as {@link retryNavigation}: a dropped idle connection on a
 * large `/journal/…` RSC payload should not become a hard FetchEvent error.
 */
async function retryDocumentFetch(request: Request): Promise<Response | undefined> {
  if (request.mode === "navigate") return undefined;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return undefined;
  try {
    return await fetch(request);
  } catch {
    return undefined;
  }
}

sw.addEventListener("install", (event) => {
  event.waitUntil(
    onInstall().then(async () => {
      if (await mayTakeOverOpenPages()) sw.skipWaiting();
    })
  );
});
sw.addEventListener("activate", (event) => event.waitUntil(onActivate()));
sw.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Only take responsibility for same-origin GET requests — the only kind
  // this worker knows how to serve (documents, API routes, this build's
  // static assets). Leaving respondWith uncalled for everything else (POSTs,
  // and cross-origin requests like the Cloudflare Insights beacon) hands
  // them back to the browser's normal networking, so a third-party fetch
  // failure there is just that page's problem, not a service-worker
  // "FetchEvent resulted in a network error response" failure.
  if (event.request.method !== "GET" || url.origin !== sw.location.origin) {
    return;
  }

  // Prefetches, prerenders and resource preloads stay with the browser — see
  // `isSpeculativeRequest`. Answering them risks caching a synthetic error
  // response that the following real navigation then reuses, or orphaning a
  // preload across service-worker worlds.
  if (isSpeculativeRequest(event.request)) {
    return;
  }

  // Only documents/RSC, API routes and this build's immutable assets. A
  // catch-all respondWith that re-fetches and returns Response.error() on
  // failure was the source of journal-route "Network fetch failed" noise.
  if (!shouldHandleRequest(event.request, url)) {
    return;
  }

  event.respondWith(onFetch(event));
});
