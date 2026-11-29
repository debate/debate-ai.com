/**
 * @fileoverview The "Who debated whom" card's empty state: a season with no
 * synced rounds (a past season whose Tabroom pairings need a signed-in
 * session, or a Parli season before its Tabroom rounds are available; the
 * National Parliamentary Debate League publishes points with no pairings),
 * or the rounds still loading.
 * @module @debate-ai/rankings/leaderboard/network/HeadToHeadNetworkEmpty
 */

import type { ReactNode } from "react"
import { Network } from "lucide-react"

/** The graph card's frame and title with a note in place of the graph. */
export function HeadToHeadNetworkEmpty({
  className = "",
  title = "Who debated whom",
  message = "No Tabroom round data for Parli yet. The league publishes points per team, not the ballots or pairings behind them; record sheets appear here once its Tabroom tournaments are synced.",
  controls,
}: {
  className?: string
  title?: string
  message?: ReactNode
  /** Controls beside the title (the graph's season select). */
  controls?: ReactNode
}) {
  const headingId = title === "Who debated whom" ? "h2h-network-title" : "parli-sheets-title"
  return (
    <section aria-labelledby={headingId} className={`mb-4 rounded-lg border p-3 sm:p-4 ${className}`}>
      <div className="mb-3 flex items-center gap-2">
        <Network className="h-4 w-4 text-violet-500" aria-hidden />
        <h2 id={headingId} className="text-base font-semibold">
          {title}
        </h2>
        {controls && <div className="ml-auto flex items-center gap-2">{controls}</div>}
      </div>
      <p className="py-6 text-center text-sm text-muted-foreground" data-testid="h2h-network-empty">
        {message}
      </p>
    </section>
  )
}
