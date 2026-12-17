"use client"

/**
 * @fileoverview Full-viewport loader for `/debate` (FIAT) while the round
 * workspace hydrates.
 *
 * Shown from two places so the page never flashes an empty start screen:
 * the route's `Suspense` fallback (chunk download) and `DebateFlowPage`'s
 * `loadingFallback` (IndexedDB bulk-store hydrate, and opening a full
 * debate from query params). One of the seventeen SVG clips from
 * {@link LoadingAnimation} is drawn at random per mount.
 */

import { LoadingAnimation } from "../../ui/loaders/LoadingAnimation"

export function DebatePageLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading debate workspace"
      data-testid="debate-page-loading"
      className="flex h-screen w-full items-center justify-center bg-background"
    >
      <LoadingAnimation />
    </div>
  )
}
