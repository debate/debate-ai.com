/**
 * @fileoverview Team and school profile pages opened from the Team Rankings
 * table. A team profile shows its ranking stats in every division it is
 * ranked in; a school profile aggregates all of that school's ranked entries.
 * Both list the library round videos matching the team or school below the stats,
 * carry a Follow button in the header, and (for teams) header buttons that
 * open the matchup simulator and, when the host supplies
 * {@link ProfileTeamMarketsProvider}, related prediction markets in modals.
 * @module leaderboard/profile/RankingProfiles
 */

"use client"

import Link from "next/link"
import { MapPin } from "lucide-react"
import { Children, useEffect, useMemo, useState, type ReactNode } from "react"
import { formatSiteRating, teamDisplayParts, type RankingDataset } from "../../index"
import { RatingBadge } from "../RatingBadge"
import { useAllRankingDatasets } from "../hooks/useAllRankingDatasets"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/primitives/table"
import {
  findSchoolDivisionEntries,
  findSchoolEntries,
  findTeamEntries,
  formatNationalTopPercent,
  canonicalSchoolHandle,
  profileHandleKind,
  schoolDivisionRadarData,
  schoolHandle,
  schoolHref,
  schoolAliases,
  schoolLevels,
  schoolVideoSearch,
  summarizeSchool,
  teamHandle,
  teamHref,
  teamRadarData,
  teamSlug,
  teamVideoSearch,
  type ProfileEntry,
} from "./rankingProfileHelpers"
import { ProfileVideos } from "./ProfileVideosSlot"
import { NICHE_ACADEMICS_STATE_COUNTS, findNicheAcademicsRank } from "../../schools/niche-academics"
import { USNEWS_COLLEGE_ACADEMICS_SOURCE, findUsNewsCollegeRank } from "../../schools/usnews-college-academics"
import { PastTeamProfileView, usePastTeamProfile } from "./PastTeamProfile"
import {
  HsArchiveTeamView,
  useHsArchiveSchool,
  useHsArchiveTeam,
} from "./HsTournamentArchive"
import {
  PastHighSchoolSeasonsTable,
  PastHighSchoolTeamView,
  usePastHighSchoolTeam,
} from "./PastHighSchoolTeamProfile"
import { StatTile } from "./StatTile"
import { SchoolStrengthTiles } from "./ProfileSchoolStrength"
import { ProfileCaselistDocuments } from "./ProfileCaselistDocuments"
import { ProfileCaselistTeam } from "./ProfileCaselistTeam"
import { ProfileTeamRecords } from "./ProfileTeamRecords"
import { CaselistSyncButton } from "./CaselistSyncButton"
import { ProfileHistoricalLegend } from "./ProfileHistoricalLegend"
import { ProfileNdtHeadline } from "./ProfileNdtHistory"
import { ProfileProgramStrengthHeadline } from "./ProfileProgramStrength"
import { SchoolLogo } from "../SchoolLogo"
import { useSchoolLogo, useShowSchoolMascots } from "../lib/school-art-settings"
import { getSchoolMascot } from "../lib/schoolMascots"
import { TeamLabel } from "../team-label/TeamLabel"
import { DebaterClassYears } from "./DebaterClassYears"
import { TeamRadarChart } from "./TeamRadarChart"
import { ProfileTeamActions } from "./ProfileTeamActions"
import { FollowButton } from "./FollowButton"
import { SchoolMessageButton } from "./SchoolMessageButton"
import { EloSparkline, eloLookupKey, useEloHistory, type EloHistoryRequest } from "./EloSparkline"
import { TeamRankingsChart } from "./TeamRankingsChart"
import { eloTeamKey } from "../eloHistory"
import { fetchSchoolDirectoryEntry, type SchoolDirectoryEntry } from "../../schools/school-directory"
import { formatSchoolLocation, type SchoolLocation } from "../../schools/school-location"
import { schoolMapUrl } from "../../schools/school-map-link"
import { schoolInfo } from "../../schools/school-info"
import { schoolWikipediaUrl } from "../../schools/school-wikipedia-link"
import { SchoolTypeBadge } from "../SchoolTypeMark"
import { SchoolWebsiteLink } from "../SchoolWebsiteLink"
import { SchoolWikipediaLink } from "../SchoolWikipediaLink"
import {
  ParliSchoolProfileView,
  ParliSchoolSection,
  ParliTeamProfileView,
  ParliTeamSection,
  useParliSchool,
  useParliTeam,
} from "./ParliProfile"

/** School-page mascot: pinned to the top-left of the header. */
const MASCOT_CLASS = "h-[200px] w-auto shrink-0 self-start sm:h-[250px]"

function SchoolMascot({ school, className = "h-[230px] w-auto" }: { school: string; className?: string }) {
  // Hidden while Settings → Preferences has school mascots switched off.
  const show = useShowSchoolMascots()
  if (!show) return null
  const src = getSchoolMascot(school)
  return src ? <img src={src} alt="" className={className} /> : null
}

const rating = formatSiteRating
/** Win rates and other whole percents (aff/neg, elim). */
const percent = (n: number | null) => (n === null ? "—" : `${Math.round(n)}%`)

/** One labelled number tile. */
function Stat({ label, value }: { label: string; value: ReactNode }) {
  return <StatTile label={label} value={value} />
}

/** Page frame shared by both profiles: back link, then content. */
function ProfileFrame({ children }: { children: ReactNode }) {
  return (
    <div>
      <Link href="/rank" className="text-sm text-muted-foreground hover:text-foreground">
        ← Team & School Debate Rankings
      </Link>
      {children}
    </div>
  )
}

/** Loading, error and not-found states; `null` once there is something to show. */
/**
 * A school's info block: city and state (linked to Google Maps), a public or
 * private indicator with its tooltip, and a link to its website; each part
 * only when known, nothing at all when none is. On a ranked school it sits
 * in the header row beside the division list.
 */
function SchoolInfoSection({
  school,
  saved,
  college,
  className = "",
}: {
  school: string
  saved?: Partial<SchoolLocation> | null
  college?: boolean
  className?: string
}) {
  const info = schoolInfo(school, saved)
  const location = formatSchoolLocation(info)
  const mapUrl = location ? schoolMapUrl(school, info) : null
  if (!location && !info.type && !info.website) return null
  return (
    <div
      data-school-info
      className={`inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border bg-muted/40 px-2.5 py-1 text-sm text-muted-foreground ${className}`}
    >
      {location &&
        (mapUrl ? (
          <a
            data-school-location
            href={mapUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={`Open ${school} on Google Maps (satellite)`}
            className="inline-flex items-center gap-1 underline-offset-4 hover:text-foreground hover:underline"
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden />
            {location}
          </a>
        ) : (
          <span data-school-location className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5" aria-hidden />
            {location}
          </span>
        ))}
      {info.type && (
        <span data-school-type>
          <SchoolTypeBadge type={info.type} college={college} label focusable />
        </span>
      )}
      <SchoolWebsiteLink school={school} url={info.website} />
      <SchoolWikipediaLink school={school} url={schoolWikipediaUrl(school)} iconOnly />
    </div>
  )
}

/** Season year 2019 as "2018-19". */
function seasonLabel(year: number): string {
  return `${year - 1}-${String(year % 100).padStart(2, "0")}`
}

/**
 * The school directory's row for `handle` (null skips the lookup): how a
 * page finds a school of the last ten seasons that this season's rankings
 * don't list.
 */
function useSchoolDirectoryEntry(handle: string | null): { entry: SchoolDirectoryEntry | null; loading: boolean } {
  const [state, setState] = useState<{ handle: string | null; entry: SchoolDirectoryEntry | null }>({ handle: null, entry: null })
  useEffect(() => {
    if (!handle) return
    const controller = new AbortController()
    void fetchSchoolDirectoryEntry(handle, controller.signal).then((entry) => {
      if (!controller.signal.aborted) setState({ handle, entry })
    })
    return () => controller.abort()
  }, [handle])
  if (!handle) return { entry: null, loading: false }
  return state.handle === handle ? { entry: state.entry, loading: false } : { entry: null, loading: true }
}

function ProfileStatus({
  loading,
  error,
  found,
  kind,
}: {
  loading: boolean
  error: string | null
  found: boolean
  kind: "team" | "school"
}) {
  if (loading) {
    return <p className="py-16 text-center text-muted-foreground">Loading rankings…</p>
  }
  if (error) {
    return <p className="py-16 text-center text-muted-foreground">{error}</p>
  }
  if (!found) {
    return (
      <p className="py-16 text-center text-muted-foreground">
        No ranked {kind} matches this link.
      </p>
    )
  }
  return null
}

/** One big number over a small uppercase label, as a cell of a {@link StatBand}. */
function RecordStat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-center justify-center px-1.5 py-1 text-center">
      <div className="text-base font-bold leading-tight tabular-nums tracking-tight">{value}</div>
      <div className="truncate text-[9px] font-medium uppercase leading-tight tracking-wider text-muted-foreground" title={typeof label === "string" ? label : undefined}>{label}</div>
    </div>
  )
}

/**
 * One category of record stats: a small caption over one row of cells split
 * by dividers. Bands sit side by side in the record card's stats strip, each
 * taking width in proportion to its cell count.
 */
function StatBand({
  title,
  tone,
  children,
}: {
  title: string
  tone: "light" | "dark"
  children: ReactNode
}) {
  const cells = Children.toArray(children).length
  return (
    <section
      aria-label={title}
      className={`min-w-0 border-t sm:border-l sm:first:border-l-0 ${tone === "dark" ? "bg-muted/40" : ""}`}
      style={{ flexGrow: cells, flexBasis: 0 }}
    >
      <h3 className="px-3 pt-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{title}</h3>
      <div
        className="grid divide-x divide-border"
        style={{ gridTemplateColumns: `repeat(${Math.max(cells, 1)}, minmax(0, 1fr))` }}
      >
        {children}
      </div>
    </section>
  )
}

/**
 * The Win rates band, listing only the rates the team has data for and
 * hidden entirely when it has none.
 */
function WinRatesBand({ entry }: { entry: ProfileEntry["entry"] }) {
  const rows = [
    ["Aff win %", entry.affWinRate],
    ["Neg win %", entry.negWinRate],
    ["Elim aff win %", entry.affElimWinRate],
    ["Elim neg win %", entry.negElimWinRate],
  ] as const
  const present = rows.filter(([, value]) => value !== null && Number.isFinite(value))
  if (present.length === 0) return null
  return (
    <StatBand title="Win rates" tone="dark">
      {present.map(([label, value]) => (
        <RecordStat key={label} label={label} value={percent(value)} />
      ))}
    </StatBand>
  )
}

/** The pill style the header's division and rating chips share. */
const pillClass = (active: boolean) =>
  `inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs transition-colors ${
    active ? "bg-primary font-medium text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70"
  }`

/**
 * The team's record card: a header with the team, its school, the
 * Follow button, a division picker and each division's rating, over the
 * picked division's stats grouped into Standing, Win rates and Rating model.
 */
function TeamRecordCard({
  entries,
  selected,
  onSelect,
  datasets,
}: {
  entries: ProfileEntry[]
  selected: ProfileEntry
  onSelect: (datasetId: ProfileEntry["datasetId"]) => void
  datasets: RankingDataset[]
}) {
  const first = entries[0].entry
  const firstLogo = useSchoolLogo(first.school)
  const { entry, fieldSize, datasetLabel } = selected
  const topPercent = fieldSize > 0 ? (entry.rank / fieldSize) * 100 : null
  const historyRequests = useMemo<EloHistoryRequest[]>(
    () => entries.map((item) => ({ dataset: item.datasetId, key: eloTeamKey(item.entry) })),
    [entries],
  )
  const history = useEloHistory(historyRequests)
  const monthly = history.get(eloLookupKey(selected.datasetId, eloTeamKey(entry)))
  return (
    <div className="mt-2 overflow-hidden rounded-lg border bg-card text-card-foreground shadow-sm">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 sm:px-4">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
          <TeamLabel
            {...teamDisplayParts({ school: first.school, name: first.name })}
            title={`${first.school} · ${first.name}`}
            schoolHref={schoolHref(first.school)}
            className="border-2 px-2 py-0.5 [&_img]:h-6 sm:[&_img]:h-7"
          />
        </h1>
        <RatingBadge rating={entry.adjustedRating} />
        {/* With a logo, the logo in the label above already links to the school. */}
        {!firstLogo && (
          <Link href={schoolHref(first.school)} className="text-sm text-muted-foreground underline-offset-4 hover:underline">
            {first.school}
          </Link>
        )}
        <DebaterClassYears entry={first} />
        <div className="ml-auto flex flex-wrap items-center gap-2 [&_[data-profile-team-actions]]:mt-0">
          <FollowButton kind="team" slug={teamSlug(first)} name={`${first.school} ${first.name}`} />
          <ProfileTeamActions
            teamSlug={teamSlug(first)}
            teamName={first.name}
            hashes={entries.map((item) => item.entry.hash).filter(Boolean)}
          />
        </div>
        {entries.length > 1 && (
          <div className="flex w-full flex-wrap gap-1.5" role="group" aria-label="Division">
            {entries.map((item) => (
              <button
                key={item.datasetId}
                type="button"
                aria-pressed={item.datasetId === selected.datasetId}
                onClick={() => onSelect(item.datasetId)}
                className={pillClass(item.datasetId === selected.datasetId)}
              >
                {item.datasetLabel}
                <span className="font-semibold tabular-nums">{rating(item.entry.adjustedRating)}</span>
                <RatingBadge rating={item.entry.adjustedRating} />
              </button>
            ))}
          </div>
        )}
      </header>
      <h2 className="sr-only">
        {datasetLabel} · rank {entry.rank} of {fieldSize}
      </h2>
      <div className="sm:flex">
        <StatBand title="Standing" tone="light">
          <RecordStat label={`Rating · ${datasetLabel}`} value={rating(entry.adjustedRating)} />
          <RecordStat label={`Rank of ${fieldSize}`} value={`#${entry.rank}`} />
          <RecordStat
            label="Rank Nationally"
            value={topPercent === null ? "—" : `Top ${formatNationalTopPercent(topPercent)}`}
          />
        </StatBand>
        <WinRatesBand entry={entry} />
      </div>
      {/* The rating model's per-argument splits (aff vs CP/DA, K, T; neg CP/DA, K, T)
          have no data source yet, so the band stays hidden until they do. */}
      <div className="grid border-t md:grid-cols-[minmax(0,1fr)_auto]">
        {/* Saved weekly snapshots plus the live ranking; hover a point for week, score and rank. */}
        <TeamRankingsChart
          compact
          history={monthly}
          current={{ rating: entry.adjustedRating, rank: entry.rank }}
        />
        <TeamDivisionRadar key={selected.datasetId} item={selected} datasets={datasets} />
      </div>
    </div>
  )
}

/**
 * Radar chart for one team in one division. When the team's school has
 * other ranked teams in the division, a checkbox under the radar (on by
 * default) overlays the school's average in that division.
 */
function TeamDivisionRadar({ item, datasets }: { item: ProfileEntry; datasets: RankingDataset[] }) {
  const { entry } = item
  const data = teamRadarData(item)
  const [showSchool, setShowSchool] = useState(true)
  const schoolItems = findSchoolDivisionEntries(datasets, item)
  const hasSchoolPeers = schoolItems.length > 1
  const schoolData = hasSchoolPeers && showSchool ? schoolDivisionRadarData(schoolItems) : null
  return (
    <div
      className="border-t px-2 py-1.5 md:w-[240px] md:border-l md:border-t-0"
      title="Edge = best; ranking is a field percentile, matches are relative to the most-played entry"
    >
      <TeamRadarChart
        compact
        data={data}
        caption={`Profile · ${item.datasetLabel}`}
        ariaLabel={`${entry.name} radar: ${data.map((d) => `${d.metric} ${d.display}`).join(", ")}${
          schoolData
            ? `; ${entry.school} average: ${schoolData.map((d) => `${d.metric} ${d.display}`).join(", ")}`
            : ""
        }`}
        comparison={
          schoolData
            ? { label: `${entry.school} average (${schoolItems.length} teams)`, data: schoolData }
            : undefined
        }
        footer={
          hasSchoolPeers && (
            <label className="mt-0.5 flex cursor-pointer select-none items-center gap-1.5 px-1 text-[11px] text-muted-foreground hover:text-foreground">
              <input
                type="checkbox"
                checked={showSchool}
                onChange={(event) => setShowSchool(event.target.checked)}
                className="h-3.5 w-3.5 cursor-pointer accent-primary"
              />
              Show {entry.school} average in {item.datasetLabel}
            </label>
          )
        }
      />
    </div>
  )
}

/**
 * Swaps the address bar to `canonical` (an `@handle` path) when an older link
 * opened the page, without a navigation. `null` leaves the address alone.
 */
function useCanonicalPath(canonical: string | null) {
  useEffect(() => {
    if (!canonical || typeof window === "undefined") return
    if (decodeURIComponent(window.location.pathname) !== canonical) {
      window.history.replaceState(window.history.state, "", canonical + window.location.search + window.location.hash)
    }
  }, [canonical])
}

/**
 * Profile of one ranked team (or LD debater).
 *
 * @param props.slug - The team's `@<handle>` segment — or the older
 * school-plus-name slug a pre-move link or followed profile carries,
 * which still resolves (see `findTeamEntries`).
 */
export function TeamProfilePage({ slug }: { slug: string }) {
  const { datasets, loading, error } = useAllRankingDatasets()
  const entries = loading ? [] : findTeamEntries(datasets, slug)
  const first = entries[0]?.entry
  const [selectedId, setSelectedId] = useState<ProfileEntry["datasetId"] | null>(null)
  const selected = entries.find((item) => item.datasetId === selectedId) ?? entries[0]
  // An older link (initials or full names) shows the last-names address
  // instead — unless it names several different pairs, which stay together.
  const handles = new Set(entries.map((item) => teamHandle(item.entry)))
  const canonical = handles.size === 1 ? `/@${[...handles][0]}` : null
  useCanonicalPath(canonical)
  // Currently ranked HS teams still show finished seasons (rank + rating); past-only
  // HS pages use the same table via PastHighSchoolTeamView. Only enable when this
  // handle already matched a high school rankings row (empty entries would make
  // schoolLevels assume high school and spuriously hit school-seasons).
  const hasHsRank = entries.some((item) => item.datasetId !== "cpd")
  const pastHs = usePastHighSchoolTeam(slug, !loading && !error && hasHsRank, datasets)
  const parli = useParliTeam(slug, !loading && !error && Boolean(first))

  return (
    <ProfileFrame>
      <ProfileStatus loading={loading} error={error} found={Boolean(first)} kind="team" />
      {first && selected && (
        <>
          <TeamRecordCard entries={entries} selected={selected} onSelect={setSelectedId} datasets={datasets} />
          {parli.team && <ParliTeamSection team={parli.team} />}
          {pastHs.team && pastHs.team.seasons.length > 0 && (
            <PastHighSchoolSeasonsTable seasons={pastHs.team.seasons} />
          )}
          <ProfileTeamRecords
            dataset={selected.datasetId}
            school={first.school}
            team={first.name}
            teamCode={first.teamCode}
            debaters={first.debaters}
          />
          <ProfileVideos search={teamVideoSearch(entries)} />
          <ProfileCaselistTeam dataset={selected.datasetId} school={first.school} team={first.name} />
        </>
      )}
    </ProfileFrame>
  )
}

/**
 * The page behind an `@handle` address, which teams and schools share
 * (`/@harker-lin-lee`, `/@michigan`): once the rankings load, renders the team
 * profile when the handle names a ranked team — see {@link profileHandleKind}
 * for the precedence — then, when it names no ranked school either, a
 * past-season college team's profile when one matches (see
 * `PastTeamProfile`), then a past-season high school team's (see
 * `PastHighSchoolTeamProfile`), then an HS Parli or College Parli team, and
 * `school` otherwise.
 *
 * @param props.slug - The handle, without its `@`.
 * @param props.school - The school profile for `slug`, from the host (it adds
 *   the owner-managed panel {@link SchoolProfilePage} takes).
 */
export function ProfileHandlePage({ slug, school }: { slug: string; school: ReactNode }) {
  const { datasets, loading, error } = useAllRankingDatasets()
  const kind = loading || error ? null : profileHandleKind(datasets, slug)
  // A handle that names neither a ranked team nor a ranked school may be a past team's.
  const unranked = kind === "school" && findSchoolEntries(datasets, slug).length === 0
  const past = usePastTeamProfile(slug, unranked)
  // Then a past high school team a school page lists among a season's best entries.
  const pastHighSchool = usePastHighSchoolTeam(slug, unranked && !past.loading && !past.profile, datasets)
  // Then a team from the high school policy tournament archive (1982-83 to 2014-15).
  const archive = useHsArchiveTeam(
    slug,
    unranked && !past.loading && !past.profile && !pastHighSchool.loading && !pastHighSchool.team,
  )
  // Then a parliamentary team that Elo rankings, past seasons and the archive do not list.
  const parli = useParliTeam(
    slug,
    unranked &&
      !past.loading &&
      !past.profile &&
      !pastHighSchool.loading &&
      !pastHighSchool.team &&
      !archive.loading &&
      archive.lines.length === 0,
  )
  if (loading || error || past.loading || pastHighSchool.loading || archive.loading || parli.loading) {
    return (
      <ProfileFrame>
        <ProfileStatus
          loading={loading || past.loading || pastHighSchool.loading || archive.loading || parli.loading}
          error={error}
          found={false}
          kind="team"
        />
      </ProfileFrame>
    )
  }
  if (kind === "team") return <TeamProfilePage slug={slug} />
  if (past.profile) {
    return (
      <ProfileFrame>
        <PastTeamProfileView team={past.profile} />
      </ProfileFrame>
    )
  }
  if (pastHighSchool.team) {
    return (
      <ProfileFrame>
        <PastHighSchoolTeamView team={pastHighSchool.team} datasets={datasets} />
      </ProfileFrame>
    )
  }
  if (archive.lines.length > 0) {
    return (
      <ProfileFrame>
        <HsArchiveTeamView lines={archive.lines} />
      </ProfileFrame>
    )
  }
  if (parli.team) {
    return (
      <ProfileFrame>
        <ParliTeamProfileView team={parli.team} />
      </ProfileFrame>
    )
  }
  return <>{school}</>
}

/**
 * Profile of one school: aggregate stats and every ranked entry, by division.
 *
 * @param props.slug - The school's `@handle`, from `schoolHandle`.
 * @param props.ownerPanel - Rendered under the school's name: the host's
 *   owner-managed logo, roster and claim link.
 * @param props.savedLocation - City and state from the school's page; the
 *   line under the name falls back to the state its name or records give.
 * @param props.knownName - The school's name when the host knows the school
 *   though no ranking lists it (one a coach created when claiming it); the
 *   page then shows the name and `ownerPanel` instead of "not found".
 */
export function SchoolProfilePage({
  slug,
  ownerPanel,
  knownName,
  savedLocation,
}: {
  slug: string
  ownerPanel?: ReactNode
  knownName?: string | null
  /** The city and state the school's page saved (owners set them), if any. */
  savedLocation?: Partial<SchoolLocation> | null
}) {
  const { datasets, loading, error } = useAllRankingDatasets()
  const entries = loading ? [] : findSchoolEntries(datasets, slug)
  const summary = summarizeSchool(entries)
  const schoolLogo = useSchoolLogo(summary.school)
  // An older full-name link (`/@emory-university`) shows the school's handle
  // (`/@emory`) instead.
  useCanonicalPath(
    loading ? null : entries.length > 0 ? schoolHref(summary.school) : `/@${canonicalSchoolHandle(slug)}`,
  )

  const levels = schoolLevels(entries)
  const historyRequests = useMemo<EloHistoryRequest[]>(
    () => entries.map((item) => ({ dataset: item.datasetId, key: eloTeamKey(item.entry) })),
    [entries],
  )
  const history = useEloHistory(historyRequests)
  // A school of the last ten seasons that this season's rankings don't list:
  // the school directory (rebuilt daily on the server) still knows it.
  const unranked = !loading && entries.length === 0
  const directory = useSchoolDirectoryEntry(unranked ? slug : null)
  // A school known only from the high school policy tournament archive.
  const archiveSchool = useHsArchiveSchool(slug, unranked && !knownName && !directory.loading && !directory.entry)
  const parliSchool = useParliSchool(slug, !loading)
  const pastName = knownName || directory.entry?.name || archiveSchool.lines[0]?.school || null

  if (unranked && !knownName && (directory.loading || archiveSchool.loading || parliSchool.loading)) {
    return (
      <ProfileFrame>
        <ProfileStatus loading error={null} found={false} kind="school" />
      </ProfileFrame>
    )
  }

  if (unranked && !pastName && parliSchool.school) {
    return (
      <ProfileFrame>
        <ParliSchoolProfileView school={parliSchool.school} />
        {ownerPanel}
      </ProfileFrame>
    )
  }

  if (unranked && pastName) {
    const knownLevels = directory.entry
      ? { college: directory.entry.level === "college", highSchool: directory.entry.level === "highSchool" }
      : schoolLevels([], pastName)
    const aliases = directory.entry?.aliases ?? schoolAliases(slug).filter((name) => name !== pastName)
    const seasons = directory.entry
      ? directory.entry.firstYear === directory.entry.lastYear
        ? `Ranked in ${seasonLabel(directory.entry.lastYear)}`
        : `Ranked ${seasonLabel(directory.entry.firstYear)} to ${seasonLabel(directory.entry.lastYear)}`
      : null
    return (
      <ProfileFrame>
        <ProfileVideos search={schoolVideoSearch(pastName, [])} variant="marquee" />
        <header className="mt-3 flex items-start gap-4">
          <SchoolMascot school={pastName} className={MASCOT_CLASS} />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold text-foreground">{pastName}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5" data-school-header-row>
              <SchoolInfoSection school={pastName} saved={savedLocation} college={knownLevels.college && !knownLevels.highSchool} />
              <FollowButton kind="school" slug={slug} name={pastName} inline />
              <SchoolMessageButton slug={slug} name={pastName} />
            </div>
            <p className="text-sm text-muted-foreground">
              {seasons ? `${seasons} · not in this season's rankings` : "No ranked entries yet"}
            </p>
            {aliases.length > 0 && (
              <p className="text-xs text-muted-foreground">Also listed as {aliases.join(", ")}</p>
            )}
            {knownLevels.college && <ProfileProgramStrengthHeadline school={pastName} className="mt-4" />}
            {knownLevels.college && <ProfileNdtHeadline school={pastName} className="mt-4" />}
          </div>
        </header>
        {ownerPanel}
        {parliSchool.school && <ParliSchoolSection school={parliSchool.school} />}
        <ProfileHistoricalLegend school={pastName} levels={knownLevels} entries={[]} />
      </ProfileFrame>
    )
  }

  const divisions = entries.reduce(
    (groups, item) => {
      const group = groups.get(item.datasetId) ?? { datasetLabel: item.datasetLabel, items: [] as ProfileEntry[] }
      group.items.push(item)
      return groups.set(item.datasetId, group)
    },
    new Map<string, { datasetLabel: string; items: ProfileEntry[] }>(),
  )
  const radarDivisions = Array.from(divisions.values())
    .map((div) => ({ div, data: schoolDivisionRadarData(div.items) }))
    .filter(({ data }) => data.length > 0)

  return (
    <ProfileFrame>
      <ProfileStatus loading={loading} error={error} found={entries.length > 0} kind="school" />
      {entries.length > 0 && (
        <>
          {/* The school's videos, newest first, scrolling across the top banner row. */}
          <ProfileVideos search={schoolVideoSearch(summary.school, entries)} variant="marquee" />
          {/* Mascot pinned top-left; name, follow and stat tiles fill the rest of the row. */}
          <header className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start">
            <SchoolMascot school={summary.school} className={MASCOT_CLASS} />
            <div className="min-w-0 flex-1">
              {/* With a logo, the logo stands for the name; the heading stays for screen readers. */}
              {schoolLogo && (
                <Link href={schoolHref(summary.school)} title={summary.school} className="mb-2 inline-block">
                  <SchoolLogo school={summary.school} className="h-12 w-auto" />
                </Link>
              )}
              <h1 className={schoolLogo ? "sr-only" : "text-2xl font-semibold text-foreground"}>
                {summary.school}
              </h1>
              {/* Meta row: divisions, location/type/site, then Follow and Message. */}
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5" data-school-header-row>
                <p className="text-sm text-muted-foreground">
                  {summary.divisions.map((d) => d.datasetLabel).join(" · ")}
                </p>
                <SchoolInfoSection school={summary.school} saved={savedLocation} college={levels.college && !levels.highSchool} />
                <FollowButton kind="school" slug={schoolHandle(summary.school)} name={summary.school} inline />
                <SchoolMessageButton slug={schoolHandle(summary.school)} name={summary.school} />
              </div>

              {/* Header stats match the mascot height; overflow scrolls instead of stretching the row. */}
              <div className="mt-2 max-h-[200px] space-y-1.5 overflow-y-auto sm:max-h-[250px]" data-testid="school-header-stats">
                <div className="grid grid-cols-2 content-start gap-1 sm:grid-cols-3 lg:grid-cols-4" data-testid="school-stat-tiles">
                  <Stat label="Ranked entries" value={summary.teams} />
                  {summary.divisions.map((d) => (
                    <Stat
                      key={d.datasetId}
                      label={`Best · ${d.datasetLabel}`}
                      value={
                        <>
                          {d.bestRank}
                          <span className="text-xs font-normal text-muted-foreground"> / {d.fieldSize}</span>
                        </>
                      }
                    />
                  ))}
                  {levels.highSchool && <AcademicsRankStat school={summary.school} state={schoolInfo(summary.school, savedLocation).state} />}
                  {levels.college && !levels.highSchool && <CollegeAcademicsRankStat school={summary.school} />}
                  {levels.highSchool && <SchoolStrengthTiles school={summary.school} entries={entries} />}
                </div>
                {levels.college && <ProfileProgramStrengthHeadline school={summary.school} />}
                {levels.college && <ProfileNdtHeadline school={summary.school} />}
              </div>
            </div>
          </header>
          {ownerPanel}

          {/* A high school's statistics (program strength by season, championships, TOC and NDCA records) lead the page. */}
          {levels.highSchool && (
            <ProfileHistoricalLegend
              school={summary.school}
              levels={{ ...levels, college: false }}
              entries={entries}
            />
          )}

          {/* Radar charts in a side column next to the entries table, so neither leaves an empty half row. */}
          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
            {radarDivisions.length > 0 && (
              <div className="flex flex-col gap-4">
                {radarDivisions.map(({ div, data }) => (
                  <div key={div.datasetLabel}>
                    <h2 className="mb-2 text-sm font-medium text-muted-foreground">
                      {div.datasetLabel} · {div.items.length} teams
                    </h2>
                    <TeamRadarChart
                      data={data}
                      caption={`School average · ${div.datasetLabel} (${div.items.length} teams; edge = best; ranking is a field percentile, matches relative to the most-played entry)`}
                      ariaLabel={`School average radar · ${div.datasetLabel}: ${data.map((d) => `${d.metric} ${d.display}`).join(", ")}`}
                    />
                  </div>
                ))}
              </div>
            )}

            <div
              className={`overflow-x-auto rounded-lg border bg-card shadow-sm ${radarDivisions.length > 0 ? "lg:mt-7" : "lg:col-span-2"}`}
            >
              <Table className="text-sm">
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead>Division</TableHead>
                    <TableHead className="text-right">Rank</TableHead>
                    <TableHead>Team</TableHead>
                    <TableHead className="text-right">Adj. Rating</TableHead>
                    <TableHead className="text-right">Matches</TableHead>
                    <TableHead className="text-right">Aff Win</TableHead>
                    <TableHead className="text-right">Neg Win</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.map(({ datasetId, datasetLabel, fieldSize, entry }) => (
                    <TableRow key={`${datasetId}-${entry.hash || entry.name}`}>
                      <TableCell className="text-muted-foreground">{datasetLabel}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {entry.rank}
                        <span className="text-muted-foreground"> / {fieldSize}</span>
                      </TableCell>
                      <TableCell>
                        <TeamLabel
                          {...teamDisplayParts({ school: entry.school, name: entry.name })}
                          href={teamHref(entry)}
                          rating={entry.adjustedRating}
                          className="text-foreground"
                        />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <span className="inline-flex items-center justify-end gap-2">
                          <EloSparkline points={history.get(eloLookupKey(datasetId, eloTeamKey(entry)))} />
                          {rating(entry.adjustedRating)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{entry.matches}</TableCell>
                      <TableCell className="text-right tabular-nums">{percent(entry.affWinRate)}</TableCell>
                      <TableCell className="text-right tabular-nums">{percent(entry.negWinRate)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          {levels.college && (
            <ProfileHistoricalLegend
              school={summary.school}
              levels={{ ...levels, highSchool: false }}
              entries={entries}
            />
          )}
          {parliSchool.school && <ParliSchoolSection school={parliSchool.school} />}
          <CaselistSyncButton
            targets={entries.map(({ datasetId, entry }) => ({ dataset: datasetId, school: entry.school, team: entry.name }))}
            label={`Sync all ${entries.length} team${entries.length === 1 ? "" : "s"} from openCaselist`}
            className="mt-6"
          />
          <ProfileCaselistDocuments school={summary.school} />
        </>
      )}
    </ProfileFrame>
  )
}

/**
 * A college's academics rank: its U.S. News 2027 Best National Universities
 * rank. Shows nothing for a college that isn't in the supplied list.
 */
function CollegeAcademicsRankStat({ school }: { school: string }) {
  const ranked = findUsNewsCollegeRank(schoolHandle(school))
  if (!ranked) return null
  return (
    <StatTile
      label="Academics"
      title={`${ranked.name}\n#${ranked.rank} in the ${USNEWS_COLLEGE_ACADEMICS_SOURCE.label}`}
      note="U.S. News 2027"
      value={<span data-academics-source>#{ranked.rank}</span>}
    />
  )
}

/**
 * A high school's academics rank: its position on Niche's 2027 combined
 * public and private top 200, the only academics ranking high schools get,
 * plus its place among the listed schools of its state. Shows "—" for a
 * school off the list, or one whose known state isn't the listed school's.
 */
function AcademicsRankStat({ school, state }: { school: string; state?: string | null }) {
  const top = findNicheAcademicsRank(school, state)
  const stateOf = top ? NICHE_ACADEMICS_STATE_COUNTS.get(top.state) : undefined
  const title = top
    ? [
        `${top.name} (${top.state}) · ${top.type.toLowerCase()}`,
        `#${top.position} of the top 200 public and private high schools in the US`,
        `#${top.stateRank}${stateOf ? ` of ${stateOf}` : ""} of those in ${top.state}`,
      ].join("\n")
    : "Not in the top 200 of the 2027 Best High Schools in America"
  return (
    <StatTile
      label="Academics"
      title={title}
      note={top ? `#${top.stateRank} in ${top.state}` : undefined}
      value={
        top ? (
          <>
            #{top.position}
            <span className="text-xs font-normal text-muted-foreground"> / 200</span>
            <span className="sr-only" data-academics-state>
              #{top.stateRank} in {top.state}
            </span>
          </>
        ) : (
          "—"
        )
      }
    />
  )
}
