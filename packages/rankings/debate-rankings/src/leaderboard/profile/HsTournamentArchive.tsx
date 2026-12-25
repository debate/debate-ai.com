/**
 * @fileoverview High school policy tournament archive (the3nr, 1982-83 to
 * 2014-15) on team pages and the rankings page. Every team's
 * result at a tournament is one line: prelim record, elim finish and any
 * speaker award ("5-1 · Quarterfinalist · 3rd speaker (John Shen)").
 *
 * Data comes from `/api/rankings/hs-archive` (D1, seeded from
 * `data/hs-tournament-archive.json`; see `history/hs-tournament-archive.ts`
 * for how the raw file is cleaned and how team `@handle`s are built).
 * @module leaderboard/profile/HsTournamentArchive
 */

"use client"

import Link from "next/link"
import { Search } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { cleanHsArchiveSchool, hsArchiveRecordLine, type HsArchiveSpeaker } from "../../history/hs-tournament-archive"
import { teamDisplayParts } from "../../index"
import { Input } from "../ui/primitives/input"
import { TeamLabel } from "../team-label/TeamLabel"
import { seasonLabel } from "./programStrength"
import { schoolHandle, schoolHref } from "./rankingProfileHelpers"

/** The archive's key for a school name as any page spells it ("Glenbrook North (IL)" → `glenbrook-north`). */
export function hsArchiveSchoolKey(school: string): string {
  return schoolHandle(cleanHsArchiveSchool(school))
}

/** One team's line at one tournament, as the API returns it. */
export interface HsArchiveLine {
  tournamentId: string
  year: number
  division: string
  tournament: string
  school: string
  schoolKey: string
  code: string | null
  debaters: string | null
  handle: string | null
  wins: number | null
  losses: number | null
  seed: number | null
  teams: number
  elim: string | null
  speakers: HsArchiveSpeaker[]
}

/** One school in the archive, as the API lists it. */
export interface HsArchiveSchoolSummary {
  key: string
  name: string
  firstYear: number
  lastYear: number
  teams: number
  entries: number
}

const ARCHIVE_URL = "/api/rankings/hs-archive"

const responses = new Map<string, Promise<unknown>>()

/** GETs an archive URL once per page load; a failed request is forgotten so it can be retried. */
function fetchArchive<T>(url: string): Promise<T> {
  let pending = responses.get(url) as Promise<T> | undefined
  if (!pending) {
    pending = fetch(url).then(async (response) => {
      if (!response.ok) throw new Error(`archive answered ${response.status}`)
      return (await response.json()) as T
    })
    pending.catch(() => responses.delete(url))
    responses.set(url, pending)
  }
  return pending
}

/** Clears the request cache, for tests. */
export function resetHsArchiveCacheForTests(): void {
  responses.clear()
}

/** `{ loading, data }` for an archive URL; `null` url skips the request. */
function useArchive<T>(url: string | null): { loading: boolean; data: T | null } {
  const [state, setState] = useState<{ url: string; data: T | null } | null>(null)
  useEffect(() => {
    if (!url) return
    let cancelled = false
    fetchArchive<T>(url)
      .then((data) => !cancelled && setState({ url, data }))
      .catch(() => !cancelled && setState({ url, data: null }))
    return () => {
      cancelled = true
    }
  }, [url])
  if (!url) return { loading: false, data: null }
  const done = state?.url === url
  return { loading: !done, data: done ? state.data : null }
}

/**
 * The archive lines of the team at `handle` (`/@westminster-cotter-kong`).
 *
 * @param handle - The `@handle`, without its `@`.
 * @param enabled - `false` skips the request.
 */
export function useHsArchiveTeam(handle: string, enabled = true): { loading: boolean; lines: HsArchiveLine[] } {
  const url = enabled && handle ? `${ARCHIVE_URL}?team=${encodeURIComponent(handle.toLowerCase())}` : null
  const { loading, data } = useArchive<{ lines?: HsArchiveLine[] }>(url)
  return { loading, lines: Array.isArray(data?.lines) ? data.lines : [] }
}

/**
 * The archive lines of one school, newest season first.
 *
 * @param schoolKey - `hsArchiveSchoolKey(name)`, or an archive-only school page's `@handle`.
 * @param enabled - `false` skips the request.
 */
export function useHsArchiveSchool(schoolKey: string, enabled = true): { loading: boolean; lines: HsArchiveLine[] } {
  const url = enabled && schoolKey ? `${ARCHIVE_URL}?school=${encodeURIComponent(schoolKey.toLowerCase())}` : null
  const { loading, data } = useArchive<{ lines?: HsArchiveLine[] }>(url)
  const lines = useMemo(() => (Array.isArray(data?.lines) ? data.lines : []), [data])
  return { loading, lines }
}

/** "Glenbrooks (JV)": the tournament, with its division unless it is varsity. */
function tournamentName(line: Pick<HsArchiveLine, "tournament" | "division">): string {
  return line.division && line.division !== "Varsity" ? `${line.tournament} (${line.division})` : line.tournament
}

/** First and last season of some lines, as "1999–00 to 2002–03". */
function seasonSpan(lines: readonly HsArchiveLine[]): string {
  if (lines.length === 0) return ""
  const years = lines.map((line) => line.year)
  const first = Math.min(...years)
  const last = Math.max(...years)
  return first === last ? seasonLabel(first) : `${seasonLabel(first)} to ${seasonLabel(last)}`
}

/** One tournament line: season, tournament, then the record. */
function RecordRow({ line, showSeason = true }: { line: HsArchiveLine; showSeason?: boolean }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-1.5" data-testid="hs-archive-line">
      <span className="min-w-0 text-foreground">
        {showSeason && <span className="mr-2 tabular-nums text-muted-foreground">{seasonLabel(line.year)}</span>}
        {tournamentName(line)}
        {line.teams > 0 && <span className="ml-2 text-xs text-muted-foreground">{line.teams} teams</span>}
      </span>
      <span className="tabular-nums font-medium text-foreground">{hsArchiveRecordLine(line)}</span>
    </li>
  )
}

/**
 * A team's archived tournaments, one line each, newest first. Renders
 * nothing when the archive has no line for the team.
 */
export function HsArchiveTeamRecords({ lines, className = "mt-6" }: { lines: readonly HsArchiveLine[]; className?: string }) {
  if (lines.length === 0) return null
  return (
    <section className={className} data-testid="hs-archive-team-records" aria-label="Tournament archive">
      <h2 className="mb-1 text-lg font-semibold text-foreground">Tournament archive</h2>
      <p className="mb-2 text-sm text-muted-foreground">
        Every tournament the team went to in the high school policy archive ({seasonSpan(lines)}): prelim record, elim
        finish and speaker awards.
      </p>
      <ul className="divide-y rounded-lg border bg-card text-sm shadow-sm">
        {lines.map((line) => (
          <RecordRow key={`${line.tournamentId}-${line.handle}`} line={line} />
        ))}
      </ul>
    </section>
  )
}

/** Archive section for a team page that already knows its handle; loads its own lines. */
export function HsArchiveTeamRecordsFor({ handle }: { handle: string }) {
  const { lines } = useHsArchiveTeam(handle)
  return <HsArchiveTeamRecords lines={lines} />
}

/** Page body for a team known only from the archive. */
export function HsArchiveTeamView({ lines }: { lines: readonly HsArchiveLine[] }) {
  const latest = lines[0]
  if (!latest) return null
  const school = latest.school
  const name = latest.debaters ?? latest.code ?? ""
  const champion = lines.filter((line) => line.elim === "Champion").length
  const awards = lines.reduce((sum, line) => sum + line.speakers.length, 0)
  return (
    <>
      <div className="mt-3 overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm">
        <header className="px-4 pb-4 pt-5 sm:px-6">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            <TeamLabel
              {...teamDisplayParts({ school, name })}
              title={`${school} · ${name}`}
              schoolHref={schoolHref(school)}
              className="border-2 px-2.5 py-1 [&_img]:h-7 sm:[&_img]:h-8"
            />
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            High school policy · {seasonSpan(lines)} · {lines.length} tournament{lines.length === 1 ? "" : "s"}
            {champion > 0 && ` · ${champion} title${champion === 1 ? "" : "s"}`}
            {awards > 0 && ` · ${awards} speaker award${awards === 1 ? "" : "s"}`}
          </p>
        </header>
      </div>
      <HsArchiveTeamRecords lines={lines} />
    </>
  )
}

/** One team's lines in a list: the team (linked), then its tournaments. */
interface TeamGroup {
  key: string
  handle: string | null
  school: string
  name: string
  lines: HsArchiveLine[]
}

/** Groups lines by team, keeping the order teams first appear in. */
export function groupHsArchiveTeams(lines: readonly HsArchiveLine[]): TeamGroup[] {
  const groups = new Map<string, TeamGroup>()
  for (const line of lines) {
    const key = line.handle ?? `${line.schoolKey}|${line.code ?? ""}|${line.tournamentId}`
    let group = groups.get(key)
    if (!group) {
      group = { key, handle: line.handle, school: line.school, name: line.debaters ?? line.code ?? "", lines: [] }
      groups.set(key, group)
    }
    if (!group.name && (line.debaters || line.code)) group.name = line.debaters ?? line.code ?? ""
    group.lines.push(line)
  }
  return [...groups.values()]
}

/** Best result first: titles, then deepest elim, then most wins. */
const ELIM_RANK: Record<string, number> = {
  Champion: 7,
  Finalist: 6,
  Semifinalist: 5,
  Quarterfinalist: 4,
  Octafinalist: 3,
  "Double-octafinalist": 2,
  Elims: 1,
}

function groupScore(group: TeamGroup): number {
  let score = 0
  for (const line of group.lines) score += (ELIM_RANK[line.elim ?? ""] ?? 0) * 10 + (line.wins ?? 0) + line.speakers.length * 2
  return score
}

/** Teams of one season, each with its tournament lines. */
function SeasonTeams({ lines, showSchool }: { lines: readonly HsArchiveLine[]; showSchool: boolean }) {
  const groups = useMemo(() => groupHsArchiveTeams(lines).sort((a, b) => groupScore(b) - groupScore(a)), [lines])
  // Rank teams best-first: #1 is the top-scoring team of the season.
  const rankedGroups = groups.map((group, idx) => ({ ...group, rank: idx + 1 }))
  const [showAll, setShowAll] = useState(false)
  if (rankedGroups.length === 0) return <p className="py-4 text-sm text-muted-foreground">No teams in the archive for this season.</p>
  const shown = showAll ? rankedGroups : rankedGroups.slice(0, TEAMS_SHOWN)
  return (
    <div className="space-y-3" data-testid="hs-archive-season-teams">
      {shown.map((group) => (
        <div key={group.key} className="rounded-lg border bg-card text-sm shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
            <TeamLabel
              {...teamDisplayParts({ school: showSchool ? group.school : "", name: group.name || group.school })}
              href={group.handle ? `/@${group.handle}` : undefined}
              schoolHref={showSchool ? schoolHref(group.school) : undefined}
              className="text-foreground"
            />
            <span className="text-xs font-medium text-blue-600">#${group.rank}</span>
            <span className="text-xs text-muted-foreground">
              {group.lines.length} tournament{group.lines.length === 1 ? "" : "s"}
            </span>
          </div>
          <ul className="divide-y">
            {group.lines.map((line) => (
              <RecordRow key={line.tournamentId} line={line} showSeason={false} />
            ))}
          </ul>
        </div>
      ))}
      {shown.length < groups.length && (
        <button
          type="button"
          className="text-sm text-muted-foreground underline underline-offset-4"
          onClick={() => setShowAll(true)}
        >
          Show all {groups.length} teams
        </button>
      )}
    </div>
  )
}

/** Teams a season list shows before "Show all". */
const TEAMS_SHOWN = 60

const selectClass =
  "h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"

/**
 * A school's archived teams, one season at a time, with a dropdown of every
 * season the archive has the school in. Used by the rankings explorer.
 * Renders nothing when the archive doesn't know the school.
 *
 * @param props.schoolKey - The school's archive key: `hsArchiveSchoolKey(name)`.
 */
export function HsArchiveSchoolSection({
  schoolKey,
  className = "mt-6",
  heading = true,
}: {
  schoolKey: string
  className?: string
  /** `false` leaves out the heading and blurb (the explorer has its own). */
  heading?: boolean
}) {
  const { lines } = useHsArchiveSchool(schoolKey)
  if (lines.length === 0) return null
  return (
    <section className={className} data-testid="hs-archive-school" aria-label="Tournament archive">
      {heading && <h2 className="mb-1 text-lg font-semibold text-foreground">Tournament archive</h2>}
      {heading && <p className="mb-2 text-sm text-muted-foreground">
        Every team the school took to a tournament in the high school policy archive ({seasonSpan(lines)}), with each
        team&apos;s record, elim finish and speaker awards. Pick a season.
      </p>}
      <SchoolSeasons lines={lines} />
    </section>
  )
}

/** Season dropdown over one school's lines. */
function SchoolSeasons({ lines }: { lines: readonly HsArchiveLine[] }) {
  const seasons = useMemo(() => [...new Set(lines.map((line) => line.year))].sort((a, b) => b - a), [lines])
  const [picked, setPicked] = useState<number | null>(null)
  const season = picked !== null && seasons.includes(picked) ? picked : seasons[0]
  const seasonLines = useMemo(() => lines.filter((line) => line.year === season), [lines, season])
  return (
    <>
      <label className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
        Season
        <select
          className={selectClass}
          value={season}
          onChange={(event) => setPicked(Number(event.target.value))}
          aria-label="Archive season"
        >
          {seasons.map((year) => (
            <option key={year} value={year}>
              {seasonLabel(year)}
            </option>
          ))}
        </select>
      </label>
      <SeasonTeams lines={seasonLines} showSchool={false} />
    </>
  )
}

/** Most schools the search list shows at once. */
const MAX_SCHOOL_MATCHES = 12

/** Schools whose name or handle contains every word of `query`, most entries first. */
export function matchHsArchiveSchools(
  schools: readonly HsArchiveSchoolSummary[],
  query: string,
  limit = MAX_SCHOOL_MATCHES,
): HsArchiveSchoolSummary[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  return schools
    .filter((school) => {
      const text = `${school.name} ${school.key}`.toLowerCase()
      return words.every((word) => text.includes(word))
    })
    .slice(0, limit)
}

/**
 * Archive browser for the rankings page: search any school the archive
 * knows (not only this season's), then pick any of its seasons from a
 * dropdown; with no school picked, a season dropdown lists every team of
 * that season.
 *
 * @param props.initialSeason - Season (ending year) to open on, when the archive has it.
 */
export function HsArchiveExplorer({ initialSeason, className = "mt-6" }: { initialSeason?: number; className?: string }) {
  const { data: index } = useArchive<{ schools?: HsArchiveSchoolSummary[]; seasons?: number[] }>(ARCHIVE_URL)
  const schools = useMemo(() => (Array.isArray(index?.schools) ? index.schools : []), [index])
  const seasons = useMemo(() => (Array.isArray(index?.seasons) ? index.seasons : []), [index])
  const [query, setQuery] = useState("")
  const [school, setSchool] = useState<HsArchiveSchoolSummary | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const season =
    picked !== null && seasons.includes(picked)
      ? picked
      : initialSeason !== undefined && seasons.includes(initialSeason)
        ? initialSeason
        : seasons[0]
  const matches = useMemo(() => (school ? [] : matchHsArchiveSchools(schools, query)), [schools, query, school])
  const seasonUrl = !school && season ? `${ARCHIVE_URL}?season=${season}` : null
  const { loading: seasonLoading, data: seasonData } = useArchive<{ lines?: HsArchiveLine[] }>(seasonUrl)
  const seasonLines = useMemo(() => (Array.isArray(seasonData?.lines) ? seasonData.lines : []), [seasonData])

  if (seasons.length === 0) return null
  return (
    <section className={className} data-testid="hs-archive-explorer" aria-label="High school policy tournament archive">
      <h2 className="mb-1 text-lg font-semibold text-foreground">High school policy tournament archive</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        {schools.length.toLocaleString()} schools and every team they entered, {seasonLabel(seasons[seasons.length - 1])}{" "}
        to {seasonLabel(seasons[0])}: one line per tournament with the record, elim finish and speaker awards. Search any
        school, past or present, then pick a season.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={school ? school.name : query}
            onChange={(event) => {
              setSchool(null)
              setQuery(event.target.value)
            }}
            placeholder="Search any school"
            aria-label="Search archive schools"
            className="h-9 pl-8"
          />
        </div>
        {school ? (
          <button
            type="button"
            className="text-sm text-muted-foreground underline underline-offset-4"
            onClick={() => {
              setSchool(null)
              setQuery("")
            }}
          >
            All schools
          </button>
        ) : (
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            Season
            <select
              className={selectClass}
              value={season}
              onChange={(event) => setPicked(Number(event.target.value))}
              aria-label="Archive season, all schools"
            >
              {seasons.map((year) => (
                <option key={year} value={year}>
                  {seasonLabel(year)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {matches.length > 0 && (
        <ul className="mb-4 max-w-sm divide-y rounded-lg border bg-card text-sm shadow-sm" role="listbox" aria-label="Matching schools">
          {matches.map((match) => (
            <li key={match.key}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                className="flex w-full items-baseline justify-between gap-2 px-3 py-1.5 text-left hover:bg-muted/50"
                onClick={() => setSchool(match)}
              >
                <span className="text-foreground">{match.name}</span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {match.firstYear === match.lastYear
                    ? seasonLabel(match.lastYear)
                    : `${seasonLabel(match.firstYear)} to ${seasonLabel(match.lastYear)}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {school ? (
        <>
          <p className="mb-2 text-sm">
            <Link href={schoolHref(school.name)} className="font-medium underline underline-offset-4">
              {school.name}
            </Link>
            <span className="text-muted-foreground"> · {school.teams} teams</span>
          </p>
          <HsArchiveSchoolSection schoolKey={school.key} className="" heading={false} />
        </>
      ) : seasonLoading ? (
        <p className="text-sm text-muted-foreground">Loading teams…</p>
      ) : (
        <SeasonTeams lines={seasonLines} showSchool />
      )}
    </section>
  )
}
