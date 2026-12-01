"use client"

/**
 * @fileoverview Star toggle for pinning/unpinning a tool as a favorite —
 * TODO.md idea #17, "integrate tools into user settings" follow-up. Used in
 * every tool page's header (`ToolPageHeader`), which is where a tool is
 * starred; the starred list shows on the Features page's "Your tools" strip
 * (`YourTools`) and in the command palette's Favorites group.
 *
 * Render it as a sibling of any `<Link>`, not nested inside one — a
 * `<button>` inside an `<a>` is invalid HTML and confuses screen readers.
 *
 * @module components/tools/favorites/FavoriteToolButton
 */

import { Star } from "lucide-react"
import { cn } from "../../../ui/lib/utils"
import { useFavoriteTools } from "../../../lib/hooks/useFavoriteTools"

export function FavoriteToolButton({
  href,
  label,
  className,
}: {
  href: string
  label: string
  className?: string
}) {
  const { isFavorite, toggleFavorite, loaded } = useFavoriteTools()
  const active = isFavorite(href)

  return (
    <button
      type="button"
      aria-label={active ? `Remove ${label} from favorites` : `Add ${label} to favorites`}
      aria-pressed={active}
      onClick={() => toggleFavorite(href)}
      className={cn(
        "z-10 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
        active && "text-amber-500 hover:text-amber-500",
        !loaded && "invisible",
        className,
      )}
    >
      <Star className={cn("h-4 w-4", active && "fill-current")} />
    </button>
  )
}
