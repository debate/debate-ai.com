/**
 * @fileoverview Table cell showing places moved since the baseline (`+8`, `-4`, `0`); blank when not ranked then.
 * @module leaderboard/RankChangeCell
 */

"use client"

import { cn } from "./ui/lib/utils"
import { formatRankChange, type RankChange } from "./rankChange"

/**
 * Green for moving up, red for dropping, muted for no change.
 *
 * @param props.change - From `buildRankChanges`; `null` or `undefined` (not ranked then) renders blank.
 */
export function RankChangeCell({ change }: { change: RankChange | undefined }) {
  if (change === undefined || change === null) return null
  const label =
    change === 0
      ? "Same rank as in the earlier rankings"
      : `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} ${Math.abs(change) === 1 ? "place" : "places"} since the earlier rankings`
  return (
    <span
      title={label}
      aria-label={label}
      className={cn(
        "font-medium",
        change > 0 && "text-emerald-600 dark:text-emerald-400",
        change < 0 && "text-red-600 dark:text-red-400",
        change === 0 && "text-muted-foreground",
      )}
    >
      {formatRankChange(change)}
    </span>
  )
}
