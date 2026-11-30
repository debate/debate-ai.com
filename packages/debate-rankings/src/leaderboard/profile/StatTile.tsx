/**
 * @fileoverview The compact stat box a school or team page lays out in a grid:
 * a small label, a value and an optional note, in one tight bordered tile.
 * @module leaderboard/profile/StatTile
 */

import type { ReactNode } from "react"

/**
 * @param props.label - What the number is.
 * @param props.value - The number (or a short node, e.g. `#3 of 198`).
 * @param props.note - A line under the value in smaller type.
 * @param props.title - Hover text.
 */
export function StatTile({
  label,
  value,
  note,
  title,
}: {
  label: string
  value: ReactNode
  note?: ReactNode
  title?: string
}) {
  return (
    <div className="rounded-md border bg-card px-2.5 py-1.5" title={title}>
      <div className="text-xs leading-tight text-muted-foreground">{label}</div>
      <div className="text-base font-semibold leading-snug tabular-nums">{value}</div>
      {note ? <div className="text-xs leading-tight tabular-nums text-muted-foreground/80">{note}</div> : null}
    </div>
  )
}
