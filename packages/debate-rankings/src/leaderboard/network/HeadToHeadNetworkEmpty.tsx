/**
 * @fileoverview The "Who debated whom" card's empty state: a season with no
 * synced rounds (a past season whose Tabroom pairings need a signed-in
 * session, or a Parli season before its Tabroom rounds are available; the
 * National Parliamentary Debate League publishes points with no pairings),
 * or the rounds still loading.
 * @module @debate-ai/rankings/leaderboard/network/HeadToHeadNetworkEmpty
 */

import type { ReactNode } from "react"

/** The graph card's frame with a note in place of the graph. */
export function HeadToHeadNetworkEmpty({
  className = "",
  message = "No Tabroom round data for Parli yet. The league publishes points per team, not the ballots or pairings behind them; the graph appears here once its Tabroom tournaments are synced.",
  controls,
}: {
  className?: string
  message?: ReactNode
  /** Controls above the empty note (the graph's season select). */
  controls?: ReactNode
}) {
  return (
    <section aria-label="Head-to-head network" data-testid="h2h-network" className={`mb-4 rounded-lg border p-3 sm:p-4 ${className}`}>
      {controls && <div className="mb-3 flex items-center justify-end gap-2">{controls}</div>}
      <p className="py-6 text-center text-sm text-muted-foreground" data-testid="h2h-network-empty">
        {message}
      </p>
    </section>
  )
}
