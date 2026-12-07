/**
 * @fileoverview The compact stat box a school or team page lays out in a grid:
 * a small label and a value in one tight bordered tile. Extra detail (notes,
 * sources, splits) goes in the hover title so the tile stays mascot-height.
 * @module leaderboard/profile/StatTile
 */

import type { ReactNode } from "react"

/**
 * @param props.label - What the number is.
 * @param props.value - The number (or a short node, e.g. `#3 of 198`).
 * @param props.note - Extra detail; shown only in the hover title.
 * @param props.title - Hover text; combined with `note` when both are set.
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
  const noteText =
    note == null || note === false
      ? undefined
      : typeof note === "string" || typeof note === "number"
        ? String(note)
        : undefined
  const tip = [title, noteText].filter(Boolean).join("\n") || undefined
  return (
    <div className="rounded border bg-card px-1.5 py-1" title={tip}>
      <div className="text-[10px] leading-tight text-muted-foreground">{label}</div>
      <div className="text-sm font-semibold leading-tight tabular-nums">{value}</div>
    </div>
  )
}
