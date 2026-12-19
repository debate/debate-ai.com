/**
 * @fileoverview Profile of a past-season college policy team: one that is
 * not in the current season's rankings but is named in a past season's
 * debatedata table, the NDT's history or the CEDA champions list. The data is
 * limited to what those sources kept — each season's rank and rating on
 * debatedata's own scale, NDT results, CEDA titles — then each debater's
 * high school Policy season ranks (Extinction.GG, 2015-16 on) and TOC/NDCA
 * policy results with their partner and level, including different high
 * school partners, and the library's videos of the team. See
 * `pastTeamHelpers.ts` and `pastTeamHsSeasons.ts` for the matching.
 * @module leaderboard/profile/PastTeamProfile
 */

"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  COLLEGE_HISTORY_FIRST_YEAR,
  COLLEGE_HISTORY_LAST_YEAR,
  collegeHistorySourceUrl,
  formatCollegeHistoryRating,
  formatSiteRating,
  loadCollegeHistory,
  teamDisplayParts,
  type CollegeHistoryEntry,
} from "../../index"
import { findCedaSchoolTitles } from "../../sync/ceda-champions"
import { Badge } from "../ui/primitives/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/primitives/table"
import { TeamLabel } from "../team-label/TeamLabel"
import { useSchoolLogo } from "../lib/school-art-settings"
import { seasonLabel } from "../leaderboardUtils"
import { ProfileVideos } from "./ProfileVideosSlot"
import { useNdtHistory } from "./ndtHistory"
import { useNdtTeamAllTimeRank } from "./useNdtAllTimeRanks"
import { schoolHref } from "./rankingProfileHelpers"
import { ProfileCaselistTeam } from "./ProfileCaselistTeam"
import { ProfileTeamRecords } from "./ProfileTeamRecords"
import { findPastTeamProfile, pastTeamVideoSearch, type PastTeamProfile } from "./pastTeamHelpers"
import { highSchoolIndex, highSchoolPlaceLabel, type NdtHighSchoolResult } from "./ndtAllSeasons"
import {
  collegePartnerNames,
  loadPastTeamHsSeasons,
  pastTeamHsNationals,
  pastTeamHsSeasonYears,
  type PastTeamHsSeason,
} from "./pastTeamHsSeasons"

let highSchoolOf: ((debater: string) => NdtHighSchoolResult[]) | null = null

const NDT_RESULTS_URL = (year: number) => `https://nationaldebatetournament.org/tournament-results/${year}-ndt-results/`

let allHistory: Promise<Map<number, CollegeHistoryEntry[]>> | null = null

/** Every past season's debatedata table, by season year, loaded once. */
function loadAllCollegeHistory(): Promise<Map<number, CollegeHistoryEntry[]>> {
  const years: number[] = []
  for (let year = COLLEGE_HISTORY_FIRST_YEAR; year <= COLLEGE_HISTORY_LAST_YEAR; year += 1) years.push(year)
  allHistory ??= Promise.all(years.map(async (year) => [year, await loadCollegeHistory(year)] as const)).then(
    (pairs) => new Map(pairs),
  )
  return allHistory.catch((err) => {
    allHistory = null
    throw err
  })
}

/**
 * The past team `slug` names once its sources load. `loading` stays true
 * until they have; a one-word slug (a school's) never loads anything.
 *
 * @param slug - The `@handle`, without its `@`.
 * @param enabled - `false` skips the lookup (e.g. while the handle may still
 *   name a ranked team or school).
 */
export function usePastTeamProfile(slug: string, enabled = true): { loading: boolean; profile: PastTeamProfile | null } {
  // Both slug shapes (school plus initials, or plus names) have at least two words.
  const wanted = enabled && slug.includes("-")
  const ndt = useNdtHistory()
  const [history, setHistory] = useState<Map<number, CollegeHistoryEntry[]> | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!wanted) return
    let cancelled = false
    loadAllCollegeHistory()
      .then((loaded) => !cancelled && setHistory(loaded))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [wanted])

  const profile = useMemo(
    () =>
      wanted && (history || failed)
        ? findPastTeamProfile({ collegeHistory: history ?? new Map(), ndt, cedaTitles: findCedaSchoolTitles }, slug)
        : null,
    [wanted, history, failed, ndt, slug],
  )
  // The NDT file failing to load leaves `ndt` null for good; don't wait on it past the tables.
  return { loading: wanted && !history && !failed, profile }
}

/** The team's seasons in debatedata's top-100 tables. */
function SeasonsTable({ team }: { team: PastTeamProfile }) {
  if (team.seasons.length === 0) return null
  return (
    <section className="mt-6">
      <h2 className="mb-1 text-lg font-semibold text-foreground">Past seasons</h2>
      <p className="mb-2 text-sm text-muted-foreground">
        Rank in debatedata's top 100 college policy teams that season. Rating is a conservative skill estimate on
        that site's own scale, not comparable with current-season ratings.
      </p>
      <div className="rounded-lg border bg-card shadow-sm">
        <Table className="text-sm">
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead>Season</TableHead>
              <TableHead>Debaters</TableHead>
              <TableHead className="text-right">Rank</TableHead>
              <TableHead className="text-right">Rating</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {team.seasons.map(({ season, entry }) => (
              <TableRow key={season}>
                <TableCell>
                  <Link
                    href={collegeHistorySourceUrl(season)}
                    className="tabular-nums text-primary hover:underline"
                  >
                    {seasonLabel(String(season))}
                  </Link>
                </TableCell>
                <TableCell>{entry.name}</TableCell>
                <TableCell className="text-right tabular-nums">#{entry.rank}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCollegeHistoryRating(entry.rating)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}

/**
 * Each college partner's Extinction.GG HS Policy ranks for their high school
 * years, including seasons with a different partner.
 */
function usePastTeamHsSeasons(team: PastTeamProfile, nationals: readonly NdtHighSchoolResult[]): PastTeamHsSeason[] {
  const yearsKey = useMemo(
    () => pastTeamHsSeasonYears(nationals, team.seasons).join(","),
    [nationals, team.seasons],
  )
  const debatersKey = useMemo(() => collegePartnerNames(team).join("|"), [team.name, team.ndt, team.ceda])
  const [rows, setRows] = useState<PastTeamHsSeason[]>([])

  useEffect(() => {
    const debaters = collegePartnerNames(team)
    const years = yearsKey ? yearsKey.split(",").map(Number) : []
    if (debaters.length === 0 || years.length === 0) {
      setRows([])
      return
    }
    let cancelled = false
    loadPastTeamHsSeasons(debaters, years).then((loaded) => {
      if (!cancelled) setRows(loaded)
    })
    return () => {
      cancelled = true
    }
  }, [debatersKey, yearsKey, team])

  return rows
}

/**
 * High school Policy seasons (ranks) and TOC/NDCA nationals for both partners,
 * placed under the college Past seasons table.
 */
function HighSchoolSeasons({ team }: { team: PastTeamProfile }) {
  const nationals = useMemo(() => {
    highSchoolOf ??= highSchoolIndex()
    return pastTeamHsNationals(team, highSchoolOf)
  }, [team.name, team.ndt, team.ceda])
  const ranks = usePastTeamHsSeasons(team, nationals)
  if (ranks.length === 0 && nationals.length === 0) return null
  return (
    <section className="mt-6" data-testid="past-team-hs-seasons">
      <h2 className="mb-1 text-lg font-semibold text-foreground">High school seasons</h2>
      <p className="mb-2 text-sm text-muted-foreground">
        Each partner&apos;s high school Policy ranks (2015-16 on) and Tournament of Champions / NDCA national
        championship policy results, including seasons with a different partner.
      </p>
      {ranks.length > 0 && (
        <div className="mb-4 overflow-x-auto rounded-lg border bg-card shadow-sm">
          <Table className="text-sm">
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead>Season</TableHead>
                <TableHead>Debater</TableHead>
                <TableHead>Partners</TableHead>
                <TableHead>School</TableHead>
                <TableHead className="text-right">Rank</TableHead>
                <TableHead className="text-right">Rating</TableHead>
                <TableHead className="text-right">TOC bids</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ranks.map((row) => (
                <TableRow key={`${row.year}-${row.debater}-${row.name}-${row.rank}`}>
                  <TableCell className="tabular-nums">{seasonLabel(String(row.year))}</TableCell>
                  <TableCell>{row.debater}</TableCell>
                  <TableCell>{row.partners.length > 0 ? row.partners.join(" & ") : "—"}</TableCell>
                  <TableCell>{row.school}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    #{row.rank}
                    <span className="text-muted-foreground"> / {row.fieldSize}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatSiteRating(row.rating)}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.bids}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {nationals.length > 0 && (
        <ul className="space-y-0.5 text-sm">
          {nationals.map((result) => (
            <li
              key={`${result.tournament}-${result.year}-${result.place}-${result.rank ?? ""}-${result.debater}-${result.partners.join("&")}`}
              className="flex flex-wrap items-baseline gap-x-2"
            >
              <span className="tabular-nums text-foreground">{result.year}</span>
              <Badge
                variant={result.place === "Champion" || result.place === "Co-champion" ? "default" : "secondary"}
                className="text-xs"
              >
                {result.tournament} {highSchoolPlaceLabel(result)}
              </Badge>
              <span className="text-foreground">
                {result.debater}
                {result.partners.length > 0 && <> with {result.partners.join(" & ")}</>}
              </span>
              <span className="text-xs text-muted-foreground">{result.school}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** The team's NDT results and CEDA titles. */
function NationalsResults({ team }: { team: PastTeamProfile }) {
  if (team.ndt.length === 0 && team.ceda.length === 0) return null
  return (
    <section className="mt-6">
      <h2 className="mb-2 text-lg font-semibold text-foreground">National tournaments</h2>
      <ul className="space-y-0.5 text-sm">
        {team.ceda.map((title) => (
          <li key={`ceda-${title.year}`} className="flex flex-wrap items-baseline gap-x-2">
            <span className="tabular-nums text-foreground">{title.year}</span>
            <Badge className="text-xs">CEDA Champion</Badge>
            <span className="text-foreground">{title.team}</span>
          </li>
        ))}
        {team.ndt.map((result) => (
          <li key={`ndt-${result.year}-${result.kind}-${result.team}`} className="flex flex-wrap items-baseline gap-x-2">
            <a
              href={NDT_RESULTS_URL(result.year)}
              target="_blank"
              rel="noreferrer"
              className="tabular-nums text-primary hover:underline"
            >
              {result.year}
            </a>
            <Badge variant={result.kind === "Championship" ? "default" : "secondary"} className="text-xs">
              NDT {result.kind === "Elims" ? result.round ?? "Elims" : result.kind}
            </Badge>
            <span className="text-foreground">{result.team}</span>
            <span className="text-xs text-muted-foreground">
              {[result.record, result.seed && `seed ${result.seed}`, result.rank && `rank ${result.rank}`]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * The page body for a past team (the host's frame and back link around it).
 *
 * @param props.team - From {@link usePastTeamProfile}.
 */
export function PastTeamProfileView({ team }: { team: PastTeamProfile }) {
  const logo = useSchoolLogo(team.school)
  const allTime = useNdtTeamAllTimeRank(team.slug)
  // An older link (full names, or initials naming one pair) shows the team's short address instead.
  useEffect(() => {
    if (!team.slug) return
    const path = `/@${team.slug}`
    if (decodeURIComponent(window.location.pathname) !== path) {
      window.history.replaceState(window.history.state, "", path + window.location.search + window.location.hash)
    }
  }, [team.slug])
  return (
    <>
      <div className="mt-3 overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm">
        <header className="px-4 pb-4 pt-5 sm:px-6">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            <TeamLabel
              {...teamDisplayParts({ school: team.school, name: team.name })}
              title={`${team.school} · ${team.name}`}
              schoolHref={schoolHref(team.school)}
              className="border-2 px-2.5 py-1 [&_img]:h-7 sm:[&_img]:h-8"
            />
          </h1>
          {/* With a logo, the logo in the label above already links to the school. */}
          {!logo && (
            <Link
              href={schoolHref(team.school)}
              className="mt-1 flex items-center gap-2 text-base text-muted-foreground underline-offset-4 hover:underline"
            >
              {team.school}
            </Link>
          )}
          <p className="mt-2 text-sm text-muted-foreground">
            Past-season college policy team · not in the current season's rankings, so only the records below are
            available. Results are matched by school and initials, so another pair with the same initials may
            appear.
          </p>
          {allTime && (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-md border bg-muted/30 px-3 py-2" data-testid="past-team-all-time-rank">
                <div className="text-lg font-semibold tabular-nums text-foreground">#{allTime.rank}</div>
                <div className="text-xs text-muted-foreground">All-time rank</div>
                <div className="text-xs tabular-nums text-muted-foreground/80">
                  of {allTime.of} NDT teams · {Math.round(allTime.total)} pts
                </div>
              </div>
            </div>
          )}
        </header>
      </div>
      <SeasonsTable team={team} />
      <HighSchoolSeasons team={team} />
      <NationalsResults team={team} />
      <ProfileTeamRecords dataset="cpd" school={team.school} team={team.name} teamCode={team.code} />
      <ProfileVideos search={pastTeamVideoSearch(team)} />
      {/* Past teams are college policy: the NDT/CEDA caselist, every season it covers. */}
      <ProfileCaselistTeam dataset="cpd" school={team.school} team={team.name} />
    </>
  )
}
