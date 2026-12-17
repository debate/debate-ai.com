"use client"

/**
 * @fileoverview The star at the end of a tool row in the Ctrl/Cmd-K palette.
 *
 * It sits inside a cmdk item, so it must not steal the item's click (that
 * would open the tool) or the input's focus (arrow keys and typing live
 * there): the press is swallowed and the button is left out of the tab order.
 * Keyboard users star the selected row with Ctrl/Cmd-D instead
 * (`palette-favorites.ts`). An unstarred star only shows on the hovered or
 * selected row, and always on touch screens, which have no hover.
 *
 * @module components/layout/command-palette/PaletteFavoriteStar
 */

import type { MouseEvent, PointerEvent } from "react"
import { Star } from "lucide-react"
import { cn } from "../../../ui/lib/utils"

export function PaletteFavoriteStar({
  label,
  active,
  onToggle,
}: {
  label: string
  active: boolean
  onToggle: () => void
}) {
  const swallow = (e: PointerEvent | MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }
  return (
    <button
      type="button"
      tabIndex={-1}
      data-palette-star=""
      aria-label={active ? `Remove ${label} from favorites` : `Add ${label} to favorites`}
      aria-pressed={active}
      title={active ? "Unstar (Ctrl/Cmd-D)" : "Star (Ctrl/Cmd-D)"}
      onPointerDown={swallow}
      onMouseDown={swallow}
      onClick={(e) => {
        swallow(e)
        onToggle()
      }}
      className={cn(
        "shrink-0 rounded-md p-1 text-muted-foreground transition-opacity hover:bg-background hover:text-foreground",
        active
          ? "text-amber-500 hover:text-amber-500"
          : "opacity-0 group-hover/row:opacity-100 group-data-[selected=true]/row:opacity-100 [@media(hover:none)]:opacity-100",
      )}
    >
      <Star className={cn("!size-4", active && "fill-current")} />
    </button>
  )
}
