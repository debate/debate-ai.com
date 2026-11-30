/**
 * @fileoverview The Parli "Top 20" bump chart at the top of the Parli tab's
 * Schools view: the twenty high schools with the most parliamentary program
 * points over the last ten seasons the National Parliamentary Debate League has
 * published ({@link buildNpdlEliteSchools}), drawn with the same
 * {@link EliteSchoolsBumpChart} the high school events use.
 * @module leaderboard/profile/ParliEliteSchoolsChart
 */

"use client"

import { useEffect, useMemo, useState } from "react"
import {
  NPDL_ELITE_COUNT,
  NPDL_ELITE_PATH,
  NPDL_ELITE_RANK_SEASONS,
  NPDL_ELITE_WINDOW,
  type NpdlEliteResponse,
} from "../../sync/npdl-elite"
import { EliteSchoolsBumpChart, type EliteChartCopy } from "./NdtEliteSchoolsChart"
import { EliteSchoolsBarChart } from "./EliteSchoolsBarChart"
import { schoolHref } from "./rankingProfileHelpers"

const TITLE_ID = "parli-top-20-title"

/** `"2017-18"` from the season the chart starts in (a season end year). */
function seasonLabel(endYear: number): string {
  return `${endYear - 1}-${String(endYear).slice(2)}`
}

/**
 * The chart's wording, from the seasons it covers.
 *
 * @param chart - The loaded chart.
 */
export function parliEliteCopy(chart: Pick<NpdlEliteResponse, "firstYear" | "lastYear" | "schools">): EliteChartCopy {
  const seasons = chart.lastYear - chart.firstYear + 1
  return {
    id: TITLE_ID,
    title: `Top ${NPDL_ELITE_COUNT}: the top high school parliamentary programs of the last ${seasons} seasons`,
    intro: (
      <>
        The {NPDL_ELITE_COUNT} high schools with the most parliamentary program points over the last{" "}
        {NPDL_ELITE_RANK_SEASONS} seasons the National Parliamentary Debate League has published (
        {seasonLabel(chart.firstYear)} to {seasonLabel(chart.lastYear)}; {seasons} so far, since the league&apos;s
        ranks begin in 2017-18), numbered by those points. Each season a school&apos;s two best teams in the
        league&apos;s top 100 earn (101 - rank) / 20 points, so #1 is 5 and #100 is 0.05, the same as the high school
        events&apos; program points; the league publishes no national finishes, so those are not scored. Each season
        shows where the school ranked among every parliamentary school by its points over the last{" "}
        {NPDL_ELITE_WINDOW} seasons. Hover a line to follow one school, or a point for what it did that year.
      </>
    ),
    rankOf: "parliamentary schools",
    seasonLabel: "this season",
    window: NPDL_ELITE_WINDOW,
    empty: "No top-100 parliamentary teams this season.",
    titles: "seasons with the #1 team",
    highSchool: true,
    name: (school) => school.school,
    href: (school) => schoolHref(school.school),
  }
}

type LoadState = { status: "loading" } | { status: "error" } | { status: "ready"; chart: NpdlEliteResponse }

/**
 * The Parli Top 20 as a section of the Schools view. Loads the chart from
 * {@link NPDL_ELITE_PATH}; renders nothing when it is unavailable.
 */
export function ParliEliteSchoolsSection({ className = "" }: { className?: string }) {
  const [state, setState] = useState<LoadState>({ status: "loading" })
  useEffect(() => {
    let live = true
    fetch(NPDL_ELITE_PATH)
      .then((res) => (res.ok ? (res.json() as Promise<NpdlEliteResponse>) : null))
      .then((chart) => {
        if (!live) return
        setState(chart && Array.isArray(chart.schools) && chart.schools.length ? { status: "ready", chart } : { status: "error" })
      })
      .catch(() => live && setState({ status: "error" }))
    return () => {
      live = false
    }
  }, [])
  const copy = useMemo(() => (state.status === "ready" ? parliEliteCopy(state.chart) : null), [state])
  if (state.status === "error") return null
  if (state.status === "loading" || !copy) {
    return (
      <p className={`rounded-lg border px-4 py-6 text-center text-sm text-muted-foreground ${className}`}>
        Loading the parliamentary top {NPDL_ELITE_COUNT} chart...
      </p>
    )
  }
  return (
    <div className={`space-y-4 ${className}`}>
      <EliteSchoolsBumpChart chart={state.chart} copy={copy} />
      <EliteSchoolsBarChart chart={state.chart} copy={copy} />
    </div>
  )
}
