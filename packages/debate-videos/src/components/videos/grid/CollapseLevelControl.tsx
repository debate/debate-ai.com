/**
 * @fileoverview The `- Ln +` stepper that opens and closes every group of the
 * round tree at once. It lives in the search toolbar, right after the season
 * dropdown, rather than in the table header: the toolbar stays pinned while
 * the grid scrolls, so the control is always within reach.
 * @module components/videos/grid/CollapseLevelControl
 */

import { cn } from "../../../ui/lib/utils"

/** Props for {@link CollapseLevelControl}. */
export interface CollapseLevelControlProps {
  /** Current level, 1 (seasons only) … `maxLevel` (every video). */
  level: number
  /** Deepest level the tree has. */
  maxLevel: number
  /** Called with the level the user stepped to. */
  onChange: (level: number) => void
  className?: string
}

const STEP_BUTTON =
  "flex h-5 w-5 items-center justify-center rounded border border-border text-xs leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

/**
 * Minus button, level label and plus button. Both buttons are real buttons
 * (Tab / Enter / Space) and disable at the ends of the range; the label is a
 * polite live region so the new level is announced.
 */
export function CollapseLevelControl({ level, maxLevel, onChange, className }: CollapseLevelControlProps) {
  return (
    <span
      role="group"
      aria-label="Collapse level"
      data-testid="collapse-level-control"
      className={cn("inline-flex shrink-0 items-center gap-1", className)}
    >
      <button
        type="button"
        aria-label="Collapse one level"
        disabled={level <= 1}
        onClick={() => onChange(Math.max(1, level - 1))}
        className={cn(STEP_BUTTON, level <= 1 ? "cursor-not-allowed opacity-40" : "hover:border-primary hover:text-primary")}
      >
        −
      </button>
      <span aria-live="polite" className="w-6 text-center text-[11px] font-semibold tabular-nums text-primary">
        L{level}
      </span>
      <button
        type="button"
        aria-label="Expand one level"
        disabled={level >= maxLevel}
        onClick={() => onChange(Math.min(maxLevel, level + 1))}
        className={cn(
          STEP_BUTTON,
          level >= maxLevel ? "cursor-not-allowed opacity-40" : "hover:border-primary hover:text-primary",
        )}
      >
        +
      </button>
    </span>
  )
}
