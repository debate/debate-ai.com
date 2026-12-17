/**
 * @fileoverview Yellow "New" pill on video results for uploads from the last
 * two weeks. Clicking dismisses the badge for that video (persisted).
 *
 * @module components/video-card/NewVideoBadge
 */

"use client"

import { cn } from "../../../ui/lib/utils"

/** Props for {@link NewVideoBadge}. */
export interface NewVideoBadgeProps {
  /** Dismisses this video's New indicator when the badge is clicked. */
  onDismiss: () => void;
  /** Extra positioning classes (e.g. absolute placement on a thumbnail). */
  className?: string;
  /** Tighter padding for dense list rows. */
  compact?: boolean;
}

/**
 * Clickable yellow New badge. Stops propagation so a card/row click does not
 * open the watch page when clearing the indicator.
 */
export function NewVideoBadge({ onDismiss, className, compact = false }: NewVideoBadgeProps) {
  return (
    <button
      type="button"
      data-testid="video-new-badge"
      title="New in the last 2 weeks — click to dismiss"
      aria-label="New video — click to dismiss"
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onDismiss()
      }}
      className={cn(
        "shrink-0 rounded-full border border-amber-500/70 bg-amber-400 font-bold uppercase tracking-wide text-amber-950",
        "hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600",
        compact ? "px-1 py-px text-[9px] leading-tight" : "px-1.5 py-0.5 text-[10px] leading-tight",
        className,
      )}
    >
      New
    </button>
  )
}
