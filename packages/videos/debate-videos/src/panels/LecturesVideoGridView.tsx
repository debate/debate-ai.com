/**
 * @fileoverview Main video grid view for the lectures page.
 * Renders the floating search/filter control, quick-link navigation cards,
 * the lecture-category gallery, and the paginated video grid with
 * infinite-scroll trigger.
 * @module components/debate/DebateVideos/panels/LecturesVideoGridView
 */

"use client"

import React, { useMemo, useRef, useState } from "react"
import { ChevronsLeft } from "lucide-react"
import { useParams, usePathname } from "next/navigation"
import { isRoundCollection, isRoundsListing, librarySlug } from "./lectureRouteConfig"
import type { CategoryType, TopicType, VideoFacets, VideoSuggestions } from "../types/videos"
import type { LectureCategoryFacet, VideoType } from "../types/videos"
import { Footer } from "../ui/layout/footer"
import { ResizableSidebarLayout } from "../ui/layout/ResizableSidebarLayout"
import {
  setSidebarRailExpanded,
  useSidebarRailExpanded,
} from "../ui/layout/sidebar-rail"
import { SidebarIconRail } from "../components/navigation/sidebar-nav/SidebarIconRail"
import { VideoSearchBar } from "../components/videos/search/VideoSearchBar"
import { LibraryToolbarControls } from "../components/videos/search/LibraryToolbarControls"
import { LibraryResultsControls } from "../components/videos/search/LibraryResultsControls"
import { isResultsLabelHidden } from "../lib/hidden-style-labels"
import { useVideoResultsPreferences } from "../hooks/useVideoResultsPreferences"
import type { YouTubeStats } from "../components/videos/youtube-stats/YouTubeStatsCharts"
import { isRecentlyPublished, publishedMsForDate } from "../data/video-rows"
import { useClearedNewVideoIds } from "../hooks/useVideoNewBadge"
import { useWatchHistory } from "../hooks/useWatchHistory"
import { watchStatus } from "../state/videoWatchHistory"
import { buildAutocompletePhrases } from "../components/videos/search/searchPhrases"
import { VideoGrid } from "../components/videos/grid/VideoGrid"
import { VideoListRows } from "../components/videos/grid/VideoListRows"
import { CollapseLevelControl } from "../components/videos/grid/CollapseLevelControl"
import {
  LectureCategoryGridGallery,
  GridItem,
  type LectureGalleryExtraLink,
} from "../components/navigation/category-gallery/LectureCategoryGridGallery"
import { isFormatsSectionLabel, type GalleryScope } from "../components/navigation/category-gallery/LectureCategoryGridGallery"
import { formatBadgeIdForStyle } from "../components/navigation/category-gallery/FormatBadgeCards"
import { QuickLinksGrid } from "../components/navigation/category-gallery/QuickLinksGrid"
import { VideoSidebarTree } from "../components/navigation/sidebar-nav/VideoSidebarTree"
import { DocsNavTree } from "../components/navigation/sidebar-nav/DocsNavTree"
import { ToolNavTree } from "../components/navigation/sidebar-nav/ToolNavTree"
import { cn } from "../ui/lib/utils";
import {
  VIDEO_ALL_VIDEOS_FILTER_LINKS,
  VIDEO_COLLEGE_FILTER_LINKS,
} from "../components/navigation/sidebar-nav/sidebar-video-links";
import type { DebateStyle } from "../types/videos"
import type { VideoViewMode } from "../hooks/useVideoState"
import { useVideoStacks } from "../hooks/useVideoStacks"
import { useScrolledPast } from "../hooks/useScrolledPast"
import { LiveRoundsStrip } from "../components/videos/live/LiveRoundsStrip"

/** Props for the {@link LecturesVideoGridView} component. */
interface LecturesVideoGridViewProps {
  // ---- Search / filter state ----
  /** Current search query string. */
  searchTerm: string
  /** Active sort order key. */
  sortOrder: string
  /** Active year filter string (e.g. `"2026"`), or empty string for all years. */
  selectedYear: string
  /** Whether the search input is focused. */
  isSearchFocused: boolean
  /** Whether video thumbnails are shown. */
  showThumbnails: boolean
  /** Current results layout: card grid or dense row list. */
  viewMode: VideoViewMode
  /** Whether only favorited videos are shown. */
  showFavoritesOnly: boolean
  /** Whether related videos share one card/row with `<` / `>` arrows. */
  stackedPlaylists: boolean
  /** Active category (`"lectures"`, `"topPicks"` or `"history"`). */
  currentCategory: CategoryType
  /** Total number of videos matching the current filters, across every page. */
  totalVideos: number
  /** Season/style counts for the filter dropdowns, or `null` before they load. */
  facets: VideoFacets | null
  /** Popular keyword and tournament searches offered in the search autocomplete. */
  searchSuggestions: VideoSuggestions

  // ---- Load state ----
  /** `true` while the initial video data is loading. */
  isLoading: boolean
  /** Error message from a failed fetch, or empty string. */
  errorMessage: string
  /** `true` while additional pages are loading (infinite scroll). */
  isLoadingMore: boolean

  // ---- Video data ----
  /** Videos loaded so far for the active filters. */
  currentVideos: VideoType[]
  /** Set of video IDs marked as favorites. */
  favorites: Set<string>
  /** Set of video IDs marked as hidden. */
  hiddenVideos: Set<string>
  /** Set of top-pick video IDs. */
  topPicks: Set<string>
  /** Topic metadata for badge rendering. */
  topics: TopicType[] | undefined
  /** Lecture category cards (label, slug, size) from `/api/videos/meta`. */
  lectureCategories: LectureCategoryFacet[]

  // ---- Refs ----
  /** Sentinel element that triggers the next page load. */
  loadMoreTriggerRef: React.RefObject<HTMLDivElement | null>
  /** Grid container ref used for scroll positioning. */
  videoContainerRef: React.RefObject<HTMLDivElement | null>
  /** Ref for the scroll-to-videos anchor. */
  videosSectionRef: React.RefObject<HTMLDivElement | null>

  // ---- Lecture-specific state ----
  /** Per-category video counts shown on the quick-link cards. */
  quickLinkCounts: Record<string, number>
  /**
   * Unwatched videos published in the last two weeks, keyed like {@link quickLinkCounts}.
   * Drawn as yellow number badges beside category totals.
   */
  quickLinkNewCounts?: Record<string, number>
  /** The active lecture category filter key, or `"all"`. */
  selectedCategory: string

  // ---- Stats modal ----
  /** YouTube channel stats object, or `null` before data loads. */
  youtubeStats: YouTubeStats | null

  // ---- Handlers ----
  /** Called when the search input value changes. */
  onSearchChange: (value: string) => void
  /** Called when the search input receives focus. */
  onSearchFocus: () => void
  /** Called when the search input loses focus. */
  onSearchBlur: () => void
  /** Clears the active search term. */
  onClearSearch: () => void
  /** Called when the user changes the sort order. */
  onSortChange: (value: string) => void
  /** Called when the user changes the year filter. */
  onYearChange: (year: string) => void
  /** Toggles thumbnail visibility. */
  onToggleThumbnails: () => void
  /** Called when the user switches between grid and row layout. */
  onViewModeChange: (mode: VideoViewMode) => void
  /** Toggles the favorites-only filter. */
  onToggleFavoritesOnly: () => void
  /** Toggles whether related videos are stacked onto one card/row. */
  onToggleStackedPlaylists: () => void
  /** The playlist manager, drawn at the top of My Playlists. */
  playlistManagerSlot?: React.ReactNode
  /** What My Playlists says when the selected playlist is empty (default: the Favorites hint). */
  playlistEmptyState?: { title: string; hint: string }
  /** Hides a video from the grid. */
  onHideVideo: (id: string) => void
  /** Restores a previously hidden video. */
  onUnhideVideo: (id: string) => void
  /** Currently selected debate-style filter. */
  selectedStyle?: DebateStyle | ""
  /** Called when the style filter changes. */
  onStyleChange: (style: DebateStyle | "") => void
  /**
   * App-owned navigation dock, rendered at the top of the persistent left
   * sidebar (md+ only). The page supplies this rather than the package
   * rendering it directly, since the dock depends on app-level concerns
   * (auth session, routing, settings menu).
   */
  dockSlot?: React.ReactNode
  /**
   * App-owned account menu, pinned at the sidebar's foot. It carries the site
   * links, so the column drops its own footer row when this is given.
   */
  accountSlot?: React.ReactNode
  /**
   * Compact account menu for the icon rail's foot: avatar only, no name.
   * Falls back to `accountSlot` when the host does not pass one.
   */
  railAccountSlot?: React.ReactNode
  /** Host-owned controls rendered beside the search bar. */
  headerActionsSlot?: React.ReactNode
}

/**
 * Renders the full lectures video-grid layout:
 * - Sticky search/filter bar
 * - Quick-link navigation cards
 * - Lecture category gallery (collapsible)
 * - Video grid with infinite-scroll
 *
 * @param props - See {@link LecturesVideoGridViewProps}.
 */
export function LecturesVideoGridView({
  searchTerm,
  sortOrder,
  selectedYear,
  isSearchFocused,
  showThumbnails,
  viewMode,
  showFavoritesOnly,
  stackedPlaylists,
  currentCategory,
  totalVideos,
  facets,
  searchSuggestions,
  isLoading,
  errorMessage,
  isLoadingMore,
  currentVideos,
  favorites,
  hiddenVideos,
  topPicks,
  topics,
  lectureCategories,
  loadMoreTriggerRef,
  videoContainerRef,
  videosSectionRef,
  quickLinkCounts,
  quickLinkNewCounts = {},
  selectedCategory,
  youtubeStats,
  onSearchChange,
  onSearchFocus,
  onSearchBlur,
  onClearSearch,
  onSortChange,
  onYearChange,
  onToggleThumbnails,
  onViewModeChange,
  onToggleFavoritesOnly,
  onHideVideo,
  onUnhideVideo,
  selectedStyle,
  onStyleChange,
  dockSlot,
  accountSlot,
  railAccountSlot,
  headerActionsSlot,
  playlistManagerSlot,
  playlistEmptyState,
}: LecturesVideoGridViewProps) {
  const params = useParams()
  const pathname = usePathname()
  const { hiddenStyles, preferences: resultsPreferences } = useVideoResultsPreferences()
  const slug = useMemo(
    () => librarySlug(params?.category, pathname),
    [params, pathname],
  )

  // Members of every stacked playlist the loaded page touches. The feed marks
  // each row with its stack key but cannot carry the companion video — a
  // round and the analysis of it are pages apart in any ordering — so they are
  // resolved here and handed to whichever layout is rendering.
  const stacks = useVideoStacks(currentVideos, stackedPlaylists)
  const clearedNew = useClearedNewVideoIds()
  const watchHistory = useWatchHistory()
  const visibleNewVideoIds = useMemo(() => {
    const ids: string[] = []
    const seenThroughMs = resultsPreferences.newBadgesSeenThroughMs
    for (const video of currentVideos) {
      const videoId = video[0]
      const date = video[2]
      if (!videoId || typeof date !== "string") continue
      const publishedMs = publishedMsForDate(date)
      if (!isRecentlyPublished(publishedMs)) continue
      if (seenThroughMs > 0 && publishedMs <= seenThroughMs) continue
      if (clearedNew.has(videoId)) continue
      if (watchStatus(watchHistory.get(videoId) ?? null) !== "unwatched") continue
      ids.push(videoId)
    }
    return ids
  }, [currentVideos, clearedNew, watchHistory, resultsPreferences.newBadgesSeenThroughMs])

  // Whether the page is browsing the lecture library at all. The tree's
  // lecture-category rows highlight only then: `selectedCategory` stays at
  // "all" while a round collection is open, which used to light up "All
  // Lectures" alongside College Policy.
  const browsingLibrary =
    currentCategory === "lectures" && !selectedStyle && !showFavoritesOnly
  // Bare `/videos` is "All Videos" — every round and lecture — not the
  // lecture library, which lives at `/lectures`.
  const browsingAllVideos = browsingLibrary && slug === undefined
  // A collection of debate rounds reached like a lecture category (ACC): it
  // lists with the round rows, and is not part of the lecture library.
  const browsingRoundCollection = browsingLibrary && isRoundCollection(selectedCategory)
  // Debate Rounds (`/videos/rounds`): every format's rounds in one listing.
  const browsingRounds = browsingLibrary && isRoundsListing(slug)
  // A lecture category from the gallery's Formats section (Worlds, NSDA
  // Speech, Demo Debates, Open Public …) is part of Debate Rounds, not
  // Lectures, though its videos list as lectures. Mock Trial practice
  // lectures stay on Lectures; only style-10 courtroom rounds are a Format.
  const browsingFormatsCategory = useMemo(() => {
    if (!browsingLibrary || selectedCategory === "all") return false
    const label = lectureCategories.find((category) => category.key === selectedCategory)?.label
    return label !== undefined && isFormatsSectionLabel(label)
  }, [browsingLibrary, selectedCategory, lectureCategories])
  // The listing shows lectures (lecture table rows), whichever sidebar row it
  // belongs to.
  const listsLectures = browsingLibrary && !browsingAllVideos && !browsingRoundCollection && !browsingRounds
  // Lectures lights up on the lecture library outside Formats.
  const browsingLectures = listsLectures && !browsingFormatsCategory
  // Whether the page belongs to the Debate Rounds sidebar row: the all-format
  // rounds, the per-format pages, the round collections and Formats categories.
  const inRoundsArea =
    browsingAllVideos ||
    browsingRounds ||
    browsingRoundCollection ||
    browsingFormatsCategory ||
    (!!selectedStyle && !showFavoritesOnly && currentCategory === "lectures")

  /** The sidebar row to light up, from the filter state and active slug. */
  const activeQuickLinkId = useMemo(() => {
    if (showFavoritesOnly) return "favorites"
    if (currentCategory === "history") return "history"
    if (currentCategory === "topPicks") return "topPicks"
    if (inRoundsArea) return "rounds"
    if (slug === "lectures") return "lectures"
    return undefined
  }, [showFavoritesOnly, currentCategory, inRoundsArea, slug])

  // The lecture categories are not in the sidebar: on the lecture library
  // they are a bar of cards at the top of the page, the one place to switch
  // between categories.
  // Round collections (ACC) are not lecture categories, so they get no card.
  const galleryCategories = useMemo(
    () => lectureCategories.filter((category) => !isRoundCollection(category.key)),
    [lectureCategories],
  )
  const showLectureGallery =
    browsingLibrary && !browsingRoundCollection && galleryCategories.length > 0

  // The division pages (College Policy, HS Policy, Forum, Individual), the
  // style-only format round pages (Mock Trial, Extemp rounds), and the round
  // collections (ACC, Parli, Congress) carry no category bar of their own, so
  // they get the format cards, with the open format selected.
  const activeFormatId = formatBadgeIdForStyle(selectedStyle)
  const browsingFormatStyle = selectedStyle === 10 || selectedStyle === 11
  const showFormatCards =
    !showLectureGallery &&
    !showFavoritesOnly &&
    currentCategory === "lectures" &&
    (activeFormatId !== undefined || isRoundCollection(selectedCategory) || browsingFormatStyle)
  // The division pages and style-only format round pages also list the other
  // formats (Worlds, Demo Debates, Parli, Atlantic, Congress, Mock Trial,
  // Extemp rounds …) under the cards: the same Formats section as Watch Debates.
  const showFormatsList =
    showFormatCards && (activeFormatId !== undefined || browsingFormatStyle) && galleryCategories.length > 0

  // The pages that list the round collections: All Videos, Debate Rounds and
  // the Formats categories of the lecture library.
  const showsCollections = browsingAllVideos || browsingRounds || browsingFormatsCategory
  const gallery: GalleryScope = browsingAllVideos
    ? "all"
    : browsingRounds || browsingFormatsCategory
      ? "rounds"
      : "lectures"

  // The collection cards above the search box: WSD, ACC, Parli, Congress and
  // Speech on All Videos, and ACC (the ACC Debate Tournament's rounds) and
  // Parli (parliamentary debate rounds) on College Team Debates.
  const browsingCollege = selectedStyle === 4 && !showFavoritesOnly && currentCategory !== "history"
  // A collection that already has a card in the lecture category bar above
  // (WSD on All Videos) is not repeated in this row, so it shows once.
  // A collection with no videos yet (Speech) is hidden until it has some.
  const collectionLinks = useMemo(() => {
    const links = showsCollections || showFormatsList
      ? VIDEO_ALL_VIDEOS_FILTER_LINKS
      : browsingCollege
        ? VIDEO_COLLEGE_FILTER_LINKS
        : null
    if (!links) return links
    // Congress always keeps its card: it is a format in its own right, so it
    // is offered even before any video is filed under it.
    const nonEmpty = links.filter((link) => {
      if (isResultsLabelHidden(link.id, hiddenStyles)) return false
      return link.id === "congress" || quickLinkCounts?.[link.id] !== 0
    })
    if (!showLectureGallery && !showFormatsList) return nonEmpty
    const inGallery = new Set(galleryCategories.map((category) => category.key.toLowerCase()))
    // Mock Trial, Parli and Extemp rounds are separate shelves from their
    // lecture categories, so the lecture cards must not hide
    // `/videos/mock_trial`, `/videos/parli` or `/videos/extemp`.
    inGallery.delete("mock_trial")
    inGallery.delete("parli")
    inGallery.delete("extemp")
    return nonEmpty.filter((link) => !inGallery.has(link.id))
  }, [
    showsCollections,
    showFormatsList,
    browsingCollege,
    showLectureGallery,
    galleryCategories,
    quickLinkCounts,
    hiddenStyles,
  ])

  // On All Videos the collections join the category bar's Formats section,
  // so the whole list reads as one set of labeled sections.
  const galleryExtraLinks = useMemo<LectureGalleryExtraLink[] | undefined>(() => {
    if (!(showFormatsList || (showsCollections && showLectureGallery)) || !collectionLinks) return undefined
    // The bar lists Parli in Formats itself, from the badge counts.
    return collectionLinks.filter((link) => link.id !== "parli").map((link) => ({
      id: link.id,
      title: link.title,
      href: link.href,
      count: quickLinkCounts?.[link.id] ?? 0,
      newCount: quickLinkNewCounts?.[link.id] ?? 0,
      icon: <link.glyph className="h-4 w-4" />,
      description:
        link.id === "extemp"
          ? "Competitive Extemporaneous Speaking rounds"
          : "Debate videos",
      selected:
        (link.id === "mock_trial" && selectedStyle === 10) ||
        (link.id === "extemp" && selectedStyle === 11),
    }))
  }, [
    showsCollections,
    showLectureGallery,
    showFormatsList,
    collectionLinks,
    quickLinkCounts,
    quickLinkNewCounts,
    selectedStyle,
  ])
  const collectionRowLinks = galleryExtraLinks ? null : collectionLinks

  /** The watch-history listing, which is neither a category nor a filter. */
  const isHistory = currentCategory === "history"

  // Autocomplete phrases: popular keyword/tournament searches from the library
  // first (formerly chips under the input), then category-specific curated
  // phrases that are not already in that list.
  const searchPhrases = useMemo(
    () =>
      buildAutocompletePhrases(searchSuggestions, {
        currentCategory,
        selectedStyle,
        selectedCategory,
      }),
    [searchSuggestions, currentCategory, selectedStyle, selectedCategory],
  )

  /** Favorite round videos, for the separate tables on the favorites page. */
  const favoriteRounds = useMemo(
    () => currentVideos.filter((v) => typeof v[6] === "number"),
    [currentVideos],
  );
  /** Favorite lectures, for the separate tables on the favorites page. */
  const favoriteLectures = useMemo(
    () => currentVideos.filter((v) => typeof v[6] !== "number"),
    [currentVideos],
  );

  const isFavoritesPage = showFavoritesOnly;

  // Once the search controls reach the top of the window they pin there as a
  // compact bar (YouTube-style) and go back to sitting in the page when
  // scrolled back up.
  const controlsSentinelRef = useRef<HTMLDivElement>(null)
  const compactControls = useScrolledPast(controlsSentinelRef)

  // The round tree's `- Ln +` level stepper sits in the toolbar, after the
  // season dropdown, instead of in the table header: the toolbar is the one
  // piece of chrome that stays pinned while the grid scrolls. The tables
  // (there are two on the favorites page) report how deep their trees go and
  // follow the one level chosen here.
  const [collapseDepth, setCollapseDepth] = useState<number | null>(null)
  const [treeDepths, setTreeDepths] = useState<Record<string, number>>({})
  const reportTreeDepth = useMemo(() => {
    const make = (key: string) => (depth: number | null) =>
      setTreeDepths((current) => {
        if (depth === null) {
          if (!(key in current)) return current
          const { [key]: _removed, ...rest } = current
          return rest
        }
        return current[key] === depth ? current : { ...current, [key]: depth }
      })
    return { main: make("main"), lectures: make("lectures"), rounds: make("rounds") }
  }, [])
  const maxTreeDepth = Math.max(0, ...Object.values(treeDepths))
  const levelControl =
    maxTreeDepth > 1 ? (
      <CollapseLevelControl
        level={Math.min(collapseDepth ?? maxTreeDepth, maxTreeDepth)}
        maxLevel={maxTreeDepth}
        onChange={setCollapseDepth}
      />
    ) : undefined

  const toolbarRef = useRef<HTMLDivElement>(null)
  const listPinning = {
    collapseDepth,
  }

  // One row: the season dropdown and remaining icon buttons sit to the right
  // of the search input. Sort and the grid/row switch live in
  // LibraryResultsControls.
  const searchBarNode = (
    <VideoSearchBar
      searchTerm={searchTerm}
      isSearchFocused={isSearchFocused}
      showThumbnails={showThumbnails}
      showFavoritesOnly={showFavoritesOnly}
      stackedPlaylists={stackedPlaylists}
      selectedYear={selectedYear}
      onYearChange={onYearChange}
      facets={facets}
      onSearchChange={onSearchChange}
      onSearchFocus={onSearchFocus}
      onSearchBlur={onSearchBlur}
      onClearSearch={onClearSearch}
      onToggleThumbnails={onToggleThumbnails}
      onToggleFavoritesOnly={onToggleFavoritesOnly}
      totalVideos={totalVideos}
      suggestedPhrases={searchPhrases}
      afterSeasonElement={levelControl}
    />
  )


  const railExpanded = useSidebarRailExpanded()
  const showRail = !railExpanded

  return (
    // Persistent left sidebar (md+): half-collapsed labelled icon rail by
    // default; expanding it reveals the app dock, video categories, lecture
    // categories, footer — in the shared drag-resizable column
    // (`ResizableSidebarLayout`), so its width matches the rest of the app's.
    // The search and filter controls are deliberately not here — they sit at
    // the top of the results panel instead, which is what
    // lets this column be the same column on the glossary and rankings pages,
    // where there is nothing to search. The dock arrives in `dockSlot` already
    // sized to the column rather than to its own contents, so it can't reach
    // across the border onto the grid.
    <ResizableSidebarLayout
      className="bg-background"
      contentClassName="p-3 sm:p-6"
      autoCollapse={showRail}
      rail={showRail ? <SidebarIconRail footer={railAccountSlot ?? accountSlot} /> : null}
      footer={accountSlot}
      sidebar={
        <>
          {dockSlot}
          {railExpanded ? (
            <button
              type="button"
              onClick={() => setSidebarRailExpanded(false)}
              className="flex shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <ChevronsLeft className="size-4 shrink-0" aria-hidden="true" />
              Collapse to icons
            </button>
          ) : null}

          {/* Videos only: the app's REASON document panels used to mount here
              (`docsSlot`), above the tree. They belong on the routes the
              documents are the subject of — the sidebar of the video library is
              the video library. */}
          <VideoSidebarTree
            counts={quickLinkCounts}
            browsingLectures={browsingLectures}
            activeId={activeQuickLinkId}
          />

          {accountSlot ? null : <Footer />}
        </>
      }
    >

        {/* Mobile-only nav (sidebar above is md+ only) */}
        <div className="md:hidden">
          <QuickLinksGrid
            counts={quickLinkCounts}
            activeId={activeQuickLinkId}
          />

          {/* The rest of the sidebar tree — Research, then Learning. The
              tiles above cover the Videos library rows; former Debates tools
              live under Videos on desktop and in the dock Settings menu on a
              phone. Sections start collapsed here: expanded, forty rows would
              push the video grid off the screen. */}
          <nav className="mb-6 flex flex-col gap-3 text-sm" aria-label="Tools">
            <ToolNavTree defaultExpanded={false} />
            <DocsNavTree
              defaultExpanded={false}
              strategyLecturesActive={browsingLectures || activeQuickLinkId === "lectures"}
              lectureCount={quickLinkCounts.lectures}
            />
          </nav>

          <Footer />
        </div>

        <div ref={videosSectionRef} className="scroll-mt-20" />

        {playlistManagerSlot}

          {showLectureGallery && (
          <nav className="mb-6" aria-label="Lecture categories">
            <LectureCategoryGridGallery
              categories={galleryCategories}
              selectedCategory={selectedCategory}
              extraLinks={galleryExtraLinks}
              formatCounts={quickLinkCounts}
              formatNewCounts={quickLinkNewCounts}
              scope={gallery}
            />
          </nav>
        )}
        {showFormatCards && (
          <nav className="mb-6" aria-label="Debate formats">
            <LectureCategoryGridGallery
              scope={showFormatsList ? "rounds" : "formats"}
              categories={showFormatsList ? galleryCategories : undefined}
              extraLinks={showFormatsList ? galleryExtraLinks : undefined}
              formatCounts={quickLinkCounts}
              formatNewCounts={quickLinkNewCounts}
              activeFormatId={activeFormatId}
            />
          </nav>
        )}
        {/* The WSD, ACC, Parli, Congress and Speech collections, directly above
            the search box on the All Videos page (ACC and Parli on College Team
            Debate). They
            are not sidebar links, so neither the sidebar nor the mobile tiles
            carry them. */}
        {collectionRowLinks && collectionRowLinks.length > 0 && (
          <div className="mb-6">
            <ul
              className={cn(
                "grid gap-2",
                "grid-cols-[repeat(auto-fill,minmax(9.5rem,12rem))]",
              )}
            >
              {collectionRowLinks.map((link) => {
                return (
                  <GridItem
                    key={link.id}
                    icon={
                      <div className="rounded-md border-[0.75px] border-border bg-muted p-1">
                        {link.glyph ? (
                          <link.glyph className="h-4 w-4" />
                        ) : null}
                      </div>
                    }
                    title={link.title}
                    description={
                      showsCollections
                        ? "Debate lecture videos"
                        : link.id === "parli"
                          ? "Parliamentary debate rounds"
                          : "ACC Debate Tournament rounds"
                    }
                    videoCount={quickLinkCounts?.[link.id] ?? 0}
                    newCount={quickLinkNewCounts?.[link.id] ?? 0}
                    isSelected={activeQuickLinkId === link.id}
                    href={link.href}
                  />
                )
              })}
            </ul>
          </div>
        )}
        {/* The search and filter controls, always visible on every
            breakpoint. Suggested keyword and tournament searches open in the
            search input's autocomplete dropdown. Scrolled down, the search
            row pins to the top of the window as a compact, blurred bar. */}
        <div ref={controlsSentinelRef} aria-hidden="true" />
        {/* The toolbar sticks (search, season, level stepper, count). Scrolled
            down it only changes its look (blur, border, shadow) and keeps its
            height, so the grid header pinned right under it never has to move
            when the bar turns compact, and a page barely taller than the
            window can't flip it open and shut in a loop. */}
        <div
          ref={toolbarRef}
          data-compact={compactControls || undefined}
          className={cn(
            "sticky top-0 z-30 -mx-3 sm:-mx-6 px-3 sm:px-6 mb-6",
            "flex w-full flex-wrap items-center gap-2 border-b",
            "transition-[background-color,border-color,box-shadow] duration-300 ease-out motion-reduce:transition-none",
            "py-2",
            compactControls
              ? "border-border/60 bg-background/85 shadow-sm backdrop-blur-lg supports-[backdrop-filter]:bg-background/70"
              : "border-transparent bg-transparent",
          )}
        >
          {/* flex-1 (not w-full) so history / playlists / results controls stay
              on this row with the search bar instead of wrapping under it. */}
          <div className="min-w-0 flex-1 max-w-2xl">{searchBarNode}</div>
          {/* Watch history + playlist picker — moved here from the Videos sidebar. */}
          <LibraryToolbarControls />
          <LibraryResultsControls
            visibleNewVideoIds={visibleNewVideoIds}
            youtubeStats={youtubeStats}
            sortOrder={sortOrder}
            onSortChange={onSortChange}
            viewMode={viewMode}
            onViewModeChange={onViewModeChange}
          />
          {headerActionsSlot}
        </div>

        {/* Rounds on air now (Round Editor → Live stream) and their replays;
            renders nothing when there are none. Hidden while searching and on
            the personal listings. */}
        {!searchTerm && !isHistory && !isFavoritesPage && <LiveRoundsStrip className="mb-6" />}

        {isLoading ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">Loading videos...</p>
          </div>
        ) : errorMessage ? (
          <div className="text-center py-12">
            <p className="text-destructive">{errorMessage}</p>
          </div>
        ) : currentVideos.length === 0 ? (
          <div className="text-center py-12">
            {isHistory ? (
              <>
                <p className="text-muted-foreground">
                  Nothing watched yet.
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Play any video and it will show up here, with how far through
                  it you got.
                </p>
              </>
            ) : showFavoritesOnly && playlistEmptyState ? (
              <>
                <p className="text-muted-foreground">{playlistEmptyState.title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{playlistEmptyState.hint}</p>
              </>
            ) : showFavoritesOnly && favorites.size === 0 ? (
              <>
                <p className="text-muted-foreground">
                  Add videos to Favorites.
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Use the add to playlist button on any video and tick Favorites, and it will show up here.
                </p>
              </>
            ) : showFavoritesOnly ? (
              <p className="text-muted-foreground">
                None of your favorite videos are in the library right now.
              </p>
            ) : (
              <p className="text-muted-foreground">
                No videos found matching your filters — try a different search.
              </p>
            )}
          </div>
        ) : (
          <>
            {isFavoritesPage ? (
              <>
                {favoriteLectures.length > 0 && (
                  <>
                    <h2 className="text-xl font-semibold px-5 pt-6 pb-2">
                      Lectures
                    </h2>
                    {viewMode === "list" ? (
                      <VideoListRows
                        videos={favoriteLectures}
                {...listPinning}
                onMaxCollapseDepthChange={reportTreeDepth.lectures}
                        layout="lecture"
                        videoContainerRef={videoContainerRef}
                        onHideVideo={onHideVideo}
                        onUnhideVideo={onUnhideVideo}
                        hiddenVideos={hiddenVideos}
                        topPicks={topPicks}
                        stacks={stacks}
                        stacksEnabled={stackedPlaylists}
                        showThumbnails={showThumbnails}
                        onSearch={onSearchChange}
                      />
                    ) : (
                      <VideoGrid
                        videos={favoriteLectures}
                        showThumbnails={showThumbnails}
                        topics={topics}
                        videoContainerRef={videoContainerRef}
                        onBadgeClick={onSearchChange}
                        onHideVideo={onHideVideo}
                        onUnhideVideo={onUnhideVideo}
                        hiddenVideos={hiddenVideos}
                        topPicks={topPicks}
                        stacks={stacks}
                        stacksEnabled={stackedPlaylists}
                        showFullDate={true}
                      />
                    )}
                  </>
                )}
                {favoriteRounds.length > 0 && (
                  <>
                    <h2 className="text-xl font-semibold px-5 pt-6 pb-2">
                      Rounds
                    </h2>
                    {viewMode === "list" ? (
                      <VideoListRows
                        videos={favoriteRounds}
                {...listPinning}
                onMaxCollapseDepthChange={reportTreeDepth.rounds}
                        layout="round"
                        topics={topics}
                        videoContainerRef={videoContainerRef}
                        onHideVideo={onHideVideo}
                        onUnhideVideo={onUnhideVideo}
                        hiddenVideos={hiddenVideos}
                        topPicks={topPicks}
                        stacks={stacks}
                        stacksEnabled={stackedPlaylists}
                        showThumbnails={showThumbnails}
                        onSearch={onSearchChange}
                      />
                    ) : (
                      <VideoGrid
                        videos={favoriteRounds}
                        showThumbnails={showThumbnails}
                        topics={topics}
                        videoContainerRef={videoContainerRef}
                        onBadgeClick={onSearchChange}
                        onHideVideo={onHideVideo}
                        onUnhideVideo={onUnhideVideo}
                        hiddenVideos={hiddenVideos}
                        topPicks={topPicks}
                        stacks={stacks}
                        stacksEnabled={stackedPlaylists}
                        showFullDate={true}
                      />
                    )}
                  </>
                )}
              </>
            ) : viewMode === "list" ? (
              <VideoListRows
                videos={currentVideos}
                {...listPinning}
                onMaxCollapseDepthChange={reportTreeDepth.main}
                layout={
                  listsLectures
                    ? "lecture"
                    : selectedStyle || browsingRoundCollection || browsingRounds
                      ? "round"
                      : undefined
                }
                // History reads most recently watched first, with a column to
                // say how long ago and to re-sort by; the round tree would
                // scatter that order across seasons and tournaments.
                grouped={isHistory ? false : undefined}
                showWatched={isHistory}
                // Top Picks mixes every format, so each tournament says which.
                showFormat={currentCategory === "topPicks" || browsingRounds}
                topics={topics}
                defaultSort={isHistory ? { column: "watched", direction: "desc" } : undefined}
                videoContainerRef={videoContainerRef}
                onHideVideo={onHideVideo}
                onUnhideVideo={onUnhideVideo}
                hiddenVideos={hiddenVideos}
                topPicks={topPicks}
                stacks={stacks}
                stacksEnabled={stackedPlaylists}
                showThumbnails={showThumbnails}
                onSearch={onSearchChange}
              />
            ) : (
              <VideoGrid
                videos={currentVideos}
                showThumbnails={showThumbnails}
                topics={topics}
                videoContainerRef={videoContainerRef}
                onBadgeClick={onSearchChange}
                onHideVideo={onHideVideo}
                onUnhideVideo={onUnhideVideo}
                hiddenVideos={hiddenVideos}
                topPicks={topPicks}
                stacks={stacks}
                stacksEnabled={stackedPlaylists}
                showFullDate={true}
              />
            )}

            <div ref={loadMoreTriggerRef} className="h-10" />

            {isLoadingMore && (
              <div className="text-center py-4">
                <p className="text-sm text-muted-foreground">Loading more...</p>
              </div>
            )}
          </>
        )}
    </ResizableSidebarLayout>
  )
}
