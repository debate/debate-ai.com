/**
 * @fileoverview Compact icon-button toolbar for the video search bar.
 * Contains layout, favorites, top-picks, and rankings toggles. Sort order
 * lives in {@link LibraryResultsControls}, not here.
 * @module components/video-search/SearchBarIconButtons
 */

import Image from "next/image"
import { Trophy, LayoutGrid, Rows3, Layers } from "lucide-react"
import { IconTopRounds } from "@debate-ai/icons/app-icons"
import { Button } from "../../../ui/primitives/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "../../../ui/primitives/tooltip"
import type { VideoViewMode } from "../../../hooks/useVideoState"

/** Props for the {@link SearchBarIconButtons} component. */
interface SearchBarIconButtonsProps {
  /** Current results layout. When omitted, the grid/list toggle button is hidden. */
  viewMode?: VideoViewMode
  /** Callback invoked with the new layout when the grid/list toggle is clicked. */
  onViewModeChange?: (mode: VideoViewMode) => void
  /** Whether the favorites-only filter is currently active. */
  showFavoritesOnly: boolean
  /** Callback invoked to toggle the favorites filter. */
  onToggleFavoritesOnly: () => void
  /** Whether the Top Picks view is currently active. */
  showTopPicksActive?: boolean
  /**
   * Callback invoked to toggle the Top Picks view.
   * When omitted the Top Picks button is hidden.
   */
  onToggleTopPicks?: () => void
  /** Whether related videos are folded into one stacked card/row. */
  stackedPlaylists?: boolean
  /**
   * Toggles stacked playlists. When omitted the button is hidden — the
   * rankings and glossary toolbars have no results grid to stack.
   */
  onToggleStackedPlaylists?: () => void
  /** Whether the Rankings view is currently active. */
  showRankingsActive?: boolean
  /**
   * Callback invoked to toggle the Rankings view.
   * When omitted the Rankings button is hidden.
   */
  onToggleRankings?: () => void
  /** Extra icon buttons injected by the parent, rendered after the built-in set. */
  extraButtons?: React.ReactNode
}

/**
 * Renders the compact icon-button row shown in the video search bar toolbar.
 * Buttons: layout, favorites, top picks (optional), rankings (optional),
 * and any additional {@link SearchBarIconButtonsProps.extraButtons}.
 * Sort-by-date / sort-by-views is in the results controls menu.
 *
 * @param props - See {@link SearchBarIconButtonsProps}.
 */
export function SearchBarIconButtons({
  viewMode,
  onViewModeChange,
  showFavoritesOnly,
  onToggleFavoritesOnly,
  stackedPlaylists,
  onToggleStackedPlaylists,
  showTopPicksActive,
  onToggleTopPicks,
  showRankingsActive,
  onToggleRankings,
  extraButtons,
}: SearchBarIconButtonsProps) {
  return (
    <div className="flex items-center gap-1 shrink-0">
      {/* Grid/list layout toggle (rendered only when onViewModeChange is provided) */}
      {onViewModeChange && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              className="shrink-0"
              variant="outline"
              size="icon"
              onClick={() =>
                onViewModeChange(viewMode === "list" ? "grid" : "list")
              }
            >
              {viewMode === "list" ? (
                <LayoutGrid className="h-4 w-4" />
              ) : (
                <Rows3 className="h-4 w-4" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {viewMode === "list"
              ? "Switch to grid view"
              : "Switch to row view"}
          </TooltipContent>
        </Tooltip>
      )}

      {/* Stacked playlists toggle: one card per group of related videos
          (a round and the analysis of it) instead of one card per video. */}
      {onToggleStackedPlaylists && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              className={`shrink-0 ${
                stackedPlaylists ? "bg-primary/20 ring-2 ring-primary" : ""
              }`}
              variant="outline"
              size="icon"
              onClick={onToggleStackedPlaylists}
              aria-pressed={!!stackedPlaylists}
              aria-label={
                stackedPlaylists ? "Unstack related videos" : "Stack related videos together"
              }
            >
              <Layers className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {stackedPlaylists
              ? "Related videos share a card — click to list them separately"
              : "Stack related videos (a round and its analysis) onto one card"}
          </TooltipContent>
        </Tooltip>
      )}

      {/* Top Picks toggle (rendered only when onToggleTopPicks is provided) */}
      {onToggleTopPicks && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              className={`shrink-0 ${
                showTopPicksActive ? "bg-primary/20 ring-2 ring-primary" : ""
              }`}
              variant="outline"
              size="icon"
              onClick={onToggleTopPicks}
            >
              <Image
                src={IconTopRounds}
                alt="Top Picks"
                width={16}
                height={16}
                className="h-4 w-4"
                unoptimized
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {showTopPicksActive ? "Show all debates" : "Show top picks"}
          </TooltipContent>
        </Tooltip>
      )}

      {/* Rankings toggle (rendered only when onToggleRankings is provided) */}
      {onToggleRankings && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              className={`shrink-0 ${
                showRankingsActive ? "bg-primary/20 ring-2 ring-primary" : ""
              }`}
              variant="outline"
              size="icon"
              onClick={onToggleRankings}
            >
              <Trophy className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {showRankingsActive ? "Show all debates" : "Show rankings"}
          </TooltipContent>
        </Tooltip>
      )}

      {extraButtons}
    </div>
  )
}
