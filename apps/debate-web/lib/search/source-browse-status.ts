/**
 * @fileoverview Rewrites a busy `/source/{slug}` HTML response to 503.
 *
 * Next/vinext Server Components can only change the status through the
 * 401/403/404 fallbacks (`unauthorized()`, `forbidden()`, `notFound()`).
 * The page still renders the "try again" body; the Worker applies 503 and
 * `Retry-After` after `handler.fetch`, using the request-scoped flag in
 * `lib/database/context.ts`.
 *
 * @module lib/search/source-browse-status
 */

import { BUSY_RETRY_AFTER_SECONDS } from "@/lib/api/route-errors"

/** 503 + Retry-After for a source browse page that could not read D1. */
export function withSourceBrowseBusyStatus(response: Response): Response {
  const headers = new Headers(response.headers)
  headers.set("Retry-After", String(BUSY_RETRY_AFTER_SECONDS))
  headers.set("Cache-Control", "no-store")
  return new Response(response.body, {
    status: 503,
    statusText: "Service Unavailable",
    headers,
  })
}
