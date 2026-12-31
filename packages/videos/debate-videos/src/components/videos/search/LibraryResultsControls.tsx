/**
 * @fileoverview Results listing controls: sort by date/views, grid/row layout,
 * clear New badges, hide debate-style and lecture categories (with Reset all
 * hidden in that dialog), Top Channels Stats, and add-to-library. Icon-only
 * trigger matching the sticky toolbar's other buttons.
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
import { LECTURE_CATEGORIES } from "../../../data/lecture-classifier"
import { normalizeCategoryKey } from "../../../data/video-rows"
import {
  DEBATE_STYLE_LABELS,
  DEBATE_STYLE_ORDER,
  lectureCategoryDisplayLabel,
  type DebateStyle,
} from "../../../types/videos"
import { useVideoResultsPreferences } from "../../../hooks/useVideoResultsPreferences"
import {
  clearAllNewBadgeDismissals,
  clearNewBadgesForVideos,
} from "../../../state/videoNewBadgeDismissals"
import { markAllNewBadgesSeen } from "../../../state/videoResultsPreferences"
import { getVideoIndexRows } from "../../../state/videoIndexCache"
import { isRecentlyPublished } from "../../../data/video-rows"
import { cn } from "../../../ui/lib/utils"
import { SubmitToLibraryDialog } from "./SubmitToLibraryDialog"
import { YouTubeStatsModal } from "../youtube-stats/YouTubeStatsModal"
import type { YouTubeStats } from "../youtube-stats/YouTubeStatsCharts"
import type { VideoViewMode } from "../../../hooks/useVideoState"

/** Props for {@link LibraryResultsControls}. */
export interface LibraryResultsControlsProps {
  /**
   * Video ids currently shown in the results that still carry a New badge.
   * Used when the in-browser index is not ready yet for "Clear all new".
   */
  visibleNewVideoIds?: readonly string[]
  /**
   * `/api/youtube-stats` payload. When null/unavailable the Top Channels Stats
   * menu entry is omitted (same rule as the old standalone modal button).
   */
  youtubeStats?: YouTubeStats | null
  /** Active sort (`"Recency"` = by date, `"Views"`). */
  sortOrder?: string
  /** Toggles between date and views sort when the menu item is chosen. */
  onSortChange?: (value: string) => void
  /** Current results layout. Shown with {@link onViewModeChange}. */
  viewMode?: VideoViewMode
  /**
   * Switches grid vs row layout. When omitted the menu item is hidden —
   * rankings and glossary toolbars have no results grid to switch.
   */
  onViewModeChange?: (mode: VideoViewMode) => void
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
 * SlidersHorizontal menu for sort order, grid/row layout, clearing New
 * badges, hiding style and lecture categories, channel stats, and
 * submitting to the library.
 * Reset all hidden lives in the Hide categories dialog, not the menu.
 */
export function LibraryResultsControls({
  visibleNewVideoIds = [],
  youtubeStats = null,
  sortOrder = "Recency",
  onSortChange,
  viewMode = "list",
  onViewModeChange,
}: LibraryResultsControlsProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const [submitOpen, setSubmitOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const {
    hiddenStyles,
    hiddenLectureCategories,
    setHidden,
    setLectureCategoryHidden,
    reset,
  } = useVideoResultsPreferences()
  const hasHiddenCategories = hiddenStyles.size > 0 || hiddenLectureCategories.size > 0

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
    // Watermark zeros category new-count pills even before the index remaps
    // every id; per-id dismissals still clear result badges immediately.
    const nowMs = Date.now()
    markAllNewBadgesSeen(nowMs)
    clearNewBadgesForVideos(collectClearableNewVideoIds(visibleNewVideoIds), () => new Date(nowMs))
    setMenuOpen(false)
  }

  function resetAll() {
    clearAllNewBadgeDismissals()
    reset()
    setMenuOpen(false)
    setCategoriesOpen(false)
  }

  function toggleSort() {
    onSortChange?.(sortOrder === "Recency" ? "Views" : "Recency")
    setMenuOpen(false)
  }

  function toggleViewMode() {
    onViewModeChange?.(viewMode === "list" ? "grid" : "list")
    setMenuOpen(false)
  }

  const sortedByDate = sortOrder === "Recency"
  const inListView = viewMode === "list"

  return (
    <div ref={rootRef} className="relative shrink-0">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant={menuOpen || hasHiddenCategories ? "secondary" : "outline"}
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
          {onSortChange ? (
            <button
              type="button"
              role="menuitem"
              data-testid="sort-by-date"
              className="flex w-full items-center rounded-sm px-2 py-1.5 text-left hover:bg-accent hover:text-accent-foreground"
              onClick={toggleSort}
            >
              {sortedByDate ? "Sort by views" : "Sort by date"}
            </button>
          ) : null}
          {onViewModeChange ? (
            <button
              type="button"
              role="menuitem"
              data-testid="switch-view-mode"
              className="flex w-full items-center rounded-sm px-2 py-1.5 text-left hover:bg-accent hover:text-accent-foreground"
              onClick={toggleViewMode}
            >
              {inListView ? "Switch to grid view" : "Switch to row view"}
            </button>
          ) : null}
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
          {youtubeStats ? (
            <button
              type="button"
              role="menuitem"
              data-testid="top-channels-stats"
              className="flex w-full items-center rounded-sm px-2 py-1.5 text-left hover:bg-accent hover:text-accent-foreground"
              onClick={() => {
                setMenuOpen(false)
                setStatsOpen(true)
              }}
            >
              Top Channels Stats
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            data-testid="add-to-library"
            className="flex w-full items-center rounded-sm px-2 py-1.5 text-left hover:bg-accent hover:text-accent-foreground"
            onClick={() => {
              setMenuOpen(false)
              setSubmitOpen(true)
            }}
          >
            Add to the library
          </button>
        </div>
      )}

      <Dialog open={categoriesOpen} onOpenChange={setCategoriesOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hide categories</DialogTitle>
            <DialogDescription>
              Choose which debate formats and lecture shelves to leave out of All Videos results.
              Hidden items also drop from the results gallery and style filter; you can still open
              any format or lecture category from its own page.
            </DialogDescription>
          </DialogHeader>
          <div className="grid max-h-72 gap-3 overflow-y-auto py-2" data-testid="hide-categories-list">
            <div>
              <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">Debate formats</p>
              <ul className="grid gap-1">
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
            </div>
            <div>
              <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">Lecture categories</p>
              <ul className="grid gap-1" data-testid="hide-lecture-categories-list">
                {LECTURE_CATEGORIES.map((label) => {
                  const key = normalizeCategoryKey(label)
                  const checked = hiddenLectureCategories.has(key)
                  return (
                    <li key={key}>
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
                          onChange={(event) => setLectureCategoryHidden(key, event.target.checked)}
                        />
                        <span>{lectureCategoryDisplayLabel(label)}</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </div>
          </div>
          <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
            <Button
              type="button"
              variant="outline"
              data-testid="reset-results-defaults"
              onClick={resetAll}
            >
              Reset all hidden
            </Button>
            <Button type="button" variant="outline" onClick={() => setCategoriesOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {youtubeStats ? (
        <YouTubeStatsModal stats={youtubeStats} open={statsOpen} onOpenChange={setStatsOpen} />
      ) : null}
      <SubmitToLibraryDialog open={submitOpen} onOpenChange={setSubmitOpen} />
    </div>
  )
}
