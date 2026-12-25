/**
 * @fileoverview Ranking and leaderboard panel for debate teams.
 * Shows the live Elo rankings (with the bundled CSVs' aff/neg win
 * rates merged into the current season) for VPF, VLD, VCX and NDT (college
 * policy) from 2015-16 to now, with historical champion data,
 * plus a Schools tab that rolls every division's entries up by school,
 * an HS Parli tab (`/rank/PARLI`) with the NPDL parliamentary rankings,
 * and a College Parli tab (`/rank/COLLEGE-PARLI`) with NPTE debate records.
 *
 * The active tab is the path segment of `/rank/<format>` (see
 * {@link rankingsHref}); `?season=` and `?by=` stay in the query.
 *
 * Delegates data loading to {@link useLeaderboardData}, the grid to
 * {@link RankingsTable} and filter UI to {@link LeaderboardFilterBar},
 * keeping this file focused on orchestration.
 * @module leaderboard/RankingsLeaderboardPanel
 */

"use client"

import { useState, useMemo, useEffect } from "react"
import Link from "next/link"
import { useSearchParams, useRouter, usePathname } from "next/navigation"
import { Search } from "lucide-react"
import {
  getRankingDatasetInfo,
  hasCollegeHistory,
  hasExtinctionSeason,
  RATING_METHOD_DOCS_HREF,
  type RankingDataset,
} from "../index"
import { TooltipProvider } from "./ui/primitives/tooltip"
import { Tabs, TabsList, TabsTrigger } from "./ui/primitives/tabs"
import { Input } from "./ui/primitives/input"
import {
  DIVISION_CONFIG,
  DIVISION_SHORT_LABELS,
  VALID_DIVISIONS,
  VALID_LEADERBOARD_VIEWS,
  currentSeasonYear,
  divisionDatasets,
  filterEntries,
  filterSchools,
  resolveDivisionTopic,
  schoolRankingsFor,
  schoolRanksByName,
  seasonYears,
  sortEntries,
  sortSchools,
  type Division,
  type LeaderboardView,
  type SchoolSortKey,
  type SchoolSortState,
  type SortKey,
  type SortState,
  type LeaderboardPanelProps,
} from "./leaderboardUtils"
import { useLeaderboardData } from "./hooks/useLeaderboardData"
import { useSchoolRankingsSnapshot } from "./hooks/useSchoolRankingsSnapshot"
import { useRankBaseline } from "./hooks/useRankBaseline"
import { rankBaselineTooltip } from "./rankBaseline"
import { buildRankChanges, buildTeamRankChanges, schoolRankChangeKey, teamRankChangeKey } from "./rankChange"
import { useTocBids } from "./hooks/useTocBids"
import { matchTocBids, rankedTeamKey, type TocBidTeam } from "../sync/sync-toc-bids-sheet"
import {
  NPDL_SEASON_YEARS,
  npdlSeasonEndYear,
  npdlSeasonForYear,
  type NpdlSeasonRankings,
} from "../sync/sync-npdl-rankings"
import { SchoolRankingsTable } from "./SchoolRankingsTable"
import { NdtAllSeasonsSection } from "./profile/NdtAllSeasonsDialog"
import { HsEliteSchoolsSection, NdtEliteSchoolsSection } from "./profile/NdtEliteSchoolsChart"
import { HeadToHeadNetworkSection } from "./network/HeadToHeadNetworkChart"
import { ParliWhoDebatedWhom } from "./network/ParliWhoDebatedWhom"
import { LeaderboardChampionBanner } from "./LeaderboardChampionBanner"
import { RankingsTable } from "./RankingsTable"
import { TeamHoverProvider } from "./team-label/TeamLabel"
import { legendaryCount } from "./rowTier"
import { RankingsFieldSummary } from "./RankingsFieldSummary"
import { COLLEGE_PARLI_TAB, LeaderboardFilterBar, PARLI_TAB, type ParliTab } from "./LeaderboardFilterBar"
import {
  collegeParliSeasonEndYear,
  collegeParliSeasonForYear,
  collegeParliSeasonYears,
} from "../sync/college-parli-rankings"
import { ParliAllTimeRankings } from "./ParliAllTimeRankings"
import { ParliEliteSchoolsSection } from "./profile/ParliEliteSchoolsChart"
import { ParliRankingsSection } from "./ParliRankingsSection"
import { CollegeParliAllTimeRankings } from "./CollegeParliAllTimeRankings"
import { CollegeParliRankingsSection } from "./CollegeParliRankingsSection"
import { HsArchiveExplorer } from "./profile/HsTournamentArchive"
import { CollegeHistoryTable } from "./CollegeHistoryTable"
import { ALL_TIME_SEASON, AllTimeRankingsView } from "./AllTimeRankingsView"
import type { SchoolSeasonEvent } from "../school-seasons"
import {
  canonicalRankingsHref,
  rankingsFormatFromPath,
  rankingsFormatId,
  rankingsHref,
} from "./rankingsUrl"

/** The high school event each school-scope tab draws its Top 20 for. */
const HS_ELITE_EVENTS: Record<Exclude<Division, "NDT">, SchoolSeasonEvent> = {
  VCX: "Policy",
  VLD: "Lincoln-Douglas",
  VPF: "Public Forum",
}


/**
 * Full-page leaderboard panel.
 *
 * When no controlled props are provided the panel manages division/year state
 * internally and syncs the active division to the `/rank/<format>` path.
 * When `controlledDivision` and `controlledYear` are provided the parent owns
 * those values and the internal filter UI is hidden.
 *
 * @param props - See {@link LeaderboardPanelProps}.
 */
export function LeaderboardPanel({
  controlledDivision,
  controlledView,
  controlledYear,
  onControlledDivisionChange,
  onControlledViewChange,
  onControlledYearChange,
  history,
}: LeaderboardPanelProps = {}) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  /**
   * The format the address names: the `/rank/<format>` segment, else a
   * legacy `?format=` query (an old link that reached the page without the
   * Worker's redirect, e.g. under `next dev`).
   */
  const urlFormat = useMemo(
    () => {
      const fromPath = rankingsFormatFromPath(pathname)
      if (fromPath) return fromPath
      const queryFormat = searchParams.get("format")?.trim()
      return queryFormat ? rankingsFormatId(queryFormat) : null
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  /**
   * A link that skipped the Worker (e.g. under `next dev`) can still land on
   * `/rank/NDT` or `/rank/vcx`. Fold those onto the canonical slug without
   * remounting the panel.
   */
  useEffect(() => {
    const search = searchParams.toString()
    const href = canonicalRankingsHref(pathname, search ? `?${search}` : "")
    if (!href) return
    if (typeof window !== "undefined" && !window.location.hash.startsWith("#/")) {
      window.history.replaceState(null, "", href)
    } else {
      router.replace(href, { scroll: false })
    }
    // First paint only, matching `urlFormat`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * Writes the rankings address without a navigation. Next keeps
   * `usePathname`/`useSearchParams` in step with native history calls, and a
   * plain `history.replaceState` keeps the panel mounted when only the format
   * segment changes (a `router.replace` to another `[[...format]]` value would
   * remount it). A host that routes through the URL fragment (the browser
   * extension, `#/rank/VCX`) goes through its router instead.
   */
  const replaceUrl = (format: string, params: URLSearchParams) => {
    const href = rankingsHref(format, params)
    if (typeof window !== "undefined" && !window.location.hash.startsWith("#/")) {
      window.history.replaceState(null, "", href)
    } else {
      router.replace(href, { scroll: false })
    }
  }

  /** Reads the initial division from the address on first render only. */
  const initialDivision = useMemo<Division>(() => {
    return urlFormat && VALID_DIVISIONS.has(urlFormat) ? (urlFormat as Division) : "VPF"
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Reads the initial Teams/Schools toggle from `?by=` (or legacy `?format=SCHOOLS`) on first render only. */
  const initialView = useMemo<LeaderboardView>(() => {
    const by = searchParams.get("by")
    if (by && VALID_LEADERBOARD_VIEWS.has(by)) return by as LeaderboardView
    return urlFormat === "SCHOOLS" ? "schools" : "teams"
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------------------------------------------------------------------------
  // Division / view / year state (controlled or internal)
  // ---------------------------------------------------------------------------

  /** The season `?season=<year>` names on first render, else the current one. */
  const [internalYear, setInternalYear] = useState(() => {
    const season = searchParams.get("season")
    return season && /^\d{4}$/.test(season) ? season : String(currentSeasonYear())
  })
  const year = controlledYear ?? internalYear
  const setSeasonYearRaw = onControlledYearChange ?? setInternalYear
  /**
   * Whether the user picked a season. Until they do, the Parli tab shows the
   * league's newest season with rows (the coming season's sheet is often
   * still empty) instead of insisting on the current year.
   */
  const [yearPicked, setYearPicked] = useState(() => /^\d{4}$/.test(searchParams.get("season") ?? ""))
  const setSeasonYear = (val: string) => {
    setYearPicked(true)
    setSeasonYearRaw(val)
  }

  /** "All time" (top of the season dropdown, `?season=all-time`) shows the greatest of all time instead of a season. */
  const [allTime, setAllTime] = useState(() => searchParams.get("season") === ALL_TIME_SEASON)
  /**
   * Picks a season year or All time and writes it to `?season=`
   * (`all-time`, or a past year like `2024`; the current season drops it).
   */
  const setYear = (val: string) => {
    const nextAllTime = val === ALL_TIME_SEASON
    setAllTime(nextAllTime)
    if (!nextAllTime) setSeasonYear(val)
    const params = new URLSearchParams(searchParams.toString())
    if (nextAllTime || val !== String(currentSeasonYear())) params.set("season", val)
    else params.delete("season")
    replaceUrl(parliTab === "college" ? COLLEGE_PARLI_TAB : parliTab === "hs" ? PARLI_TAB : division, params)
  }

  /**
   * The HS Parli tab (`/rank/PARLI`) shows the NPDL rankings, and College
   * Parli (`/rank/COLLEGE-PARLI`) shows NPTE records, in place of a division.
   */
  const [parliTab, setParliTab] = useState<ParliTab | null>(() =>
    urlFormat === COLLEGE_PARLI_TAB ? "college" : urlFormat === PARLI_TAB ? "hs" : null,
  )
  const parli = parliTab !== null
  /** The NPDL season the HS Parli section last showed (`"2025-26"`), so the season select can name it. */
  const [parliShown, setParliShown] = useState<string | null>(null)
  /** The College Parli season last shown (`"2025-2026"`). */
  const [collegeParliShown, setCollegeParliShown] = useState<string | null>(null)
  /** Seasons the College Parli API listed, newest first. */
  const [collegeParliSeasons, setCollegeParliSeasons] = useState<string[]>([])
  /** The Parli table's rankings, which the "Who debated whom" graph beside it is built for. */
  const [parliRankings, setParliRankings] = useState<NpdlSeasonRankings | null | undefined>(undefined)
  /** Opens the HS Parli tab and writes `/rank/PARLI`, keeping `?by=` and an "All time" season. */
  const selectParli = () => {
    setParliTab("hs")
    const params = new URLSearchParams(searchParams.toString())
    if (!allTime) params.delete("season")
    replaceUrl(PARLI_TAB, params)
  }
  /** Opens the College Parli tab and writes `/rank/COLLEGE-PARLI`. */
  const selectCollegeParli = () => {
    setParliTab("college")
    const params = new URLSearchParams(searchParams.toString())
    if (!allTime) params.delete("season")
    replaceUrl(COLLEGE_PARLI_TAB, params)
  }

  const [internalDivision, setInternalDivision] = useState<Division>(initialDivision)
  const division = controlledDivision ?? internalDivision
  const setDivisionRaw = onControlledDivisionChange ?? setInternalDivision

  const [internalView, setInternalView] = useState<LeaderboardView>(initialView)
  const view = controlledView ?? internalView
  const setViewRaw = onControlledViewChange ?? setInternalView
  /** Whether the Schools roll-up for the active division is shown instead of individual teams. */
  const isSchools = view === "schools"

  // ---------------------------------------------------------------------------
  // Sort state
  // ---------------------------------------------------------------------------

  const [sort, setSort] = useState<SortState>({ key: "rank", dir: "asc" })

  /** Free-text school/name filter. */
  const [query, setQuery] = useState("")

  /** Which of the division's datasets is shown (LD: full season vs. Sep–Oct topic). */
  const [datasetIndex, setDatasetIndex] = useState(0)

  /** Schools table sort state. */
  const [schoolSort, setSchoolSort] = useState<SchoolSortState>({ key: "rank", dir: "asc" })

  /** Changes division, resets sort, and writes the new value to the URL. */
  const changeDivision = (val: Division) => {
    setParliTab(null)
    setDivisionRaw(val)
    setSort({ key: "rank", dir: "asc" })
    setSchoolSort({ key: "rank", dir: "asc" })
    setDatasetIndex(0)
    const params = new URLSearchParams(searchParams.toString())
    if (view === "schools") params.set("by", "schools")
    else params.delete("by")
    replaceUrl(val, params)
  }

  /** Toggles between Teams and Schools for the current division and syncs `?by=`. */
  const changeView = (val: LeaderboardView) => {
    setViewRaw(val)
    setSort({ key: "rank", dir: "asc" })
    setSchoolSort({ key: "rank", dir: "asc" })
    const params = new URLSearchParams(searchParams.toString())
    if (val === "schools") params.set("by", "schools")
    else params.delete("by")
    replaceUrl(parliTab === "college" ? COLLEGE_PARLI_TAB : parliTab === "hs" ? PARLI_TAB : division, params)
  }

  /** Rank and text columns start ascending; numeric columns start highest-first. */
  const toggleSort = (key: SortKey) => {
    setSort((prev) => {
      if (prev?.key === key) return { key, dir: prev.dir === "asc" ? "desc" : "asc" }
      const ascFirst = key === "rank" || key === "name" || key === "school" || key === "hash"
      return { key, dir: ascFirst ? "asc" : "desc" }
    })
  }

  /** Same convention as {@link toggleSort}, for the Schools table. */
  const toggleSchoolSort = (key: SchoolSortKey) => {
    setSchoolSort((prev) => {
      if (prev.key === key) return { key, dir: prev.dir === "asc" ? "desc" : "asc" }
      const ascFirst = key === "rank" || key === "school" || key === "bestEntry"
      return { key, dir: ascFirst ? "asc" : "desc" }
    })
  }

  // ---------------------------------------------------------------------------
  // Year list
  // ---------------------------------------------------------------------------

  const years = seasonYears()
  const isCurrentYear = year === years[0]

  /** The NPDL season for the shared year; `null` (newest with rows) until a season is picked or when the league has none that year. */
  const parliSeason = yearPicked ? (npdlSeasonForYear(year) ?? null) : null
  /** What the season select shows on the HS Parli tab: the picked season, else the one the section ended up showing. */
  const parliYear = parliSeason ? year : parliShown ? npdlSeasonEndYear(parliShown) : (NPDL_SEASON_YEARS[0] ?? year)
  const collegeParliSeason = yearPicked ? (collegeParliSeasonForYear(year, collegeParliSeasons) ?? null) : null
  const collegeParliYear = collegeParliSeason
    ? year
    : collegeParliShown
      ? (collegeParliSeasonEndYear(collegeParliShown) ?? year)
      : (collegeParliSeasonYears(collegeParliSeasons)[0] ?? year)
  const collegeParliYears = collegeParliSeasonYears(collegeParliSeasons)

  // ---------------------------------------------------------------------------
  // Data loading (delegated to hook)
  // ---------------------------------------------------------------------------

  /**
   * The Elo source covers 2015-16 to now. A past season shows only the
   * datasets it has (not LD's Sep–Oct slice, which only the current CSVs have).
   */
  const seasonYear = Number(year)
  const primaryDatasetId = divisionDatasets(division)[0]
  const datasetIds = isSchools
    ? []
    : divisionDatasets(division).filter((id) => isCurrentYear || hasExtinctionSeason(id, seasonYear))
  const datasetId = datasetIds[Math.min(datasetIndex, datasetIds.length - 1)] ?? null
  /** Whether the selected season has rankings; before 2015-16 only the banner (and NDT's scraped table) shows. */
  const hasRankings = isCurrentYear || datasetIds.length > 0
  const hasSchoolRankings = isCurrentYear || (primaryDatasetId ? hasExtinctionSeason(primaryDatasetId, seasonYear) : false)
  const { dataset, loading, error, debateHistory, championsLoading } =
    useLeaderboardData(hasRankings && !allTime ? datasetId : null, history, isCurrentYear ? undefined : seasonYear)
  const schoolData = useSchoolRankingsSnapshot(isSchools && hasSchoolRankings && !allTime, isCurrentYear ? undefined : seasonYear)
  /**
   * The Elo source lists TOC bids for every high school division and season.
   * If it was unreachable this season, high school policy falls back to the
   * community bids sheet.
   */
  const extinctionBids = !isSchools && division !== "NDT" && dataset?.source === "extinction"
  const sheetBids = !isSchools && isCurrentYear && division === "VCX" && !!dataset && dataset.source !== "extinction"
  const tocBids = useTocBids(sheetBids)

  // ---------------------------------------------------------------------------
  // Derived display values
  // ---------------------------------------------------------------------------

  const isControlled = controlledDivision !== undefined
  const showInternalFilters = !isControlled

  /** Bids per entry; `undefined` hides the column. */
  const entryBids = useMemo(
    () =>
      extinctionBids && dataset
        ? extinctionEntryBids(dataset)
        : sheetBids && tocBids && dataset
          ? matchTocBids(dataset.entries, tocBids)
          : undefined,
    [extinctionBids, sheetBids, tocBids, dataset],
  )
  /**
   * The +/− column compares with the positions saved last month, or the most
   * recent earlier save (`rankBaseline.ts`). Past seasons and lists with no
   * earlier save have no baseline, so the column is hidden.
   */
  const teamBaseline = useRankBaseline(isCurrentYear && !isSchools && datasetId ? `team:${datasetId}` : null)
  const schoolBaseline = useRankBaseline(isCurrentYear && isSchools ? `school:${division}` : null)
  /** Places each team moved since the baseline; `undefined` hides the column. */
  const entryRankChanges = useMemo(
    () =>
      dataset && teamBaseline
        ? buildTeamRankChanges(
            dataset.entries,
            teamBaseline.rows.map((row) => ({ rank: row.rank, school: row.school, name: row.name ?? "" })),
          )
        : undefined,
    [dataset, teamBaseline],
  )
  const visibleEntries = useMemo(
    () =>
      sortEntries(
        filterEntries(dataset?.entries ?? [], query),
        sort,
        (e) => entryBids?.get(rankedTeamKey(e))?.bids ?? 0,
        (e) => entryRankChanges?.get(teamRankChangeKey(e)) ?? null,
      ),
    [dataset, query, sort, entryBids, entryRankChanges],
  )
  const schoolRows = useMemo(
    () => (isSchools ? (schoolData.snapshot?.scopes[division] ?? []) : []),
    [isSchools, schoolData.snapshot, division],
  )
  /** Places each school moved since the baseline in the same division; `undefined` hides the column. */
  const schoolRankChanges = useMemo(
    () =>
      isSchools && schoolBaseline && schoolRows.length > 0
        ? buildRankChanges<{ rank: number; school: string }>(
            schoolRows,
            schoolBaseline.rows.map((row) => ({ rank: row.rank, school: row.school })),
            schoolRankChangeKey,
          )
        : undefined,
    [isSchools, schoolBaseline, schoolRows],
  )
  /** The change column's tooltip names the saved baseline in use. */
  const rankChangeTooltip = isSchools
    ? schoolBaseline
      ? rankBaselineTooltip(schoolBaseline.capturedAt, false)
      : undefined
    : teamBaseline
      ? rankBaselineTooltip(teamBaseline.capturedAt, true)
      : undefined
  /** The division table's School column shows each school's Schools-tab rank for this division. */
  const divisionSchoolRanks = useMemo(
    () =>
      schoolRanksByName(isSchools || !dataset ? [] : schoolRankingsFor({ [division]: dataset }, division)),
    [isSchools, dataset, division],
  )
  const visibleSchools = useMemo(
    () =>
      sortSchools(
        filterSchools(schoolRows, query),
        schoolSort,
        (r) => schoolRankChanges?.get(schoolRankChangeKey(r)) ?? null,
      ),
    [schoolRows, query, schoolSort, schoolRankChanges],
  )
  // Legendary cutoffs come from the whole list, so searching never changes them.
  const entryLegendary = legendaryCount((dataset?.entries ?? []).map((e) => e.adjustedRating))
  const schoolLegendary = legendaryCount(schoolRows.map((r) => r.balancedScore))

  const divConfig = DIVISION_CONFIG.find((d) => d.value === division)!
  const yearData = debateHistory?.[year]
  const topic = resolveDivisionTopic(yearData, division)
  const topicName =
    divConfig.topicNameKey && typeof yearData?.[divConfig.topicNameKey] === "string"
      ? (yearData[divConfig.topicNameKey] as string)
      : undefined
  const champion =
    typeof yearData?.[divConfig.championKey] === "string"
      ? (yearData[divConfig.championKey] as string)
      : undefined

  /** Every ranked division puts its topic and side bias beside the "Who debated whom" graph instead of stacking them. */
  const networkSplit = !isSchools && isCurrentYear && !!datasetId && !loading && !error && !!dataset

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

return (
    <TooltipProvider>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Filter controls stay visible while the rankings below scroll. */}
        {showInternalFilters && (
          <div
            data-testid="rankings-filter-bar"
            className="sticky top-0 z-40 shrink-0 border-b bg-background/95 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/80"
          >
            <LeaderboardFilterBar
              division={division}
              view={view}
              year={allTime ? ALL_TIME_SEASON : parliTab === "college" ? collegeParliYear : parli ? parliYear : year}
              years={parliTab === "college" ? (collegeParliYears.length ? collegeParliYears : years) : parli ? NPDL_SEASON_YEARS : years}
              onChangeDivision={changeDivision}
              onChangeView={changeView}
              onChangeYear={setYear}
              parli={parli}
              parliTab={parliTab ?? "hs"}
              onSelectParli={selectParli}
              onSelectCollegeParli={selectCollegeParli}
            />
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="max-w-[1600px] mx-auto">
            {parliTab === "college" && allTime && showInternalFilters ? (
              <CollegeParliAllTimeRankings view={view} onSeasons={setCollegeParliSeasons} />
            ) : parliTab === "college" && showInternalFilters ? (
              <CollegeParliRankingsSection
                season={collegeParliSeason}
                view={view}
                onSeasonShown={setCollegeParliShown}
                onSeasons={setCollegeParliSeasons}
              />
            ) : parli && allTime && showInternalFilters ? (
              <ParliAllTimeRankings view={view} />
            ) : parli && showInternalFilters ? (
              <>
              {view === "schools" && <ParliEliteSchoolsSection className="mb-4" />}
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start" data-testid="rankings-split">
                <div className="min-w-0 flex-1" data-testid="rankings-split-left">
                  <ParliRankingsSection
                    season={parliSeason}
                    view={view}
                    onSeasonShown={setParliShown}
                    onRankingsChange={setParliRankings}
                  />
                </div>
                {view === "teams" && (
                  <div className="min-w-0 lg:w-7/12" data-testid="rankings-split-right">
                    <ParliWhoDebatedWhom rankings={parliRankings} />
                  </div>
                )}
              </div>
              </>
            ) : allTime && showInternalFilters ? (
              <AllTimeRankingsView division={division} view={view} />
            ) : (
            <>
            {/* Champion / topic banner */}
            {!championsLoading && !isSchools && !networkSplit && (
              <LeaderboardChampionBanner
                division={division}
                year={year}
                topic={topic}
                topicName={topicName}
                champion={champion}
              />
            )}

            {datasetIds.length > 1 && isCurrentYear && (
              <Tabs
                value={String(datasetIndex)}
                onValueChange={(v) => setDatasetIndex(Number(v))}
                className="mb-3"
              >
                <TabsList className="h-8">
                  {datasetIds.map((id, i) => (
                    <TabsTrigger key={id} value={String(i)} className="px-3 text-xs">
                      {getRankingDatasetInfo(id)?.scope ?? "Full season"}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            )}

            {isSchools && hasSchoolRankings ? (
              <>
                {division === "NDT" ? (
                  <NdtEliteSchoolsSection className="mb-4" />
                ) : (
                  <HsEliteSchoolsSection event={HS_ELITE_EVENTS[division]} className="mb-4" />
                )}
                {schoolData.loading ? (
                  <div className="flex items-center justify-center min-h-[400px]">
                    <div className="text-center">
                      <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent mb-4" />
                      <p className="text-muted-foreground">Loading school rankings...</p>
                    </div>
                  </div>
                ) : schoolData.error ? (
                  <div className="flex flex-col items-center justify-center min-h-[400px] text-center">
                    <div className="text-6xl mb-4">⚠️</div>
                    <h2 className="text-2xl font-semibold text-foreground mb-2">
                      Error Loading Rankings
                    </h2>
                    <p className="text-muted-foreground max-w-md">{schoolData.error}</p>
                  </div>
                ) : (
                  <>
                    <p className="mb-3 text-sm text-muted-foreground">
                      {schoolRows.length} schools, ranked by a balanced score that weighs the
                      average of each school's top three teams at 70%, with the rest from its
                      average rating and number of teams.
                    </p>
                    <div className="relative mb-3 max-w-sm">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Filter by school or team"
                        aria-label="Filter school rankings by school or team"
                        className="h-9 pl-8"
                      />
                    </div>
                    {visibleSchools.length > 0 ? (
                      <TeamHoverProvider>
                        <SchoolRankingsTable rows={visibleSchools} legendary={schoolLegendary} format={DIVISION_SHORT_LABELS[division]} sort={schoolSort} onToggleSort={toggleSchoolSort} ndt={schoolData.snapshot?.ndt} rankChanges={schoolRankChanges} rankChangeTooltip={rankChangeTooltip} showNdt={division === "NDT"} />
                      </TeamHoverProvider>
                    ) : (
                      <p className="py-8 text-center text-sm text-muted-foreground">
                        {query ? `No schools match "${query}".` : "No school rankings are published yet."}
                      </p>
                    )}
                    {division === "NDT" && <NdtAllSeasonsSection className="mt-6" />}
                    {division === "VCX" && <HsArchiveExplorer />}
                  </>
                )}
              </>
            ) : !hasRankings && division === "NDT" && hasCollegeHistory(year) ? (
              <>
                <div className="relative mb-3 max-w-sm">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter by team or school"
                    aria-label="Filter past-season rankings by team or school"
                    className="h-9 pl-8"
                  />
                </div>
                <CollegeHistoryTable year={year} query={query} />
              </>
            ) : !hasRankings || (isSchools && !hasSchoolRankings) ? (
              <>
              <div className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground text-center">
                Rankings start with the 2015-16 season. Historical champion and
                topic data is shown above when available for the selected
                season.
              </div>
              {division === "VCX" && <HsArchiveExplorer key={year} initialSeason={Number(year)} />}
              </>
            ) : loading ? (
              <div className="flex items-center justify-center min-h-[400px]">
                <div className="text-center">
                  <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent mb-4" />
                  <p className="text-muted-foreground">Loading rankings...</p>
                </div>
              </div>
            ) : error || !dataset ? (
              <div className="flex flex-col items-center justify-center min-h-[400px] text-center">
                <div className="text-6xl mb-4">⚠️</div>
                <h2 className="text-2xl font-semibold text-foreground mb-2">
                  Error Loading Rankings
                </h2>
                <p className="text-muted-foreground max-w-md">
                  {error ?? `No rankings are published for ${divConfig.label}.`}
                </p>
              </div>
            ) : (
              <>
                {networkSplit && datasetId ? (
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start" data-testid="rankings-split">
                    <div className="min-w-0 flex-1" data-testid="rankings-split-left">
                      {!championsLoading && (
                        <LeaderboardChampionBanner
                          compact
                          division={division}
                          year={year}
                          topic={topic}
                          topicName={topicName}
                          champion={champion}
                        />
                      )}
                      <RankingsFieldSummary dataset={dataset} seasonYear={seasonYear} />
                    </div>
                    <div className="min-w-0 empty:hidden lg:w-7/12" data-testid="rankings-split-right">
                      <HeadToHeadNetworkSection
                        datasetId={datasetId}
                        entries={dataset.entries}
                        formatLabel={divConfig.label}
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <RankingsFieldSummary dataset={dataset} seasonYear={seasonYear} />
                    {isCurrentYear && datasetId && (
                      <HeadToHeadNetworkSection datasetId={datasetId} entries={dataset.entries} formatLabel={divConfig.label} />
                    )}
                  </>
                )}
                {dataset.source === "extinction" && (
                  <p className="mb-3 text-xs text-muted-foreground">
                    Elo ratings{division !== "NDT" ? " and TOC bids" : ""} compiled from Tabroom round results and openCaselist
                    {isCurrentYear && dataset.field ? "; aff/neg win rates from this season's ballots" : ""}.{" "}
                    <Link href={RATING_METHOD_DOCS_HREF} className="font-medium underline underline-offset-2">
                      How the rating is computed
                    </Link>
                  </p>
                )}
                <div className="relative mb-3 max-w-sm">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter by name or school"
                    aria-label="Filter rankings by name or school"
                    className="h-9 pl-8"
                  />
                </div>
                {visibleEntries.length > 0 ? (
                  <TeamHoverProvider>
                    <RankingsTable entries={visibleEntries} legendary={entryLegendary} schoolRanks={divisionSchoolRanks} division={division} sort={sort} onToggleSort={toggleSort} bids={entryBids} rankChanges={entryRankChanges} rankChangeTooltip={rankChangeTooltip} />
                  </TeamHoverProvider>
                ) : (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    No entries match "{query}".
                  </p>
                )}
              </>
            )}
            </>
            )}
          </div>
        </div>
      </div>
    </TooltipProvider>
  )
}

/**
 * The Bids column's data for an Elo-source dataset: each entry's TOC bid
 * tournaments (by name where the season's list has it), keyed by `rankedTeamKey`.
 */
function extinctionEntryBids(dataset: RankingDataset): Map<string, TocBidTeam> {
  const names = new Map((dataset.bidTournaments ?? []).map((t) => [t.code, t.name]))
  const bids = new Map<string, TocBidTeam>()
  for (const entry of dataset.entries) {
    const codes = entry.tocBids ?? []
    if (codes.length === 0) continue
    bids.set(rankedTeamKey(entry), {
      bids: codes.length,
      team: `${entry.school}${entry.teamCode ? ` ${entry.teamCode}` : ""}`,
      school: entry.school,
      code: entry.teamCode ?? "",
      debaters: entry.name,
      state: "",
      tournaments: codes.map((code) => names.get(code) ?? code),
    })
  }
  return bids
}
