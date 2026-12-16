/**
 * Sends the offline build's same-origin `/api/*` requests to the live site.
 *
 * The app is written for debate-ai.com, where `fetch("/api/...")` and
 * better-auth's client (based at `location.origin`) reach the Worker on the
 * same origin. Here that origin is the wrapper's bundled `tauri://localhost`,
 * with nothing behind it. Installed on import, from main.tsx's first import,
 * so it is in place before the app's own modules evaluate.
 *
 * Public catalogue GETs also go through {@link fetchWithApiCache}: IndexedDB
 * stale-while-revalidate, because this host disables the live site's service
 * worker and older phones otherwise wait on every cold `/api` round-trip.
 */

import { fetchWithApiCache } from "./api-response-cache"

/** The site behind the offline build: where `/api` and sign-in go. */
export const SITE: string = __WRAPPER_SITE__

// Replaced at build time with the profile's `offline.site` (scripts/build-offline.mjs).
declare const __WRAPPER_SITE__: string

export function installApiProxy(): void {
  const nativeFetch = window.fetch.bind(window)
  const pageOrigin = window.location.origin
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    const url = new URL(request.url, pageOrigin)
    if (url.origin !== pageOrigin || !url.pathname.startsWith("/api/")) {
      return nativeFetch(request)
    }
    const remote = new Request(`${SITE}${url.pathname}${url.search}`, request)
    return fetchWithApiCache(remote, url.pathname, (req) =>
      nativeFetch(req, { credentials: "omit" }),
    )
  }
}

installApiProxy()
