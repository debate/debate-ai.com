/**
 * @fileoverview The HS Parli tab of the `/rank` page:
 * the National Parliamentary Debate League's national team and school
 * rankings for a season, from `/api/rankings/npdl` (D1, refreshed daily
 * from the league's published sheets; scrape-on-miss for never-saved
 * seasons). Ranks are shown as published, ties included. Shows the top
 * {@link PREVIEW} rows with a button for the rest.
 *
 * The section has no pickers of its own: the leaderboard's shared
 * Teams/Schools toggle and season select (`LeaderboardFilterBar`) drive it,
 * the same ones every other event uses.
 * @module leaderboard/ParliRankingsSection
 */

"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import type { LeaderboardView } from "./leaderboardTypes"
import type { NpdlRankingRow, NpdlSeasonRankings } from "../sync/sync-npdl-rankings"
import { npdlTeamName, parliSchoolHref, parliTeamHref } from "../parli-profile"
import { Button } from "./ui/primitives/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/primitives/table"
import { cn } from "./ui/lib/utils"
import { ParliSchoolName } from "./ParliSchoolName"

const LINK = "font-medium text-foreground underline-offset-4 hover:underline"

/** Rows shown before "Show all". */
const PREVIEW = 25

/** Body of `GET /api/rankings/npdl`. */
export interface NpdlRankingsResponse {
  /** `database`: read from D1; `live`: scraped by this request (first ask). */
  source: "database" | "live"
  /** Every season the scraper knows, newest first. */
  seasons: string[]
  /** `null` when D1 (and a live scrape) have no rows for the season. */
  rankings: NpdlSeasonRankings | null
}

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; body: NpdlRankingsResponse }

/**
 * Loads one season (`null` = newest with rows). `retry` loads it again,
 * past the browser's cache, so an answer cached while the rankings were
 * unavailable is not shown again.
 */
function useNpdlRankings(season: string | null): { state: LoadState; retry: () => void } {
  const [state, setState] = useState<LoadState>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let cancelled = false
    setState({ status: "loading" })
    const url = `/api/rankings/npdl${season ? `?season=${encodeURIComponent(season)}` : ""}`
    ;(attempt > 0 ? fetch(url, { cache: "reload" }) : fetch(url))
      .then((res) => (res.ok ? (res.json() as Promise<NpdlRankingsResponse>) : null))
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

/** `"Smith & Lee"` from the two debater cells; empty when neither is set. */
export function npdlDebaters(row: Pick<NpdlRankingRow, "debater1" | "debater2">): string {
  return npdlTeamName(row)
}

/** The table for one tab. Exported for tests. */
export function ParliRankingsTable({ rows, kind }: { rows: NpdlRankingRow[]; kind: "teams" | "schools" }) {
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
            {kind === "teams" && <TableHead>Debaters</TableHead>}
            <TableHead className="hidden sm:table-cell">Region</TableHead>
            <TableHead className="w-20 text-right">Points</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((row, i) => (
            <TableRow key={`${row.rank}-${row.school}-${row.debater1 ?? ""}-${row.debater2 ?? ""}-${i}`}>
              <TableCell className="text-right tabular-nums text-muted-foreground">{row.rank}</TableCell>
              <TableCell className="font-medium">
                <Link href={parliSchoolHref(row.school, "hs")} className={LINK}>
                  <ParliSchoolName school={row.school} variant="cell" />
                </Link>
              </TableCell>
              {kind === "teams" && (
                <TableCell>
                  {npdlDebaters(row) ? (
                    <Link href={parliTeamHref(row.school, npdlDebaters(row), "hs")} className={LINK}>
                      {npdlDebaters(row)}
                    </Link>
                  ) : (
                    ""
                  )}
                </TableCell>
              )}
              <TableCell className="hidden sm:table-cell text-muted-foreground">{row.region ?? ""}</TableCell>
              <TableCell className="text-right tabular-nums">{row.points}</TableCell>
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

/** Props for {@link ParliRankingsSection}. */
export interface ParliRankingsSectionProps {
  /** Season to show (`"2024-25"`); `null` shows the newest season with rows. */
  season?: string | null
  /** Teams or Schools, from the leaderboard's shared toggle. */
  view?: LeaderboardView
  /** Called with the season actually shown, so the shared season select can name it. */
  onSeasonShown?: (season: string) => void
  /**
   * Called with the season's rankings as they load (`undefined` while loading,
   * `null` when unavailable), so the "Who debated whom" card beside the table
   * reads the same rows.
   */
  onRankingsChange?: (rankings: NpdlSeasonRankings | null | undefined) => void
  className?: string
}

/** The section. */
export function ParliRankingsSection({ season = null, view = "teams", onSeasonShown, onRankingsChange, className }: ParliRankingsSectionProps) {
  const { state, retry } = useNpdlRankings(season)
  const rankings = state.status === "ready" ? state.body.rankings : null
  const shownSeason = rankings?.season ?? season

  useEffect(() => {
    onRankingsChange?.(state.status === "loading" ? undefined : rankings)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, rankings])

  useEffect(() => {
    if (rankings?.season) onSeasonShown?.(rankings.season)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rankings?.season])

  return (
    <section className={cn("rounded-lg border p-4", className)} aria-labelledby="parli-rankings-heading" id="parliamentary">
      <div className="mb-3">
        <h2 id="parli-rankings-heading" className="text-base font-semibold">
          HS Parli
        </h2>
        <p className="text-xs text-muted-foreground">
          National Parliamentary Debate League rankings{shownSeason ? `, ${shownSeason}` : ""}
        </p>
      </div>
      {state.status === "loading" ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Loading HS Parli rankings…</p>
      ) : !rankings ? (
        <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-muted-foreground">
          <p>HS Parli rankings aren't available{season ? ` for ${season}` : ""} right now.</p>
          <Button variant="outline" size="sm" onClick={retry}>
            Try again
          </Button>
        </div>
      ) : (
        <ParliRankingsTable
          key={`${rankings.season}-${view}`}
          rows={view === "teams" ? rankings.teams : rankings.schools}
          kind={view}
        />
      )}
    </section>
  )
}
