/**
 * @fileoverview Results listing controls: clear New badges, hide debate-style
 * categories, and reset those preferences. Icon-only trigger matching the
 * sticky toolbar's other buttons.
 *
 * @module components/videos/search/LibraryResultsControls
 */

"use client"

import { useEffect, useRef, useState } from "react"
import { SlidersHorizontal } from "lucide-react"
import { Button } from "../../../ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../ui/primitives/dialog"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "../../../ui/primitives/tooltip"
import { DEBATE_STYLE_LABELS, DEBATE_STYLE_ORDER, type DebateStyle } from "../../../types/videos"
import { useVideoResultsPreferences } from "../../../hooks/useVideoResultsPreferences"
import {
  clearAllNewBadgeDismissals,
  clearNewBadgesForVideos,
} from "../../../state/videoNewBadgeDismissals"
import { getVideoIndexRows } from "../../../state/videoIndexCache"
import { isRecentlyPublished } from "../../../data/video-rows"
import { cn } from "../../../ui/lib/utils"

/** Props for {@link LibraryResultsControls}. */
export interface LibraryResultsControlsProps {
  /**
   * Video ids currently shown in the results that still carry a New badge.
   * Used when the in-browser index is not ready yet for "Clear all new".
   */
  visibleNewVideoIds?: readonly string[]
}

/**
 * Collects recently published video ids from the local index (preferred) or
 * the caller's visible list.
 */
export function collectClearableNewVideoIds(
  visibleNewVideoIds: readonly string[] = [],
  nowMs: number = Date.now(),
): string[] {
  const rows = getVideoIndexRows()
  if (rows && rows.length) {
    return rows.filter((row) => isRecentlyPublished(row.publishedMs, nowMs)).map((row) => row.videoId)
  }
  return [...new Set(visibleNewVideoIds.filter(Boolean))]
}

/**
 * SlidersHorizontal menu for clearing New badges and hiding style categories.
 */
export function LibraryResultsControls({ visibleNewVideoIds = [] }: LibraryResultsControlsProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const { hiddenStyles, setHidden, reset } = useVideoResultsPreferences()

  useEffect(() => {
    if (!menuOpen) return
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false)
    }
    window.addEventListener("mousedown", onPointer)
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("mousedown", onPointer)
      window.removeEventListener("keydown", onKey)
    }
  }, [menuOpen])

  function clearAllNew() {
    clearNewBadgesForVideos(collectClearableNewVideoIds(visibleNewVideoIds))
    setMenuOpen(false)
  }

  function resetAll() {
    clearAllNewBadgeDismissals()
    reset()
    setMenuOpen(false)
    setCategoriesOpen(false)
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant={menuOpen || hiddenStyles.size > 0 ? "secondary" : "outline"}
            size="icon"
            aria-label="Results controls"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            data-testid="library-results-controls"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Results controls</TooltipContent>
      </Tooltip>

      {menuOpen && (
        <div
          role="menu"
          aria-label="Results controls"
          className="absolute right-0 top-full z-50 mt-1 min-w-48 rounded-md border border-border bg-popover p-1 text-sm text-popover-foreground shadow-md"
        >
          <button
            type="button"
            role="menuitem"
            data-testid="clear-all-new"
            className="flex w-full items-center rounded-sm px-2 py-1.5 text-left hover:bg-accent hover:text-accent-foreground"
            onClick={clearAllNew}
          >
            Clear all new
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="hide-categories"
            className="flex w-full items-center rounded-sm px-2 py-1.5 text-left hover:bg-accent hover:text-accent-foreground"
            onClick={() => {
              setMenuOpen(false)
              setCategoriesOpen(true)
            }}
          >
            Hide categories…
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="reset-results-defaults"
            className="flex w-full items-center rounded-sm px-2 py-1.5 text-left hover:bg-accent hover:text-accent-foreground"
            onClick={resetAll}
          >
            Reset all to default
          </button>
        </div>
      )}

      <Dialog open={categoriesOpen} onOpenChange={setCategoriesOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hide categories</DialogTitle>
            <DialogDescription>
              Choose which debate formats to leave out of All Videos results. Lectures without a
              format stay visible. You can still open a hidden format from its own page or the
              style dropdown.
            </DialogDescription>
          </DialogHeader>
          <ul className="grid max-h-72 gap-1 overflow-y-auto py-2" data-testid="hide-categories-list">
            {DEBATE_STYLE_ORDER.map((style) => {
              const checked = hiddenStyles.has(style)
              return (
                <li key={style}>
                  <label
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent",
                      checked && "bg-accent/60",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={checked}
                      onChange={(event) => setHidden(style as DebateStyle, event.target.checked)}
                    />
                    <span>{DEBATE_STYLE_LABELS[style]}</span>
                  </label>
                </li>
              )
            })}
          </ul>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCategoriesOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
