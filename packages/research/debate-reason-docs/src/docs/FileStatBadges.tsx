/**
 * @fileoverview The small quote-count badge a file row shows between its icon
 * and its name, in both the Topic Starters tree and My Personal Documents. The
 * same number is in the row's hover text
 * (`lib/file-stats/file-stats.ts#formatFileHoverText`); a count of zero, or
 * one not counted yet, shows no badge so empty rows stay quiet. Badges are
 * numbers only (no icons); quotes are tinted primary.
 *
 * @module docs/FileStatBadges
 */

import { cn } from "../ui/lib/utils"

export interface FileStatBadgesProps {
  quoteCount?: number | null
  className?: string
}

const BADGE = "inline-flex h-4 shrink-0 items-center rounded px-1 text-[10px] font-medium leading-none tabular-nums"

/** Quote count as a badge; renders nothing when zero or uncounted. */
export function FileStatBadges({ quoteCount, className }: FileStatBadgesProps) {
  const quotes = quoteCount ?? 0
  if (quotes <= 0) return null
  return (
    <span className={cn("flex shrink-0 items-center gap-0.5", className)}>
      <span className={cn(BADGE, "bg-primary/10 text-primary")} aria-label={`${quotes} ${quotes === 1 ? "quote" : "quotes"}`} data-testid="file-quote-badge">
        {quotes.toLocaleString("en-US")}
      </span>
    </span>
  )
}
