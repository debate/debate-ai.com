/**
 * @fileoverview Compact icon-button toolbar for the video search bar.
 * Contains stacked-playlist, top-picks, and rankings toggles. Sort order
 * and the grid/row layout switch live in {@link LibraryResultsControls},
 * not here.
 * @module components/video-search/SearchBarIconButtons
 */

import Image from "next/image"
import { Trophy, Layers } from "lucide-react"
import { IconTopRounds } from "@debate-ai/icons/app-icons"
import { Button } from "../../../ui/primitives/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "../../../ui/primitives/tooltip"

/** Props for the {@link SearchBarIconButtons} component. */
interface SearchBarIconButtonsProps {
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
 * Buttons: stacked playlists (optional), top picks (optional), rankings
 * (optional), and any additional {@link SearchBarIconButtonsProps.extraButtons}.
 * Sort-by-date / sort-by-views and the grid/row layout switch are in the
 * results controls menu.
 *
 * @param props - See {@link SearchBarIconButtonsProps}.
 */
export function SearchBarIconButtons({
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
