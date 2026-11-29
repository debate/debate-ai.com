/**
 * @fileoverview The "Who debated whom" card's season select: the current
 * season and the ten before it, newest first, with seasons that have no
 * synced rounds marked.
 * @module @debate-ai/rankings/leaderboard/network/HeadToHeadSeasonSelect
 */

"use client"

import { headToHeadSeasonLabel } from "./headToHeadSeasons"

export function HeadToHeadSeasonSelect({
  value,
  seasons,
  current,
  withData,
  onChange,
}: {
  value: number
  /** Season years, newest first. */
  seasons: readonly number[]
  /** The current season year (always has the live graph). */
  current: number
  /** Past season years that have rounds; others are marked "no data". */
  withData: ReadonlySet<number>
  onChange: (season: number) => void
}) {
  return (
    <label className="flex items-center gap-1 text-xs">
      <span className="text-muted-foreground">Season</span>
      <select
        aria-label="Who debated whom season"
        data-testid="h2h-season-select"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-6 rounded border bg-background px-1 text-xs"
      >
        {seasons.map((season) => (
          <option key={season} value={season}>
            {headToHeadSeasonLabel(season)}
            {season === current ? " (current)" : withData.has(season) ? "" : " · no data"}
          </option>
        ))}
      </select>
    </label>
  )
}
