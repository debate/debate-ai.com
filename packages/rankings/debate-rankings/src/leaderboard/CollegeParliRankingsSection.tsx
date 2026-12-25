/**
 * @fileoverview The College Parli tab of `/rank`: season team and school
 * tables derived from the NPTE head-to-head snapshot. The shared
 * Teams/Schools toggle and season select drive it.
 * @module leaderboard/CollegeParliRankingsSection
 */

"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import type { LeaderboardView } from "./leaderboardTypes"
import {
  COLLEGE_PARLI_PATH,
  type CollegeParliRankingsResponse,
  type CollegeParliSchoolRow,
  type CollegeParliTeamRow,
} from "../sync/college-parli-rankings"
import { Button } from "./ui/primitives/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/primitives/table"
import { cn } from "./ui/lib/utils"
import { ParliSchoolName } from "./ParliSchoolName"
import { parliSchoolHref, parliTeamHref } from "../parli-profile"

const PREVIEW = 25
const LINK = "font-medium text-foreground underline-offset-4 hover:underline"

function record(wins: number, losses: number): string {
  return `${wins}–${losses}`
}

function pct(value: number | null): string {
  return value == null ? "—" : `${value}%`
}

/** Season table. Exported for tests. */
export function CollegeParliRankingsTable({
  rows,
  kind,
}: {
  rows: CollegeParliTeamRow[] | CollegeParliSchoolRow[]
  kind: "teams" | "schools"
}) {
  const [showAll, setShowAll] = useState(false)
  if (rows.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">No {kind} ranked this season yet.</p>
  }
  const visible = showAll ? rows : rows.slice(0, PREVIEW)
  return (
    <>
      <Table className="text-sm">
        <TableHeader>
          <TableRow>
            <TableHead className="w-14 text-right">Rank</TableHead>
            <TableHead>{kind === "teams" ? "Team" : "School"}</TableHead>
            {kind === "teams" && <TableHead>School</TableHead>}
            {kind === "schools" && <TableHead className="w-16 text-right">Teams</TableHead>}
            <TableHead className="w-20 text-right">W–L</TableHead>
            <TableHead className="hidden w-16 text-right sm:table-cell">Win %</TableHead>
            <TableHead className="hidden w-20 text-right sm:table-cell">Elim</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((row, i) => (
            <TableRow key={`${row.rank}-${row.school}-${"debaters" in row ? row.debaters : ""}-${i}`}>
              <TableCell className="text-right tabular-nums text-muted-foreground">{row.rank}</TableCell>
              <TableCell className="font-medium">
                {"debaters" in row ? (
                  <Link href={parliTeamHref(row.school, row.debaters, "college")} className={LINK}>
                    {row.debaters}
                  </Link>
                ) : (
                  <Link href={parliSchoolHref(row.school, "college")} className={LINK}>
                    <ParliSchoolName school={row.school} level="college" variant="cell" />
                  </Link>
                )}
              </TableCell>
              {kind === "teams" && (
                <TableCell className="text-muted-foreground">
                  <Link href={parliSchoolHref(row.school, "college")} className={LINK}>
                    <ParliSchoolName school={row.school} level="college" variant="cell" />
                  </Link>
                </TableCell>
              )}
              {kind === "schools" && (
                <TableCell className="text-right tabular-nums">{(row as CollegeParliSchoolRow).teams}</TableCell>
              )}
              <TableCell className="text-right tabular-nums">{record(row.wins, row.losses)}</TableCell>
              <TableCell className="text-right tabular-nums">{pct(row.winPct)}</TableCell>
              <TableCell className="hidden text-right tabular-nums sm:table-cell">{record(row.elimWins, row.elimLosses)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {rows.length > PREVIEW && (
        <div className="mt-2 flex justify-center">
          <Button variant="ghost" size="sm" onClick={() => setShowAll((v) => !v)}>
            {showAll ? "Show top 25" : `Show all ${rows.length}`}
          </Button>
        </div>
      )}
    </>
  )
}

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; body: CollegeParliRankingsResponse }

function useCollegeParliRankings(season: string | null): { state: LoadState; retry: () => void } {
  const [state, setState] = useState<LoadState>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let cancelled = false
    setState({ status: "loading" })
    const url = `${COLLEGE_PARLI_PATH}${season ? `?season=${encodeURIComponent(season)}` : ""}`
    ;(attempt > 0 ? fetch(url, { cache: "reload" }) : fetch(url))
      .then((res) => (res.ok ? (res.json() as Promise<CollegeParliRankingsResponse>) : null))
      .then((body) => {
        if (cancelled) return
        setState(body && Array.isArray(body.seasons) ? { status: "ready", body } : { status: "error" })
      })
      .catch(() => !cancelled && setState({ status: "error" }))
    return () => {
      cancelled = true
    }
  }, [season, attempt])
  return { state, retry: () => setAttempt((n) => n + 1) }
}

export interface CollegeParliRankingsSectionProps {
  season?: string | null
  view?: LeaderboardView
  onSeasonShown?: (season: string) => void
  onSeasons?: (seasons: string[]) => void
  className?: string
}

/** Season rankings for College Parli. */
export function CollegeParliRankingsSection({
  season = null,
  view = "teams",
  onSeasonShown,
  onSeasons,
  className,
}: CollegeParliRankingsSectionProps) {
  const { state, retry } = useCollegeParliRankings(season)
  const rankings = state.status === "ready" ? state.body.rankings : null
  const shownSeason = rankings?.season ?? season
  const seasons = state.status === "ready" ? state.body.seasons : null

  useEffect(() => {
    if (seasons) onSeasons?.(seasons)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasons])

  useEffect(() => {
    if (rankings?.season) onSeasonShown?.(rankings.season)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rankings?.season])

  return (
    <section className={cn("rounded-lg border p-4", className)} aria-labelledby="college-parli-rankings-heading" id="college-parli">
      <div className="mb-3">
        <h2 id="college-parli-rankings-heading" className="text-base font-semibold">
          College Parli
        </h2>
        <p className="text-xs text-muted-foreground">
          College parliamentary rankings from counted NPTE debates{shownSeason ? `, ${shownSeason}` : ""}
        </p>
      </div>
      {state.status === "loading" ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Loading College Parli rankings…</p>
      ) : !rankings ? (
        <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-muted-foreground">
          <p>College Parli rankings aren't available{season ? ` for ${season}` : ""} right now.</p>
          <Button variant="outline" size="sm" onClick={retry}>
            Try again
          </Button>
        </div>
      ) : (
        <CollegeParliRankingsTable
          key={`${rankings.season}-${view}`}
          rows={view === "teams" ? rankings.teams : rankings.schools}
          kind={view}
        />
      )}
    </section>
  )
}
