/**
 * @fileoverview The ranked bars under a high school Top 20: one bar per
 * program, longest first, sized by the program points that picked and ordered
 * the twenty (the same score the bump chart numbers its chips by), with the
 * count of ranked results behind those points. High schools are named by their
 * wordmark followed by the bare two-letter state code ("TX"); a program with no
 * wordmark (or with school logos off in Settings) shows its name, then the code.
 * @module leaderboard/profile/EliteSchoolsBarChart
 */

"use client"

import Link from "next/link"
import { BarChart3 } from "lucide-react"
import type { EliteChartCopy } from "./NdtEliteSchoolsChart"
import type { EliteSchool, EliteSchoolsChart } from "./ndtEliteSchools"
import { getHighSchoolWordmark } from "../lib/schoolLogos"
import { useShowSchoolLogos } from "../lib/school-art-settings"
import { SchoolStateCode, splitSchoolState } from "../SchoolStateCode"
import { SchoolTypeMark } from "../SchoolTypeMark"

/**
 * A high school's wordmark (never a college logo of the same short name)
 * followed by its state code. Without a wordmark the name is printed instead,
 * with the code after it. The name stays in the page as screen-reader text
 * beside a wordmark.
 *
 * @param props.school - The school's name, with its `(ST)` tag when it has one.
 */
export function HighSchoolMark({ school }: { school: string }) {
  const showLogos = useShowSchoolLogos()
  const wordmark = showLogos ? getHighSchoolWordmark(school) : null
  const { name, state } = splitSchoolState(school)
  const code = (
    <>
      <SchoolStateCode state={state} />
      <SchoolTypeMark school={school} college={false} />
    </>
  )
  if (!wordmark || typeof wordmark === "function") {
    return (
      <>
        <span className="truncate font-medium">{name}</span>
        {code}
      </>
    )
  }
  const src = typeof wordmark === "string" ? wordmark : wordmark.src
  return (
    <>
      <img src={src} alt="" aria-hidden className="h-6 w-auto max-w-[8rem] shrink-0 object-contain object-left" />
      {code}
      <span className="sr-only">{name}</span>
    </>
  )
}

/** Ranked results a school has from `fromYear` on: the entries and finishes its season tooltips list. */
export function eliteResultCount(school: EliteSchool, fromYear: number): number {
  return school.seasons.reduce((sum, season) => sum + (season.year >= fromYear ? season.accomplishments.length : 0), 0)
}

/**
 * Ranked bars for a high school Top 20.
 *
 * @param props.chart - The schools, in rank order, with the years they cover.
 * @param props.copy - The chart's wording and links ({@link EliteChartCopy}).
 */
export function EliteSchoolsBarChart({
  chart,
  copy,
  className = "",
}: {
  chart: EliteSchoolsChart
  copy: EliteChartCopy
  className?: string
}) {
  if (!chart.schools.length) return null
  const from = chart.rankFromYear ?? chart.firstYear
  const top = Math.max(...chart.schools.map((school) => school.total), 1)
  const titleId = `${copy.id}-bars`
  return (
    <section aria-labelledby={titleId} className={`rounded-lg border p-3 sm:p-4 ${className}`}>
      <div className="mb-1 flex items-center gap-2">
        <BarChart3 className="h-4 w-4 text-amber-500" aria-hidden />
        <h2 id={titleId} className="text-base font-semibold">
          Program points of the top {chart.schools.length} {copy.rankOf}, {from}–{chart.lastYear}
        </h2>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        Program points over {from}–{chart.lastYear}, longest bar first, with the ranked results behind them.
      </p>
      <ol aria-label={`Top ${chart.schools.length} by program points`} className="space-y-1 text-sm">
        {chart.schools.map((school) => {
          const results = eliteResultCount(school, from)
          return (
            <li key={school.school} className="flex items-center gap-2">
              <span className="w-6 shrink-0 text-right font-semibold tabular-nums text-muted-foreground">
                {school.decadeRank}
              </span>
              <Link
                href={copy.href(school)}
                title={copy.name(school)}
                className="flex w-40 shrink-0 items-center gap-1.5 hover:underline underline-offset-4 sm:w-56"
              >
                <HighSchoolMark school={copy.name(school)} />
              </Link>
              <span className="h-4 min-w-0 flex-1" aria-hidden>
                <span
                  data-elite-bar=""
                  className="block h-full rounded-sm bg-primary/70"
                  style={{ width: `${Math.max((school.total / top) * 100, 1)}%` }}
                />
              </span>
              <span className="w-16 shrink-0 text-right font-semibold tabular-nums">{school.total} pts</span>
              <span className="hidden w-24 shrink-0 text-right text-xs tabular-nums text-muted-foreground sm:inline">
                {results} result{results === 1 ? "" : "s"}
              </span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
