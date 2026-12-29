/**
 * @fileoverview The "All time" season on the rankings page. Picking "All time"
 * at the top of the season dropdown swaps the season's rankings for the
 * greatest of all time in the event tab that is showing, as the full page,
 * with the Teams/Schools toggle picking which list; each team's row lists its
 * debaters' top speaker awards inline ({@link TeamSpeakerAwards}). For College Policy (NDT)
 * both are the all-seasons NDT points ranking ({@link NdtAllSeasonsRankings});
 * for the high school events Teams is the top 100 high school teams of that
 * event ({@link HsAllTimeTeamsRankings}) and Schools every program of
 * all time by the same program points the Top 20 chart and school pages use
 * ({@link HsAllTimeSchoolsList}). No school is highlighted.
 *
 * Above the list, the host may supply the All Time Greatest Legends banner
 * ({@link GoatLegendsBanner}) — trophy links, College/HS Policy/Forum/Individual
 * all-time links, and the scrolling legends ticker.
 * @module leaderboard/AllTimeRankingsView
 */

"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { Crown } from "lucide-react"
import type { Division, LeaderboardView } from "./leaderboardTypes"
import { LegendsListInfo } from "./LegendsListInfo"
import { fetchSchoolElite, type HsAllTimeSchool } from "../school-elite"
import { formatProgramMomentum } from "../program-momentum"
import { SchoolLogo } from "./SchoolLogo"
import { SchoolStateCode, splitSchoolState } from "./SchoolStateCode"
import { useSchoolLogo } from "./lib/school-art-settings"
import { schoolHref } from "./profile/rankingProfileHelpers"
import { NdtAllSeasonsRankings } from "./profile/NdtAllSeasonsDialog"
import { HsAllTimeTeamsRankings } from "./profile/ProfileHsAllTimeTeams"
import { hsAllTimeTeams, loadHsAllTimeTeams, type HsAllTimeEvent, type HsAllTimeTeam } from "./profile/hsAllTimeTeams"
import { useNdtHistory } from "./profile/ndtHistory"
import { seasonLabel } from "./profile/programStrength"
import { GoatLegendsBanner } from "./GoatLegendsBannerSlot"

/** The season dropdown value (and `?season=` URL value) for the all-time view. */
export const ALL_TIME_SEASON = "all-time"

/**
 * A school row's name: its wordmark, the state as a bare code right after it,
 * then the name without its "(ST)" tag. With no wordmark the code follows the
 * name instead. `logoKey` prefers the `@handle` when present, since it matches
 * logo map keys directly.
 */
function HsAllTimeSchoolName({ school, logoKey }: { school: string; logoKey: string }) {
  const hasLogo = Boolean(useSchoolLogo(logoKey))
  const { name, state } = splitSchoolState(school)
  const code = <SchoolStateCode state={state} />
  return (
    <>
      <SchoolLogo school={logoKey} className="h-6 w-auto max-w-[5rem] shrink-0 object-contain" />
      {hasLogo && code}
      <span className="truncate">{name}</span>
      {!hasLogo && code}
    </>
  )
}

/** The high school all-time event each high school division shows. */
export const HS_ALL_TIME_EVENT: Record<Exclude<Division, "NDT">, HsAllTimeEvent> = {
  VCX: "Policy",
  VLD: "Lincoln-Douglas",
  VPF: "Public Forum",
}

const TITLE_ID = "rankings-all-time-title"
/** Fills the page below the filter bar; the list scrolls inside it. */
const FULL_HEIGHT = "max-h-[calc(100dvh-10rem)] min-h-[24rem]"

function CollegeAllTime({ view }: { view: LeaderboardView }) {
  const history = useNdtHistory()
  if (!history) {
    return (
      <p id={TITLE_ID} className="px-4 py-6 text-center text-sm text-muted-foreground">
        Loading all-seasons NDT points...
      </p>
    )
  }
  return <NdtAllSeasonsRankings history={history} titleId={TITLE_ID} className={FULL_HEIGHT} tab={view} />
}

function HighSchoolAllTime({ event }: { event: HsAllTimeEvent }) {
  const bundled = useMemo(() => hsAllTimeTeams(), [])
  const [withCollege, setWithCollege] = useState<Record<HsAllTimeEvent, HsAllTimeTeam[]> | null>(null)
  useEffect(() => {
    let live = true
    loadHsAllTimeTeams()
      .then((loaded) => live && setWithCollege(loaded))
      .catch(() => {
        // The lists stay on national finishes alone.
      })
    return () => {
      live = false
    }
  }, [])
  return (
    <HsAllTimeTeamsRankings
      lists={withCollege ?? bundled}
      schoolKey={null}
      collegeLoaded={withCollege !== null}
      event={event}
      titleId={TITLE_ID}
      className={FULL_HEIGHT}
    />
  )
}

type HsGreatestSpan = "allTime" | "decade"

/**
 * One high school event's top programs (all-time or last decade), as the
 * server ranks them on the Top 20 chart response.
 * @param props.schools - The ranked programs; `undefined` while loading, `null` when unavailable.
 */
export function HsAllTimeSchoolsList({
  event,
  schools,
  span = "allTime",
  decadeFrom,
  onSpan,
  className = "",
}: {
  event: HsAllTimeEvent
  schools: HsAllTimeSchool[] | null | undefined
  span?: HsGreatestSpan
  decadeFrom?: number
  onSpan?: (span: HsGreatestSpan) => void
  className?: string
}) {
  const spanLabel = span === "decade" ? "last decade" : "all time"
  const titleSpan = span === "decade" ? "of the last decade" : "of all time"
  const fullTitle = `Greatest ${titleSpan} · high school ${event} schools`
  return (
    <div className={`flex flex-col ${className}`}>
      <div className="border-b px-4 py-3">
        <h2 id={TITLE_ID} className="flex items-center gap-2 text-base font-semibold">
          <Crown className="h-4 w-4 text-amber-500" aria-hidden />
          Greatest {titleSpan}
          <LegendsListInfo
            title={fullTitle}
            description={
              <>
                The top {event} programs of {spanLabel} by program points, the same rank and score as each school
                page&apos;s program strength
                {span === "decade" && decadeFrom ? ` from ${seasonLabel(decadeFrom)} on` : ""} and the Top 20 chart:
                Tournament of Champions finishes back to 1972 (champion 30, runner-up 18, semifinalist 12, top speaker
                10) and NDCA, Cal, Harvard, Glenbrooks and NSDA finishes scored alike, plus each season&apos;s two best
                top-100 entries and TOC qualifiers from 2015-16 on. Momentum (−9 to +9) compares a 3-year EMA of yearly
                strength share to all-time, 30-year and 10-year baselines.
              </>
            }
          />
        </h2>
        {onSpan && (
          <div role="tablist" aria-label="Span" className="mt-3 inline-flex rounded-md border p-0.5">
            {(
              [
                ["allTime", "All time"],
                ["decade", "Last decade"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={span === id}
                onClick={() => onSpan(id)}
                className={`rounded px-3 py-1 text-sm ${span === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {schools === undefined ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Loading {span === "decade" ? "last-decade" : "all-time"} schools...
          </p>
        ) : !schools?.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {span === "decade" ? "Last-decade" : "All-time"} school rankings are unavailable right now.
          </p>
        ) : (
          <ol aria-label={`Greatest ${event} schools of ${spanLabel}`} className="divide-y text-sm">
            {schools.map((row) => (
              <li key={row.handle ?? row.school} className="flex items-center gap-3 px-1.5 py-1.5">
                <span className="w-9 shrink-0 text-right font-semibold tabular-nums text-muted-foreground">{row.rank}</span>
                <Link
                  href={row.handle ? `/@${row.handle}` : schoolHref(row.school)}
                  className="inline-flex min-w-0 flex-1 items-center gap-1.5 font-medium text-foreground hover:underline underline-offset-4"
                >
                  <HsAllTimeSchoolName school={row.school} logoKey={row.handle ?? row.school} />
                </Link>
                {row.titles > 0 && (
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {row.titles} title{row.titles === 1 ? "" : "s"}
                  </span>
                )}
                {row.momentum && (
                  <span
                    className="shrink-0 text-xs tabular-nums text-muted-foreground"
                    title={`Momentum ${formatProgramMomentum(row.momentum.total)} (vs all-time ${formatProgramMomentum(row.momentum.vsAll)}, 30y ${formatProgramMomentum(row.momentum.vs30)}, 10y ${formatProgramMomentum(row.momentum.vs10)})`}
                    data-program-momentum
                  >
                    mom {formatProgramMomentum(row.momentum.total)}
                  </span>
                )}
                <span className="shrink-0 font-semibold tabular-nums text-foreground">{row.score} pts</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  )
}

function HighSchoolAllTimeSchools({ event }: { event: HsAllTimeEvent }) {
  const [span, setSpan] = useState<HsGreatestSpan>("allTime")
  const [state, setState] = useState<{
    event: HsAllTimeEvent
    allTime: HsAllTimeSchool[] | null
    decade: HsAllTimeSchool[] | null
    decadeFrom?: number
  }>()
  useEffect(() => {
    let live = true
    fetchSchoolElite(event).then(
      (body) =>
        live &&
        setState({
          event,
          allTime: body.allTime ?? null,
          decade: body.decade ?? null,
          decadeFrom: body.decadeFrom,
        }),
      () => live && setState({ event, allTime: null, decade: null }),
    )
    return () => {
      live = false
    }
  }, [event])
  const ready = state?.event === event ? state : undefined
  const schools = ready ? (span === "decade" ? ready.decade : ready.allTime) : undefined
  return (
    <HsAllTimeSchoolsList
      event={event}
      schools={schools}
      span={span}
      decadeFrom={ready?.decadeFrom}
      onSpan={setSpan}
      className={FULL_HEIGHT}
    />
  )
}

/**
 * The greatest of all time for the event tab showing, inline on the page.
 * @param props.division - The rankings division showing; picks the college list or the high school event.
 * @param props.view - Teams or Schools, from the page's toggle.
 */
export function AllTimeRankingsView({ division, view = "teams" }: { division: Division; view?: LeaderboardView }) {
  return (
    <div className="space-y-3">
      <GoatLegendsBanner />
      <section aria-labelledby={TITLE_ID} className="rounded-lg border bg-background">
        {division === "NDT" ? (
          <CollegeAllTime view={view} />
        ) : view === "schools" ? (
          <HighSchoolAllTimeSchools event={HS_ALL_TIME_EVENT[division]} />
        ) : (
          <HighSchoolAllTime event={HS_ALL_TIME_EVENT[division]} />
        )}
      </section>
    </div>
  )
}
