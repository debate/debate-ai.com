/**
 * @fileoverview Search bar with debounced text input plus season, style, and icon-button filters.
 * @module components/video-search/VideoSearchBar
 */

import { useState, useEffect } from "react"
import { Search, X } from "lucide-react"
import { Badge } from "../../../ui/primitives/badge"
import { Input } from "../../../ui/primitives/input"
import { cn } from "../../../ui/lib/utils"
import { GlowingEffect } from "../../../ui/effects/glowing-effect"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider,
} from "../../../ui/primitives/tooltip"
import type { DebateStyle, VideoFacets } from "../../../types/videos"
import type { VideoViewMode } from "../../../hooks/useVideoState"
import { useVideoSearchCounts } from "./useVideoSearchCounts"
import { SeasonDropdown } from "./SeasonDropdown"
import { StyleDropdown } from "./StyleDropdown"
import { SearchBarIconButtons } from "./SearchBarIconButtons"

/** Props for the {@link VideoSearchBar} component. */
interface VideoSearchBarProps {
  /** Current value of the search input. */
  searchTerm: string
  /** Currently active sort order (e.g. `"Recency"` or `"Views"`). */
  sortOrder: string
  /** Whether the search input is focused; controls the glowing outline effect. */
  isSearchFocused: boolean
  /** Whether video thumbnails are currently visible in the grid. */
  showThumbnails: boolean
  /** Currently selected season year (e.g. `"2026"`), or `undefined` for all seasons. */
  selectedYear?: string
  /** Callback invoked with the new search string on every (debounced) input change. */
  onSearchChange: (value: string) => void
  /** Callback invoked when the search input receives focus. */
  onSearchFocus: () => void
  /** Callback invoked when the search input loses focus. */
  onSearchBlur: () => void
  /** Callback invoked when the clear-search (×) button is clicked. */
  onClearSearch: () => void
  /** Callback invoked with the newly selected sort option value. */
  onSortChange: (value: string) => void
  /** Current results layout. When omitted, the grid/list toggle button is hidden. */
  viewMode?: VideoViewMode
  /** Callback invoked with the new layout when the grid/list toggle is clicked. */
  onViewModeChange?: (mode: VideoViewMode) => void
  /** Callback invoked with the new season year, or empty string to clear. */
  onYearChange?: (value: string) => void
  /** Callback invoked to toggle thumbnail visibility. */
  onToggleThumbnails: () => void
  /** Whether to show only favourite videos. */
  showFavoritesOnly: boolean
  /** Callback invoked to toggle the favourites filter. */
  onToggleFavoritesOnly: () => void
  /** Whether related videos are folded into one stacked card/row. */
  stackedPlaylists?: boolean
  /** Callback invoked to toggle stacked playlists. When omitted the button is hidden. */
  onToggleStackedPlaylists?: () => void
  /** Whether the Top Picks view is currently active. */
  showTopPicksActive?: boolean
  /** Callback invoked to toggle the Top Picks view. When omitted the button is hidden. */
  onToggleTopPicks?: () => void
  /** Whether the Rankings view is currently active. */
  showRankingsActive?: boolean
  /** Callback invoked to toggle the Rankings view. When omitted the button is hidden. */
  onToggleRankings?: () => void
  /** Total number of videos matching the current filter, shown as a badge. */
  totalVideos?: number
  /** Currently selected debate-style filter. */
  selectedStyle?: DebateStyle | ""
  /** Callback invoked when the style filter changes. When omitted the dropdown is hidden. */
  onStyleChange?: (style: DebateStyle | "") => void
  /** Season/style counts for the dropdowns, computed server-side. */
  facets?: VideoFacets | null
  /** Custom element rendered immediately after the search input. */
  afterSearchElement?: React.ReactNode
  /** Custom element rendered immediately after the season dropdown (e.g. the `- Ln +` level stepper). */
  afterSeasonElement?: React.ReactNode
  /** Extra icon buttons rendered after the built-in icon buttons. */
  extraButtons?: React.ReactNode
  /**
   * Forces vertical stacking of every row regardless of viewport width. Used
   * in the persistent left sidebar, whose column stays narrow even on wide
   * viewports where the `sm:` breakpoint would otherwise switch to a row layout.
   */
  stacked?: boolean
  /**
   * Phrases offered in a dropdown under the input when it is clicked, chosen
   * for the active category (see `getSearchPhrases`). Omit to disable.
   */
  suggestedPhrases?: string[]
}

/**
 * Toolbar row containing a debounced text search input, an optional season-year
 * dropdown, an optional debate-style dropdown, a compact icon-button strip
 * (sort, favourites, top picks, rankings), and a total-video count badge.
 *
 * Input changes are debounced by 2 s before propagating to the parent via
 * {@link VideoSearchBarProps.onSearchChange}, keeping expensive filter passes
 * off the hot path while the user is still typing.
 *
 * @param props - See {@link VideoSearchBarProps}.
 */
export function VideoSearchBar({
  searchTerm,
  sortOrder,
  isSearchFocused,
  showThumbnails,
  selectedYear,
  onSearchChange,
  onSearchFocus,
  onSearchBlur,
  onClearSearch,
  onSortChange,
  viewMode,
  onViewModeChange,
  onYearChange,
  onToggleThumbnails,
  showFavoritesOnly,
  onToggleFavoritesOnly,
  stackedPlaylists,
  onToggleStackedPlaylists,
  showTopPicksActive,
  onToggleTopPicks,
  showRankingsActive,
  onToggleRankings,
  totalVideos,
  selectedStyle,
  onStyleChange,
  facets = null,
  afterSearchElement,
  afterSeasonElement,
  extraButtons,
  stacked = false,
  suggestedPhrases = [],
}: VideoSearchBarProps) {
  /** Mirrors searchTerm locally so the input stays responsive while debouncing. */
  const [localSearchTerm, setLocalSearchTerm] = useState(searchTerm)

  // Sync local mirror when the parent clears the search term externally.
  useEffect(() => {
    setLocalSearchTerm(searchTerm)
  }, [searchTerm])

  // Propagate the debounced value to the parent after 2 s of inactivity.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (localSearchTerm !== searchTerm) {
        onSearchChange(localSearchTerm)
      }
    }, 2000)
    return () => clearTimeout(timer)
  }, [localSearchTerm, searchTerm, onSearchChange])

  /** Whether the suggested-phrases dropdown is open. */
  const [phrasesOpen, setPhrasesOpen] = useState(false)

  // Narrow the category's phrases to what has been typed so far.
  const typed = localSearchTerm.trim().toLowerCase()
  const visiblePhrases = typed
    ? suggestedPhrases.filter((p) => p.toLowerCase().includes(typed) && p.toLowerCase() !== typed)
    : suggestedPhrases

  /** Runs a suggested phrase as the search immediately, skipping the debounce. */
  const handlePickPhrase = (phrase: string) => {
    setLocalSearchTerm(phrase)
    onSearchChange(phrase)
    setPhrasesOpen(false)
  }

  const handleClearSearch = () => {
    setLocalSearchTerm("")
    onClearSearch()
  }

  const { years, yearCounts, styleCounts } = useVideoSearchCounts({ facets })

  const seasonAndIconButtons = (
    <>
      {onYearChange && (
        <SeasonDropdown
          selectedYear={selectedYear}
          onYearChange={onYearChange}
          years={years}
          yearCounts={yearCounts}
        />
      )}

      {afterSeasonElement}

      <SearchBarIconButtons
        sortOrder={sortOrder}
        onSortChange={onSortChange}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        showFavoritesOnly={showFavoritesOnly}
        onToggleFavoritesOnly={onToggleFavoritesOnly}
        stackedPlaylists={stackedPlaylists}
        onToggleStackedPlaylists={onToggleStackedPlaylists}
        showTopPicksActive={showTopPicksActive}
        onToggleTopPicks={onToggleTopPicks}
        showRankingsActive={showRankingsActive}
        onToggleRankings={onToggleRankings}
        extraButtons={extraButtons}
      />
    </>
  )

  return (
    <TooltipProvider>
      <div className={cn("flex gap-2 flex-1 min-w-0", stacked ? "flex-col" : "flex-col sm:flex-row sm:flex-wrap")}>
        {/* Row 1 (mobile/stacked) / inline (desktop): search input + season dropdown */}
        <div className={cn("flex gap-2 flex-1 min-w-0", stacked ? "flex-col" : "items-center")}>
          <div className="relative min-w-0 flex-1">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <Input
                type="text"
                placeholder="Search..."
                value={localSearchTerm}
                onChange={(e) => setLocalSearchTerm(e.target.value)}
                onFocus={() => {
                  setPhrasesOpen(true)
                  onSearchFocus()
                }}
                onClick={() => setPhrasesOpen(true)}
                onBlur={() => {
                  setPhrasesOpen(false)
                  onSearchBlur()
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setPhrasesOpen(false)
                }}
                aria-expanded={phrasesOpen && visiblePhrases.length > 0}
                aria-controls="video-search-phrases"
                className="pl-9 pr-8 h-9"
              />
              {localSearchTerm && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={handleClearSearch}
                      className="absolute right-3 top-1/2 transform -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Clear search</TooltipContent>
                </Tooltip>
              )}
              {isSearchFocused && <GlowingEffect />}
            </div>
              {phrasesOpen && visiblePhrases.length > 0 && (
                <ul
                  id="video-search-phrases"
                  role="listbox"
                  aria-label="Suggested searches"
                  className="absolute left-0 top-full z-50 mt-1 w-64 max-h-15 rounded-md border border-border bg-popover p-1 text-sm text-popover-foreground shadow-md overflow-x-auto overflow-y-hidden flex flex-row gap-1.5"
                >
                  {visiblePhrases.map((phrase) => (
                    <li key={phrase} role="option" aria-selected={false}>
                      <button
                        type="button"
                        // mousedown keeps focus in the input, so blur does not
                        // close the list before the click lands.
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handlePickPhrase(phrase)}
                        className="shrink-0 flex items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-accent hover:text-accent-foreground whitespace-nowrap"
                      >
                        <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span>{phrase}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          </div>

          {afterSearchElement}

          {stacked ? (
            <div className="flex items-center gap-2 flex-wrap">{seasonAndIconButtons}</div>
          ) : (
            seasonAndIconButtons
          )}
        </div>

        {/* Row 2 (mobile/stacked) / inline (desktop): style dropdown + count badge */}
        <div className={cn("flex items-center gap-2 flex-wrap", !stacked && "sm:contents")}>
          {onStyleChange && (
            <StyleDropdown
              selectedStyle={selectedStyle}
              onStyleChange={onStyleChange}
              styleCounts={styleCounts}
            />
          )}

          {totalVideos !== undefined && (
            <div className="flex items-center gap-1 shrink-0 ml-auto">
              <Badge
                variant="secondary"
                className="hidden sm:inline-flex text-[10px] sm:text-xs tabular-nums whitespace-nowrap px-1.5 py-0 h-5"
              >
                {totalVideos}
              </Badge>
            </div>
          )}
        </div>
      </div>
    </TooltipProvider>
  )
}
