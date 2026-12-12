/**
 * @fileoverview Dialog wrapping {@link YouTubeStatsCharts} for the results
 * controls menu. Charts (recharts) load on first open.
 * @module components/videos/youtube-stats/YouTubeStatsModal
 */

"use client"

import { lazy, Suspense } from "react"
import { Loader2 } from "lucide-react"
import { Dialog, DialogContent, DialogTitle } from "../../../ui/primitives/dialog"
import type { YouTubeStats } from "./YouTubeStatsCharts"

/** Charts + recharts; deferred until the dialog opens. */
const YouTubeStatsCharts = lazy(() =>
  import("./YouTubeStatsCharts").then((m) => ({ default: m.YouTubeStatsCharts })),
)

/** Props for {@link YouTubeStatsModal}. */
export interface YouTubeStatsModalProps {
  /** `/api/youtube-stats` payload; dialog content needs a resolved object. */
  stats: YouTubeStats
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Large scrollable dialog for channel tables and view/video charts.
 */
export function YouTubeStatsModal({ stats, open, onOpenChange }: YouTubeStatsModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-7xl overflow-y-auto">
        <Suspense
          fallback={
            <div className="flex h-48 items-center justify-center">
              <DialogTitle className="sr-only">YouTube Channel Statistics</DialogTitle>
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          }
        >
          <DialogTitle className="sr-only">YouTube Channel Statistics</DialogTitle>
          <YouTubeStatsCharts stats={stats} />
        </Suspense>
      </DialogContent>
    </Dialog>
  )
}
