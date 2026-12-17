"use client"

/**
 * @fileoverview Default full-viewport placeholder while {@link DebateFlowPage}
 * hydrates the bulk store. The web app replaces this with its random loading
 * animation via the `loadingFallback` prop; this keeps the package usable on
 * its own without depending on `debate-webview`.
 */

import { Loader2 } from "lucide-react"

export function DebatePageLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading debate workspace"
      data-testid="debate-page-loading"
      className="flex h-screen w-full items-center justify-center bg-background"
    >
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
    </div>
  )
}
