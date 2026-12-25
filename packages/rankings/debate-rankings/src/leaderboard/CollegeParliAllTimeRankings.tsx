/**
 * @fileoverview All-time College Parli teams and schools, from
 * `/api/rankings/college-parli/all-time`. Ranked by counted wins across
 * finished seasons in the NPTE head-to-head snapshot.
 * @module leaderboard/CollegeParliAllTimeRankings
 */

"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { Crown } from "lucide-react"
import type { LeaderboardView } from "./leaderboardTypes"
import { LegendsListInfo } from "./LegendsListInfo"
import {
  COLLEGE_PARLI_ALL_TIME_PATH,
  type CollegeParliAllTimeResponse,
  type CollegeParliAllTimeSchool,
  type CollegeParliAllTimeTeam,
} from "../sync/college-parli-rankings"
import { cn } from "./ui/lib/utils"
import { ParliSchoolName } from "./ParliSchoolName"
import { parliSchoolHref, parliTeamHref } from "../parli-profile"

const TITLE_ID = "college-parli-all-time-title"
const LINK = "underline-offset-4 hover:underline"

function record(wins: number, losses: number): string {
  return `${wins}–${losses}`
}

/** The lists for one view; exported for tests. */
export function CollegeParliAllTimeList({
  view,
  teams,
  schools,
  seasons,
  className,
}: {
  view: LeaderboardView
  teams: CollegeParliAllTimeTeam[]
  schools: CollegeParliAllTimeSchool[]
  seasons: string[]
  className?: string
}) {
  const oldest = seasons.at(-1)
  const newest = seasons[0]
  const rows = view === "schools" ? schools : teams
  const kind = view === "schools" ? "schools" : "teams"
  const fullTitle = `Greatest of all time · College Parli ${kind}`
  return (
    <div className={cn("flex max-h-[calc(100dvh-10rem)] min-h-[24rem] flex-col", className)}>
      <div className="border-b px-4 py-3">
        <h2 id={TITLE_ID} className="flex items-center gap-2 text-base font-semibold">
          <Crown className="h-4 w-4 text-amber-500" aria-hidden />
          Greatest of all time
          <LegendsListInfo
            title={fullTitle}
            description={
              <>
                College Parli {kind} ranked by counted debate wins
                {oldest && newest ? ` from ${oldest} to ${newest}` : ""}. The source head-to-head
                file publishes no points, Elo, or ranks, so each season's wins, losses, and
                elimination record come only from debates marked confirmed or inferred.
              </>
            }
          />
        </h2>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No {view} have scored yet.</p>
        ) : (
          <ol
            aria-label={`Greatest College Parli ${view} of all time`}
            className="divide-y text-sm"
          >
            {view === "schools"
              ? schools.map((row) => (
                  <li key={row.school} className="flex items-center gap-3 px-1.5 py-1.5">
                    <span className="w-9 shrink-0 text-right font-semibold tabular-nums text-muted-foreground">{row.rank}</span>
                    <Link href={parliSchoolHref(row.school, "college")} className={LINK}>
                      <ParliSchoolName school={row.school} level="college" />
                    </Link>
                    {row.firstPlaces > 0 && (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {row.firstPlaces} #1 season{row.firstPlaces === 1 ? "" : "s"}
                      </span>
                    )}
                    <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                      {row.seasons} season{row.seasons === 1 ? "" : "s"}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-foreground">{record(row.wins, row.losses)}</span>
                  </li>
                ))
              : teams.map((row) => (
                  <li key={`${row.school}-${row.debaters}`} className="flex items-center gap-3 px-1.5 py-1.5">
                    <span className="w-9 shrink-0 text-right font-semibold tabular-nums text-muted-foreground">{row.rank}</span>
                    <span className="min-w-0 flex-1">
                      <Link href={parliTeamHref(row.school, row.debaters, "college")} className={`block truncate font-medium ${LINK}`}>
                        {row.debaters}
                      </Link>
                      <span className="block truncate text-xs text-muted-foreground">
                        <Link href={parliSchoolHref(row.school, "college")} className={LINK}>
                          <ParliSchoolName school={row.school} level="college" variant="inline" />
                        </Link>{" "}
                        · {row.firstSeason === row.lastSeason ? row.firstSeason : `${row.firstSeason}–${row.lastSeason}`}
                      </span>
                    </span>
                    {row.firstPlaces > 0 && (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {row.firstPlaces} #1 season{row.firstPlaces === 1 ? "" : "s"}
                      </span>
                    )}
                    <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">best #{row.bestRank}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-foreground">{record(row.wins, row.losses)}</span>
                  </li>
                ))}
          </ol>
        )}
      </div>
    </div>
  )
}

type LoadState = { status: "loading" } | { status: "error" } | { status: "ready"; body: CollegeParliAllTimeResponse }

/** All-time College Parli page. */
export function CollegeParliAllTimeRankings({
  view = "teams",
  onSeasons,
}: {
  view?: LeaderboardView
  onSeasons?: (seasons: string[]) => void
}) {
  const [state, setState] = useState<LoadState>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let cancelled = false
    setState({ status: "loading" })
    fetch(COLLEGE_PARLI_ALL_TIME_PATH, attempt > 0 ? { cache: "reload" } : undefined)
      .then((res) => (res.ok ? (res.json() as Promise<CollegeParliAllTimeResponse>) : null))
      .then((body) => {
        if (cancelled) return
        if (body && Array.isArray(body.teams) && Array.isArray(body.schools)) {
          setState({ status: "ready", body })
          onSeasons?.(body.availableSeasons?.length ? body.availableSeasons : body.seasons)
        } else {
          setState({ status: "error" })
        }
      })
      .catch(() => !cancelled && setState({ status: "error" }))
    return () => {
      cancelled = true
    }
  }, [attempt, onSeasons])

  return (
    <section aria-labelledby={TITLE_ID} className="rounded-lg border bg-background">
      {state.status === "ready" ? (
        <CollegeParliAllTimeList
          view={view}
          teams={state.body.teams}
          schools={state.body.schools}
          seasons={state.body.seasons}
        />
      ) : (
        <div className="px-4 py-6 text-center text-sm text-muted-foreground">
          <p id={TITLE_ID}>
            {state.status === "loading"
              ? "Loading all-time College Parli rankings..."
              : "All-time College Parli rankings are unavailable right now."}
          </p>
          {state.status === "error" && (
            <button type="button" className="mt-2 underline underline-offset-4" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          )}
        </div>
      )}
    </section>
  )
}
