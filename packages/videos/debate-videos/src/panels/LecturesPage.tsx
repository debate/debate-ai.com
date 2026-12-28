/**
 * @fileoverview Lectures page coordinator.
 *
 * Manages filter state, URL sync, and slug-based routing for the /videos and
 * /videos/[category] routes, pages videos in from `/api/videos` through
 * {@link useVideoFeed}, then delegates rendering to one of four branch views:
 *
 * - {@link LeaderboardPanel} — when the active category is `"leaderboard"`
 * - {@link LecturesDictionaryView} — when the active category is `"dictionary"`
 * - {@link StatisticsPage} — when the active category is `"statistics"`
 * - {@link LecturesVideoGridView} — for all lecture/video categories, the
 *   watch history (`"history"`) included: it is the same listing over an
 *   explicit id allow-list, the way My Favorites is.
 * @module components/debate/DebateVideos/panels/LecturesPage
 */

"use client"

import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useSearchParams, useParams, usePathname, useRouter } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { normalizeCategoryKey } from "../data/video-rows"
import { MAX_VIDEO_PAGE_SIZE } from "../data/video-query"
import type { CategoryType, DebateStyle } from "../types/videos"
import { LeaderboardPanel } from "@debate-ai/rankings/src/leaderboard/RankingsLeaderboardPanel"
import { HeadToHeadVideos } from "./HeadToHeadVideos"
import { HeadToHeadVideosProvider } from "@debate-ai/rankings/src/leaderboard/network/HeadToHeadVideosSlot"
import { LeaderboardFilterBar } from "@debate-ai/rankings/src/leaderboard/LeaderboardFilterBar"
import type { Division, LeaderboardView } from "@debate-ai/rankings/src/leaderboard/leaderboardUtils"
import { VALID_DIVISIONS, VALID_LEADERBOARD_VIEWS, currentSeasonYear, seasonYears } from "@debate-ai/rankings/src/leaderboard/leaderboardUtils"
import { setStateInURL } from "../ui/lib/utils"
import { StickyHeader } from "../components/layout/StickyHeader"
import {
  SLUG_MAP,
  isExtempRoundsPath,
  isLecturesOnlyListing,
  isMockTrialRoundsPath,
  isParliRoundsPath,
  isRoundsListing,
  librarySlug,
} from "./lectureRouteConfig"
import { LecturesDictionaryView } from "./dictionary/LecturesDictionaryView"
import { LecturesSidebarShell } from "./LecturesSidebarShell"
import { LecturesVideoGridView } from "./LecturesVideoGridView"

// Hooks
import { useVideoState } from "../hooks/useVideoState"
import { favoritesFeedFilters, useVideoFeed, useVideoMeta, type VideoFeedFilters } from "../hooks/useVideoFeed"
import { useInfiniteScroll } from "../hooks/useInfiniteScroll"
import { useYouTubeStats } from "../hooks/useYouTubeStats"
import { useVideoPlayerStore } from "../state/videoPlayerStore"
import { useWatchHistory } from "../hooks/useWatchHistory"
import { useVideoResultsPreferences } from "../hooks/useVideoResultsPreferences"
import { useVideoPlaylists } from "../hooks/useVideoPlaylists"
import { usePlaylistFromQuery } from "../hooks/usePlaylistFromQuery"
import { useToolRecordPullStatus } from "../hooks/useToolRecordPullStatus"
import { PLAYLIST_QUERY_PARAM, VIDEO_PLAYLISTS_KEY, resolvePlaylistFeed } from "../state/videoPlaylists"
import { PlaylistManager } from "../components/videos/playlists/PlaylistManager"
import { PlaylistLinkNote } from "../components/videos/playlists/PlaylistLinkNote"
import { VIDEO_FOLLOWED_CHANNELS_KEY } from "../state/videoFollowedChannels"

// The statistics view's charts (recharts, ~270 kB) load only when it opens.
const StatisticsPage = lazy(() =>
  import("./statistics/StatisticsPage").then((m) => ({ default: m.StatisticsPage })),
)

/** Number of entries in the debate dictionary, shown on its quick-link card. */
const DICTIONARY_ENTRY_COUNT = 203

/** Props for the {@link LecturesPage} component. */
interface LecturesPageProps {
  /**
   * App-owned navigation dock, rendered at the top of the persistent left
   * sidebar (md+ only) — by {@link LecturesVideoGridView} on the grid, and by
   * {@link LecturesSidebarShell} on the rankings and glossary branches, which
   * keep their own *content* layout but share that column. They used to drop
   * it, which left both with no dock and no nav tree at all.
   */
  dockSlot?: React.ReactNode
  /**
   * App-owned account menu for the sidebar's foot (see
   * {@link LecturesSidebarShellProps.accountSlot}); it carries the site links,
   * so the column drops its own footer row when this is given.
   */
  accountSlot?: React.ReactNode
  /**
   * Compact account menu for the icon rail's foot (avatar only). The expanded
   * column still uses `accountSlot`.
   */
  railAccountSlot?: React.ReactNode
  /**
   * Host-owned controls rendered beside the search bar on the video grid.
   */
  headerActionsSlot?: React.ReactNode
  /**
   * Research-area topic explorer, mounted by the host page and shown as the
   * first section of the statistics branch. It lives in `debate-webview`,
   * which this package must not import from, so it arrives as an element
   * rather than as a dependency. See {@link StatisticsPageProps.topicAreasSlot}.
   */
  topicAreasSlot?: React.ReactNode
}

/**
 * Lectures page — top-level coordinator for the /videos route family.
 *
 * All filter state lives here; the videos themselves are paged in from the
 * API, and rendering is delegated to the three branch view components
 * depending on `state.currentCategory`.
 */
export function LecturesPage({ dockSlot, accountSlot, railAccountSlot, headerActionsSlot, topicAreasSlot }: LecturesPageProps = {}) {
  const searchParams = useSearchParams()
  const routeParams = useParams()

  // ---------------------------------------------------------------------------
  // Slug / route state
  // ---------------------------------------------------------------------------

  const pathname = usePathname()
  const slug = useMemo(
    () => librarySlug(routeParams?.category, pathname),
    [routeParams, pathname],
  )

  const slugState = useMemo(() => (slug ? SLUG_MAP[slug] : undefined), [slug])

  const initialCategory = useMemo<CategoryType>(() => {
    if (slugState?.view) return slugState.view
    const view = searchParams.get("view")
    if (view === "dictionary") return "dictionary"
    if (view === "topPicks") return "topPicks"
    if (view === "leaderboard") return "leaderboard"
    if (view === "statistics") return "statistics"
    return "lectures"
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------------------------------------------------------------------------
  // Core video state and search handler
  // ---------------------------------------------------------------------------

  const { state, actions } = useVideoState(initialCategory)
  const setSearchHandler = useVideoPlayerStore((state) => state.setSearchHandler)

  // ---------------------------------------------------------------------------
  // UI state
  // ---------------------------------------------------------------------------

  const [dictSearchTerm, setDictSearchTerm] = useState("")
  const [selectedCategory, setSelectedCategory] = useState<string>("all")
  const youtubeStats = useYouTubeStats()

  // Leaderboard states managed at page level for top-bar sticky header integration
  const router = useRouter()
  const initialDivision = useMemo<Division>(() => {
    const f = searchParams.get("format")
    return f && VALID_DIVISIONS.has(f) ? (f as Division) : "VPF"
  }, [searchParams])
  const initialLeaderboardView = useMemo<LeaderboardView>(() => {
    const by = searchParams.get("by")
    if (by && VALID_LEADERBOARD_VIEWS.has(by)) return by as LeaderboardView
    return searchParams.get("format") === "SCHOOLS" ? "schools" : "teams"
  }, [searchParams])

  const [leaderboardDivision, setLeaderboardDivision] = useState<Division>(initialDivision)
  const [leaderboardView, setLeaderboardView] = useState<LeaderboardView>(initialLeaderboardView)
  const [leaderboardYear, setLeaderboardYear] = useState(() => String(currentSeasonYear()))

  const leaderboardYears = useMemo(() => seasonYears(), [])

  const handleDivisionChange = useCallback((val: Division) => {
    setLeaderboardDivision(val)
    const params = new URLSearchParams(searchParams.toString())
    params.set("format", val)
    if (leaderboardView === "schools") params.set("by", "schools")
    else params.delete("by")
    router.replace(`?${params.toString()}`, { scroll: false })
  }, [searchParams, router, leaderboardView])

  const handleLeaderboardViewChange = useCallback((val: LeaderboardView) => {
    setLeaderboardView(val)
    const params = new URLSearchParams(searchParams.toString())
    params.set("format", leaderboardDivision)
    if (val === "schools") params.set("by", "schools")
    else params.delete("by")
    router.replace(`?${params.toString()}`, { scroll: false })
  }, [searchParams, router, leaderboardDivision])

  // Initialize state from URL parameters on mount
  useEffect(() => {
    const urlState = setStateInURL<{
      q?: string; category?: string; favorites?: string
      style?: string; sort?: string; year?: string
    }>()
    if (urlState) {
      if (urlState.q) actions.setSearchTerm(urlState.q)
      if (urlState.category) setSelectedCategory(urlState.category)
      if (urlState.favorites === "1") actions.setShowFavoritesOnly(true)
      if (urlState.style) actions.setSelectedStyle(Number(urlState.style) as DebateStyle)
      if (urlState.sort) actions.setSortOrder(urlState.sort)
      if (urlState.year) actions.setSelectedYear(urlState.year)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------------------------------------------------------------------------
  // Category management
  // ---------------------------------------------------------------------------

  // React to slug changes: apply the slug's state overrides. The first run is
  // tracked so landing on `/videos?view=dictionary` (no slug) keeps the view
  // the URL asked for, while later navigation back to `/videos` resets it.
  const didMountRef = useRef(false)

  useEffect(() => {
    const isFirstRun = !didMountRef.current
    didMountRef.current = true

    if (slugState) {
      actions.setSelectedStyle(slugState.style ?? "")
      actions.setShowFavoritesOnly(!!slugState.favorites)
      const nextView: CategoryType = slugState.view ?? "lectures"
      actions.setCurrentCategory(nextView)
      setSelectedCategory("all")
      scrollToVideos()
    } else if (isMockTrialRoundsPath(slug, pathname)) {
      // `/videos/mock_trial` → style 10 rounds only. `/lectures/mock_trial` is
      // the lecture shelf of the same slug (handled as a category below).
      actions.setSelectedStyle(10)
      actions.setShowFavoritesOnly(false)
      actions.setCurrentCategory("lectures")
      setSelectedCategory("all")
      scrollToVideos()
    } else if (isParliRoundsPath(slug, pathname)) {
      // `/videos/parli` → style 8 rounds only. `/lectures/parli` is the
      // lecture shelf of the same slug (handled as a category below).
      actions.setSelectedStyle(8)
      actions.setShowFavoritesOnly(false)
      actions.setCurrentCategory("lectures")
      setSelectedCategory("all")
      scrollToVideos()
    } else if (isExtempRoundsPath(slug, pathname)) {
      // `/videos/extemp` → style 11 Extemp rounds only. Extemp lectures live on
      // `/lectures/extemporaneous` so rounds and lectures never mix.
      actions.setSelectedStyle(11)
      actions.setShowFavoritesOnly(false)
      actions.setCurrentCategory("lectures")
      setSelectedCategory("all")
      scrollToVideos()
    } else if (slug) {
      // Unknown slug → treat as lecture-category id
      actions.setSelectedStyle("")
      actions.setShowFavoritesOnly(false)
      actions.setCurrentCategory("lectures")
      setSelectedCategory(slug)
      scrollToVideos()
    } else {
      actions.setSelectedStyle("")
      actions.setShowFavoritesOnly(false)
      setSelectedCategory("all")
      if (!isFirstRun) actions.setCurrentCategory("lectures")
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, pathname])

  // Sync ?category= from URL (legacy query-string form)
  useEffect(() => {
    const urlCategory = searchParams.get("category")
    if (urlCategory) {
      setSelectedCategory(urlCategory)
      scrollToVideos()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  // ---------------------------------------------------------------------------
  // Feed
  // ---------------------------------------------------------------------------

  // My Playlists lists whichever playlist the manager has selected: Favorites,
  // one of the user's own (both an id allow-list) or a pre-made playlist (a
  // query over the library rather than a list, some capped to the top N).
  const playlists = useVideoPlaylists()
  const playlistFeed = useMemo(
    () => (state.showFavoritesOnly ? resolvePlaylistFeed(playlists.selected, playlists.favoriteIds) : null),
    [state.showFavoritesOnly, playlists.selected, playlists.favoriteIds],
  )
  const favoriteIds = playlistFeed?.ids ?? null

  // `/videos/favorites?playlist=<id>` opens that playlist (shared-playlist
  // owner links included). Selecting one from the dropdown writes the same
  // parameter so a reload restores it. An id still unknown once the account
  // pull of playlists and followed channels has finished gets a note instead.
  const playlistPull = useToolRecordPullStatus(VIDEO_PLAYLISTS_KEY, VIDEO_FOLLOWED_CHANNELS_KEY)
  const playlistLink = usePlaylistFromQuery({
    raw: searchParams.get(PLAYLIST_QUERY_PARAM),
    enabled: state.showFavoritesOnly,
    selectedId: playlists.selected.id,
    userPlaylists: playlists.userPlaylists,
    followedChannels: playlists.followedChannels,
    pullStatus: playlistPull,
    select: playlists.select,
    writeUrl: (id) => {
      const params = new URLSearchParams(searchParams.toString())
      params.set(PLAYLIST_QUERY_PARAM, id)
      router.replace(`?${params.toString()}`, { scroll: false })
    },
  })

  // Watch history. The listing is the library filtered to an explicit id
  // allow-list — the same mechanism as My Favorites — because the history
  // itself stores only the id, position and title, not the video's channel,
  // category or season, which the listing's columns need.
  const watchHistory = useWatchHistory()

  const isHistory = state.currentCategory === "history"

  /**
   * The videos to list, newest-watched first. An empty array still filters:
   * a history with nothing in it must list nothing rather than everything.
   */
  const historyIds = useMemo<string[] | null>(() => {
    if (!isHistory) return null
    return [...watchHistory.values()]
      .sort((a, b) => b.watchedAt.localeCompare(a.watchedAt))
      .map((entry) => entry.videoId)
  }, [isHistory, watchHistory])

  const isVideoCategory =
    state.currentCategory !== "leaderboard" &&
    state.currentCategory !== "dictionary" &&
    state.currentCategory !== "statistics"

  // Hidden videos are a browser-local preference; an explicit search still
  // surfaces them, as it always has, so the deny-list is only sent while not
  // searching — otherwise a hidden video could never be found again to unhide.
  const excludeIds = useMemo(
    () => (state.searchTerm.trim() || state.hiddenVideos.size === 0 ? null : Array.from(state.hiddenVideos)),
    [state.searchTerm, state.hiddenVideos],
  )

  const { preferences: resultsPreferences } = useVideoResultsPreferences()
  // Hide-categories only applies to the mixed All Videos feed: a division page
  // or an explicit style dropdown pick already scopes to one format.
  const excludeStyles = useMemo(() => {
    if (state.selectedStyle || resultsPreferences.hiddenStyles.length === 0) return null
    return resultsPreferences.hiddenStyles
  }, [state.selectedStyle, resultsPreferences.hiddenStyles])
  // Same for lecture shelves: own-page browsing keeps the category visible.
  const excludeCategories = useMemo(() => {
    if (selectedCategory !== "all" || resultsPreferences.hiddenLectureCategories.length === 0) {
      return null
    }
    return resultsPreferences.hiddenLectureCategories
  }, [selectedCategory, resultsPreferences.hiddenLectureCategories])

  const filters: VideoFeedFilters = {
    source: isRoundsListing(slug) ? "round" : "all",
    lecturesOnly: isLecturesOnlyListing(slug, state.currentCategory, selectedCategory, state.selectedStyle),
    topPicksOnly: state.currentCategory === "topPicks",
    categoryKey: selectedCategory === "all" ? null : normalizeCategoryKey(selectedCategory),
    style: state.selectedStyle,
    year: state.selectedYear,
    sort: state.sortOrder,
    q: state.searchTerm,
    // The history spans both libraries, and is the allow-list itself rather
    // than a narrowing of a category — which is why nothing above needs a
    // `history` case: its slug leaves the style, category and favourites
    // filters at their defaults.
    ids: historyIds ?? favoriteIds,
    excludeIds,
    excludeStyles,
    excludeCategories,
    // One request for the whole history, where it fits: the server answers an
    // allow-list in the *library's* order, so a history spread over pages
    // reads in publish order until the last page lands (the re-sort below
    // only orders what is loaded). The store caps itself at 500 entries, so
    // this is the whole thing for all but the heaviest viewers.
    pageSize: isHistory ? MAX_VIDEO_PAGE_SIZE : undefined,
    withFacets: true,
    enabled: isVideoCategory,
  }

  // Search chips must describe the active library category rather than the
  // whole archive. The hook deliberately ignores the typed search term.
  const { meta, counts, lectureCategories, suggestions } = useVideoMeta(filters)
  // My Favorites and the watch history list every video on their allow-list:
  // no library filter (style, season, search, hidden videos) narrows them.
  const playlistLimit = playlistFeed?.limit ?? null
  const rawFeed = useVideoFeed(
    isHistory || favoriteIds
      ? favoritesFeedFilters(filters)
      : playlistFeed?.query
        ? {
            ...favoritesFeedFilters(filters),
            ...playlistFeed.query,
            pageSize: playlistLimit ? Math.min(playlistLimit, MAX_VIDEO_PAGE_SIZE) : undefined,
          }
        : filters,
  )
  // A capped playlist ("Top 10 …", "Greatest of All Time 300") is the first
  // `limit` videos of a server-ordered feed, so the cap is applied here.
  const feed = useMemo(() => {
    if (!playlistLimit || !state.showFavoritesOnly) return rawFeed
    return {
      ...rawFeed,
      videos: rawFeed.videos.slice(0, playlistLimit),
      total: Math.min(rawFeed.total, playlistLimit),
      hasMore: rawFeed.hasMore && rawFeed.videos.length < playlistLimit,
    }
  }, [rawFeed, playlistLimit, state.showFavoritesOnly])

  // ---------------------------------------------------------------------------
  // Quick-link counts (per-category video tallies for navigation cards)
  // ---------------------------------------------------------------------------

  const quickLinkCounts = useMemo(
    () =>
      ({
        allVideos: counts.total,
        rounds: counts.rounds,
        lectures: counts.lectures,
        policy: counts.byStyle[1] ?? 0,
        ld: counts.byStyle[3] ?? 0,
        pf: counts.byStyle[2] ?? 0,
        college: counts.byStyle[4] ?? 0,
        topPicks: counts.topPicks,
        favorites: playlists.favoriteIds.length,
        history: watchHistory.size,
        statistics: counts.total,
         dictionary: DICTIONARY_ENTRY_COUNT,
         // Add lecture category counts for WSD, ACC, Congress and Speech
         wsd: lectureCategories.find((cat) => cat.label === "WSD")?.count ?? 0,
         acc: lectureCategories.find((cat) => cat.label === "ACC")?.count ?? 0,
         // Formats card → `/videos/parli` (style 8 rounds only).
         parli: counts.byStyle[8] ?? 0,
         // Congress rounds (style 9) and Congress lectures share the one shelf.
         congress: (lectureCategories.find((cat) => cat.label === "Congress")?.count ?? 0) + (counts.byStyle[9] ?? 0),
         speech: lectureCategories.find((cat) => cat.label === "Speech")?.count ?? 0,
         // All Videos / Watch Debates cards → style-only round shelves.
         mock_trial: counts.byStyle[10] ?? 0,
         extemp: counts.byStyle[11] ?? 0,
      }) as Record<string, number>,
     [counts, playlists.favoriteIds, watchHistory, lectureCategories],
  )

  // Same keys as {@link quickLinkCounts}, for the yellow "new in the last 2 weeks"
  // badges on GOAT / format / Formats category links (cleared as each is watched).
  const quickLinkNewCounts = useMemo(
    () =>
      ({
        policy: counts.newByStyle[1] ?? 0,
        ld: counts.newByStyle[3] ?? 0,
        pf: counts.newByStyle[2] ?? 0,
        college: counts.newByStyle[4] ?? 0,
        topPicks: counts.newTopPicks,
        wsd: lectureCategories.find((cat) => cat.label === "WSD")?.newCount ?? 0,
        acc: lectureCategories.find((cat) => cat.label === "ACC")?.newCount ?? 0,
        parli: counts.newByStyle[8] ?? 0,
        congress:
          (lectureCategories.find((cat) => cat.label === "Congress")?.newCount ?? 0) +
          (counts.newByStyle[9] ?? 0),
        speech: lectureCategories.find((cat) => cat.label === "Speech")?.newCount ?? 0,
        mock_trial: counts.newByStyle[10] ?? 0,
        extemp: counts.newByStyle[11] ?? 0,
      }) as Record<string, number>,
    [counts, lectureCategories],
  )

  // The feed returns the allow-list in the library's own order; the history
  // reads newest-watched first, which only this side knows.
  const currentVideos = useMemo(() => {
    if (!isHistory) return feed.videos
    const rank = new Map(historyIds?.map((videoId, index) => [videoId, index]))
    return [...feed.videos].sort(
      (a, b) => (rank.get(a[0]) ?? Infinity) - (rank.get(b[0]) ?? Infinity),
    )
  }, [isHistory, feed.videos, historyIds])

  const topPicksSet = useMemo(
    () => new Set(feed.videos.filter((video) => video[15] === true).map((video) => video[0])),
    [feed.videos],
  )

  /** What the listing says when the selected playlist has nothing to show. */
  const playlistEmptyState = useMemo(() => {
    const selected = playlists.selected
    if (selected.kind === "premade") {
      return {
        title: `${selected.name} has no videos yet.`,
        hint: selected.premade.emptyHint,
      }
    }
    if (selected.kind === "user") {
      return {
        title: `${selected.name} is empty.`,
        hint: "Use the add to playlist button on any video to put it here.",
      }
    }
    if (selected.kind === "channel") {
      return {
        title: `No videos from ${selected.name} yet.`,
        hint: "Videos from this channel will show up here when they are in the library.",
      }
    }
    return undefined
  }, [playlists.selected])

  // ---------------------------------------------------------------------------
  // Scroll-to-videos on category/slug change
  // ---------------------------------------------------------------------------

  const videosSectionRef = useRef<HTMLDivElement | null>(null)
  const pendingScrollRef = useRef(false)

  function scrollToVideos() {
    pendingScrollRef.current = true
  }

  useEffect(() => {
    if (!pendingScrollRef.current || feed.isLoading || currentVideos.length === 0) return
    pendingScrollRef.current = false
    requestAnimationFrame(() => {
      videosSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    })
  }, [feed.isLoading, currentVideos.length])

  // ---------------------------------------------------------------------------
  // Search & filter handlers
  // ---------------------------------------------------------------------------

  const handleSearchChange = useCallback(
    (value: string) => {
      actions.setSearchTerm(value)
      setStateInURL({ q: value || null })
    },
    [actions.setSearchTerm],
  )

  useEffect(() => {
    setSearchHandler(handleSearchChange)
    return () => setSearchHandler(null)
  }, [handleSearchChange, setSearchHandler])

  const handleClearSearch = useCallback(() => {
    actions.setSearchTerm("")
    setStateInURL({ q: null })
  }, [actions.setSearchTerm])

  const handleYearChange = useCallback(
    (value: string) => {
      actions.setSelectedYear(value)
      setStateInURL({ year: value || null })
    },
    [actions.setSelectedYear],
  )

  const handleSortChange = useCallback(
    (value: string) => {
      actions.setSortOrder(value)
      setStateInURL({ sort: value || null })
    },
    [actions.setSortOrder],
  )

  const handleToggleThumbnails = useCallback(
    () => { actions.setShowThumbnails(!state.showThumbnails) },
    [actions.setShowThumbnails, state.showThumbnails],
  )

  // ---------------------------------------------------------------------------
  // Infinite scroll
  // ---------------------------------------------------------------------------

  // Scrolling toward the bottom asks for the next page, with no ceiling: the
  // grid and the list keep only the cards near the viewport mounted (see
  // `WindowedChunk`), which is what lets the feed grow without the page
  // locking up.
  useInfiniteScroll(
    state.loadMoreTriggerRef,
    feed.hasMore,
    feed.isLoading || feed.isLoadingMore,
    feed.loadMore,
  )

  // The row view groups what is loaded into seasons and tournaments, so a
  // partly loaded feed reads as missing videos: sorted by views, the first
  // page is the most-watched rounds of every season, and a season showed 2 of
  // its 12. In that view the feed keeps paging on its own until the library
  // is exhausted, so every group is complete in either sort. Each page waits
  // for the browser to be idle first, so clicks and scrolling are never
  // queued behind a run of page loads.
  useEffect(() => {
    if (state.viewMode !== "list") return
    if (!feed.hasMore || feed.isLoading || feed.isLoadingMore) return
    const next = () => feed.loadMore()
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(next, { timeout: 500 })
      return () => window.cancelIdleCallback(handle)
    }
    const handle = window.setTimeout(next, 50)
    return () => window.clearTimeout(handle)
    // `videos.length` re-arms this after a page the browser's own copy of the
    // library answered synchronously, which flips none of the loading flags.
  }, [state.viewMode, feed.hasMore, feed.isLoading, feed.isLoadingMore, feed.loadMore, feed.videos.length])

  // ---------------------------------------------------------------------------
  // Shared back button
  // ---------------------------------------------------------------------------

  const backButton = (
    <Link
      href="/videos"
      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-border bg-background hover:bg-accent text-sm font-medium text-foreground transition-colors"
      aria-label="Back to lectures"
    >
      <ArrowLeft className="h-4 w-4" />
      Back
    </Link>
  )

  // ---------------------------------------------------------------------------
  // Branch rendering
  // ---------------------------------------------------------------------------

  // Both branches below are wrapped in the same sidebar the grid renders, so
  // a tree link into either one lands on a page you can navigate out of.
  // `sidebarShellProps` is shared between them rather than spelled twice.
  //
  // Neither branch renders a content-area footer: that column already has one,
  // so a second row under the content repeated the same links on one screen.
  const sidebarShellProps = {
    dockSlot,
    accountSlot,
    railAccountSlot,
    counts: quickLinkCounts,
  }

  if (state.currentCategory === "leaderboard") {
    return (
      <LecturesSidebarShell {...sidebarShellProps} activeId="rankings">
        <div className="min-h-screen bg-background p-3 sm:p-6">
          <div>
            <StickyHeader
              controls={
                <div className="flex flex-row items-center gap-3 w-full justify-between sm:justify-start">
                  {backButton}
                  <LeaderboardFilterBar
                    division={leaderboardDivision}
                    view={leaderboardView}
                    year={leaderboardYear}
                    years={leaderboardYears}
                    onChangeDivision={handleDivisionChange}
                    onChangeView={handleLeaderboardViewChange}
                    onChangeYear={setLeaderboardYear}
                  />
                </div>
              }
            />
            <HeadToHeadVideosProvider component={HeadToHeadVideos}>
              <LeaderboardPanel
                controlledDivision={leaderboardDivision}
                controlledView={leaderboardView}
                controlledYear={leaderboardYear}
                onControlledDivisionChange={handleDivisionChange}
                onControlledViewChange={handleLeaderboardViewChange}
                onControlledYearChange={setLeaderboardYear}
                history={meta?.history}
              />
            </HeadToHeadVideosProvider>
          </div>
        </div>
      </LecturesSidebarShell>
    )
  }

  if (state.currentCategory === "dictionary") {
    return (
      <LecturesSidebarShell {...sidebarShellProps} activeId="dictionary">
        <LecturesDictionaryView
          dictSearchTerm={dictSearchTerm}
          onDictSearchTermChange={setDictSearchTerm}
        />
      </LecturesSidebarShell>
    )
  }

  if (state.currentCategory === "statistics") {
    return (
      <LecturesSidebarShell {...sidebarShellProps} activeId="statistics">
        <Suspense fallback={null}>
          <StatisticsPage topics={meta?.topics} youtubeStats={youtubeStats} topicAreasSlot={topicAreasSlot} />
        </Suspense>
      </LecturesSidebarShell>
    )
  }

  return (
    <LecturesVideoGridView
      searchTerm={state.searchTerm}
      sortOrder={playlistFeed?.query?.sort ?? state.sortOrder}
      selectedYear={state.selectedYear}
      isSearchFocused={state.isSearchFocused}
      showThumbnails={state.showThumbnails}
      viewMode={state.viewMode}
      showFavoritesOnly={state.showFavoritesOnly}
      stackedPlaylists={state.stackedPlaylists}
      currentCategory={state.currentCategory}
      totalVideos={feed.total}
      facets={feed.facets}
      searchSuggestions={suggestions}
      isLoading={feed.isLoading}
      errorMessage={feed.errorMessage}
      isLoadingMore={feed.isLoadingMore}
      currentVideos={currentVideos}
      favorites={state.favorites}
      hiddenVideos={state.hiddenVideos}
      topPicks={topPicksSet}
      topics={meta?.topics}
      lectureCategories={lectureCategories}
      loadMoreTriggerRef={state.loadMoreTriggerRef}
      videoContainerRef={state.videoContainerRef}
      videosSectionRef={videosSectionRef}
      quickLinkCounts={quickLinkCounts}
      quickLinkNewCounts={quickLinkNewCounts}
      selectedCategory={selectedCategory}
      youtubeStats={youtubeStats}
      onSearchChange={handleSearchChange}
      onSearchFocus={() => actions.setIsSearchFocused(true)}
      onSearchBlur={() => actions.setIsSearchFocused(false)}
      onClearSearch={handleClearSearch}
      onSortChange={handleSortChange}
      onYearChange={handleYearChange}
      onToggleThumbnails={handleToggleThumbnails}
      onViewModeChange={actions.setViewMode}
      onToggleFavoritesOnly={() => actions.setShowFavoritesOnly(!state.showFavoritesOnly)}
      onToggleStackedPlaylists={() => actions.setStackedPlaylists(!state.stackedPlaylists)}
      onHideVideo={actions.hideVideo}
      onUnhideVideo={actions.unhideVideo}
      selectedStyle={state.selectedStyle}
      onStyleChange={(style) => {
        actions.setSelectedStyle(style)
        setStateInURL({ style: style ? String(style) : null })
      }}
      dockSlot={dockSlot}
      accountSlot={accountSlot}
      railAccountSlot={railAccountSlot}
      headerActionsSlot={headerActionsSlot}
      playlistManagerSlot={
        state.showFavoritesOnly ? (
          <>
            <PlaylistLinkNote link={playlistLink} className="mb-3" />
            <PlaylistManager className="mb-6" videoCount={feed.total} />
          </>
        ) : undefined
      }
      playlistEmptyState={playlistEmptyState}
    />
  )
}
