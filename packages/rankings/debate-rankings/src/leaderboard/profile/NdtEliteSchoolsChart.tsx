/**
 * @fileoverview The bump chart at the top of the Schools rankings page.
 * College Policy keeps a Top 20 of the last decade ({@link buildEliteSchools});
 * high school events use a Top 20 over the last twenty years
 * (`buildHsEliteSchools`). One line per school, ordered by those points
 * (#1 leads the ranking window), plotting where the school ranked among
 * every program season by season. Hovering a line (or its legend chip)
 * fades the others; hovering a season's point shows what the school did
 * that year. Clicking a chip pins that school.
 *
 * The chart itself ({@link EliteSchoolsBumpChart}) takes any
 * {@link EliteSchoolsChart} plus its wording, so the high school event tabs
 * draw their own Top 20 (`HsEliteSchoolsSection`) with it.
 * @module leaderboard/profile/NdtEliteSchoolsChart
 */

"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Trophy } from "lucide-react"
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import type { NdtSchoolHistory } from "../../sync/ndt-school-history"
import { fetchSchoolElite, HS_ELITE_COUNT, HS_ELITE_RANK_SEASONS, HS_ELITE_WINDOW } from "../../school-elite"
import { schoolSeasonKey, type SchoolSeasonEvent } from "../../school-seasons"
import { ChartContainer, type ChartConfig } from "../ui/charts/chart"
import { useSchoolLogo } from "../lib/school-art-settings"
import { useNdtHistory } from "./ndtHistory"
import { HighSchoolMark } from "./HighSchoolMark"
import { schoolHref } from "./rankingProfileHelpers"
import { ndtSchoolDisplayName } from "./ndtAllSeasons"
import {
  buildEliteSchools,
  ELITE_COUNT,
  ELITE_RANK_FLOOR,
  ELITE_RANK_SEASONS,
  ELITE_SEASONS,
  ELITE_WINDOW,
  eliteShortName,
  type EliteAccomplishment,
  type EliteSchool,
  type EliteSchoolsChart,
  type EliteSeason,
} from "./ndtEliteSchools"

/**
 * One distinct color per line, up to the high school Top 20, each readable on
 * light and dark backgrounds. The first ten are hues apart; the second ten are
 * darker shades of other hues and also draw dashed ({@link eliteDash}), so no
 * two lines rely on color alone.
 */
export const ELITE_COLORS = [
  "#7c3aed",
  "#ea580c",
  "#dc2626",
  "#16a34a",
  "#2563eb",
  "#ca8a04",
  "#0891b2",
  "#db2777",
  "#65a30d",
  "#0f766e",
  "#4b5563",
  "#92400e",
  "#1e40af",
  "#c026d3",
  "#047857",
  "#b45309",
  "#0369a1",
  "#4d7c0f",
  "#9f1239",
  "#5b21b6",
]

/** Line dash for the school at `index`: solid for the first ten, dashed for the rest. */
export function eliteDash(index: number): string | undefined {
  return index % ELITE_COLORS.length >= 10 ? "6 3" : undefined
}

/** A line's swatch: a filled dot for solid lines, a ring for dashed ones. */
function swatchStyle(index: number, color: string) {
  return eliteDash(index) ? { border: `2px solid ${color}` } : { background: color }
}

/** Where the y-axis starts counting rank rows individually: every rank up to the Top 20 is labelled. */
const FULL_TICKS_FROM = 11

const KIND_ICON: Record<EliteAccomplishment["kind"], string> = {
  title: "🏆",
  elim: "•",
  copeland: "🥇",
  bid: "•",
  speaker: "🎤",
  entry: "•",
}

/** The words around one elite bump chart. */
export interface EliteChartCopy {
  /** Id for the heading the section is labelled by. */
  id: string
  title: ReactNode
  intro: ReactNode
  /** Who a rank is among, e.g. `"NDT schools"`. */
  rankOf: string
  /** The season's own points, e.g. `"this NDT"`. */
  seasonLabel: string
  /** Seasons each rank sums. */
  window: number
  /** A season with nothing to list. */
  empty: string
  /** What a filled point marks, e.g. `"NDT titles"`. */
  titles: string
  /** High school charts mark each school with its wordmark and bare state code. */
  highSchool?: boolean
  /** Drops the heading and intro, leaving the school chips and the chart; `title` becomes the section's accessible name. */
  bare?: boolean
  /** Tailwind height classes for the chart itself, replacing the default. */
  chartHeight?: string
  name: (school: EliteSchool) => string
  href: (school: EliteSchool) => string
}

/** Tooltip width in px (`w-64`). */
const TOOLTIP_WIDTH = 256

interface HoverPoint {
  index: number
  year: number
  x: number
  y: number
}

/** Beside the point, on whichever side has room, kept inside the chart's width; above it in the lower half. */
function tooltipPosition(point: HoverPoint, width: number) {
  const beside = point.x > width / 2 ? point.x - TOOLTIP_WIDTH - 12 : point.x + 12
  const left = Math.max(0, Math.min(beside, width - TOOLTIP_WIDTH))
  return { left, top: point.y, transform: point.y > 180 ? "translateY(calc(-100% - 10px))" : "translateY(10px)" }
}

/**
 * A chip's school mark: the logo alone, or the short name when the school has
 * no logo or Settings has school logos off. The full name stays on the chip's
 * `aria-label` and `title`.
 */
export function EliteChipMark({ name }: { name: string }) {
  const logo = useSchoolLogo(name)
  if (!logo) return <span>{eliteShortName(name)}</span>
  if (typeof logo === "function") {
    const Logo = logo
    return <Logo aria-hidden className="h-4 w-auto shrink-0" />
  }
  return <img src={typeof logo === "string" ? logo : logo.src} alt="" aria-hidden className="h-4 w-auto shrink-0" />
}

function SeasonTooltip({
  school,
  season,
  color,
  index,
  copy,
}: {
  school: EliteSchool
  season: EliteSeason
  color: string
  index: number
  copy: EliteChartCopy
}) {
  const name = copy.name(school)
  return (
    <div className="w-64 rounded-md border bg-popover p-2.5 text-xs text-popover-foreground shadow-lg">
      <div className="mb-1 flex items-center gap-1.5 font-semibold">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={swatchStyle(index, color)} aria-hidden />
        <span className="truncate">{name}</span>
        <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">{season.year}</span>
      </div>
      <p className="mb-1.5 text-muted-foreground">
        #{season.rank} of {copy.rankOf} · {season.seasonPoints} pts {copy.seasonLabel}, {season.windowPoints} over{" "}
        {copy.window} seasons
      </p>
      {season.accomplishments.length ? (
        <ul className="space-y-0.5">
          {season.accomplishments.slice(0, 10).map((item, i) => (
            <li key={i} className={`flex gap-1.5 ${item.kind === "title" || item.kind === "copeland" ? "font-medium" : ""}`}>
              <span aria-hidden className="w-4 shrink-0 text-center">
                {KIND_ICON[item.kind]}
              </span>
              <span>{item.label}</span>
            </li>
          ))}
          {season.accomplishments.length > 10 && (
            <li className="pl-5 text-muted-foreground">+{season.accomplishments.length - 10} more</li>
          )}
        </ul>
      ) : (
        <p className="text-muted-foreground">{copy.empty}</p>
      )}
    </div>
  )
}

/** `2016–2025`: the decade the top schools are picked and ordered by. */
function decadeSpan(chart: EliteSchoolsChart, rankSeasons: number): string {
  const from = chart.rankFromYear ?? chart.lastYear - rankSeasons + 1
  return `${from}–${chart.lastYear}`
}

/** The NDT chart's wording. */
function ndtCopy(chart: EliteSchoolsChart): EliteChartCopy {
  return {
    id: "ndt-top-20-title",
    title: `Top ${ELITE_COUNT}: the top college programs of the last decade`,
    intro: (
      <>
        The twenty schools with the most NDT points over the last {ELITE_RANK_SEASONS} seasons (
        {decadeSpan(chart, ELITE_RANK_SEASONS)}), numbered by those points, charted over the last {ELITE_SEASONS}{" "}
        years: each season shows where the school ranked among every NDT school by its points over the last{" "}
        {ELITE_WINDOW} NDTs (elims, Copeland, first-round bids, speakers; pre-2000 at 0.6×). Hover a line to follow
        one school, or a point for what it did that year.
      </>
    ),
    rankOf: "NDT schools",
    seasonLabel: "this NDT",
    window: ELITE_WINDOW,
    empty: "No elims, bids or speaker awards at this NDT.",
    titles: "NDT titles",
    name: (school) => ndtSchoolDisplayName(school.school),
    href: (school) => schoolHref(ndtSchoolDisplayName(school.school)),
  }
}

/**
 * The NDT chart for a loaded history.
 *
 * @param props.history - The NDT school history.
 */
export function NdtEliteSchoolsChart({ history, className = "" }: { history: NdtSchoolHistory[]; className?: string }) {
  const chart = useMemo(() => buildEliteSchools(history), [history])
  const copy = useMemo(() => ndtCopy(chart), [chart])
  return <EliteSchoolsBumpChart chart={chart} copy={copy} className={className} />
}

/**
 * An elite bump chart: one line per school, its rank season by season.
 *
 * @param props.chart - The schools and their seasons.
 * @param props.copy - The chart's wording, names and links.
 */
export function EliteSchoolsBumpChart({
  chart,
  copy,
  className = "",
}: {
  chart: EliteSchoolsChart
  copy: EliteChartCopy
  className?: string
}) {
  const [hovered, setHovered] = useState<number | null>(null)
  const [pinned, setPinned] = useState<number | null>(null)
  const [point, setPoint] = useState<HoverPoint | null>(null)
  const focus = point?.index ?? hovered ?? pinned
  const wrapRef = useRef<HTMLDivElement>(null)

  const data = useMemo(
    () =>
      chart.schools[0]?.seasons.map((_, i) => {
        const row: Record<string, number> = { year: chart.schools[0].seasons[i].year }
        chart.schools.forEach((school, s) => {
          row[`s${s}`] = Math.min(school.seasons[i].rank, ELITE_RANK_FLOOR)
        })
        return row
      }) ?? [],
    [chart],
  )

  const config = useMemo(
    () =>
      Object.fromEntries(
        chart.schools.map((school, s) => [`s${s}`, { label: copy.name(school), color: ELITE_COLORS[s % ELITE_COLORS.length] }]),
      ) satisfies ChartConfig,
    [chart, copy],
  )

  if (!chart.schools.length) return null

  const many = chart.schools.length >= FULL_TICKS_FROM
  const ticks = many
    ? [...Array.from({ length: chart.schools.length }, (_, i) => i + 1), ELITE_RANK_FLOOR]
    : [1, 5, 10, 15, 20, ELITE_RANK_FLOOR]
  const pointSchool = point ? chart.schools[point.index] : null
  const pointSeason = pointSchool?.seasons.find((season) => season.year === point!.year)

  return (
    <section
      aria-labelledby={copy.bare ? undefined : copy.id}
      aria-label={copy.bare && typeof copy.title === "string" ? copy.title : undefined}
      className={`rounded-lg border p-3 sm:p-4 ${className}`}
    >
      {!copy.bare && (
        <>
          <div className="mb-1 flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-500" aria-hidden />
            <h2 id={copy.id} className="text-base font-semibold">
              {copy.title}
            </h2>
          </div>
          <p className="mb-3 text-xs text-muted-foreground">{copy.intro}</p>
        </>
      )}

      <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label={`Top ${chart.schools.length} schools`}>
        {chart.schools.map((school, s) => {
          const active = focus === s
          const name = copy.name(school)
          return (
            <button
              key={school.school}
              type="button"
              aria-label={`${school.decadeRank}. ${name}`}
              title={name}
              aria-pressed={pinned === s}
              onMouseEnter={() => setHovered(s)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(s)}
              onBlur={() => setHovered(null)}
              onClick={() => setPinned(pinned === s ? null : s)}
              className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs transition-opacity ${
                focus !== null && !active ? "opacity-40" : ""
              } ${pinned === s ? "bg-muted font-medium" : ""}`}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={swatchStyle(s, ELITE_COLORS[s % ELITE_COLORS.length]!)}
                aria-hidden
              />
              <span className="tabular-nums text-muted-foreground">{school.decadeRank}</span>
              {copy.highSchool ? <HighSchoolMark school={name} /> : <EliteChipMark name={name} />}
            </button>
          )
        })}
      </div>

      <div
        ref={wrapRef}
        className="relative"
        onMouseLeave={() => {
          setPoint(null)
          setHovered(null)
        }}
        onClick={(event) => {
          // A tap off the points closes the tooltip on touch screens, where there is no mouse leave.
          if (!(event.target as Element).classList?.contains("cursor-pointer")) setPoint(null)
        }}
      >
        <ChartContainer config={config} className={`aspect-auto w-full [&_*:focus:not(:focus-visible)]:outline-none ${
            copy.chartHeight ?? (many ? "h-[460px] sm:h-[520px]" : "h-[320px] sm:h-[380px]")
          }`}>
          <LineChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis dataKey="year" tick={{ fontSize: 10 }} tickLine={false} minTickGap={20} />
            <YAxis
              reversed
              domain={[1, ELITE_RANK_FLOOR]}
              ticks={ticks}
              interval={0}
              allowDecimals={false}
              tick={{ fontSize: 10 }}
              tickFormatter={(rank: number) => (rank === ELITE_RANK_FLOOR ? `${rank}+` : `#${rank}`)}
              width={34}
              tickLine={false}
              axisLine={false}
            />
            {chart.schools.map((school, s) => {
              const dim = focus !== null && focus !== s
              const color = ELITE_COLORS[s % ELITE_COLORS.length]!
              return (
                <Line
                  key={school.school}
                  dataKey={`s${s}`}
                  name={copy.name(school)}
                  type="monotone"
                  stroke={color}
                  strokeWidth={focus === s ? 3 : 1.75}
                  strokeDasharray={eliteDash(s)}
                  strokeOpacity={dim ? 0.12 : 1}
                  isAnimationActive={false}
                  activeDot={false}
                  onMouseEnter={() => setHovered(s)}
                  dot={(props: { cx?: number; cy?: number; index?: number; payload?: { year: number } }) => {
                    const { cx, cy, index, payload } = props
                    if (cx === undefined || cy === undefined || !payload) return <g key={`${s}-${index}`} />
                    const isPoint = point?.index === s && point.year === payload.year
                    const title = school.seasons[index ?? 0]?.accomplishments.some((a) => a.kind === "title")
                    return (
                      <g key={`${s}-${index}`}>
                        {(focus === s || title) && (
                          <circle
                            cx={cx}
                            cy={cy}
                            r={isPoint ? 5 : title ? 3.5 : 2.5}
                            fill={title ? color : "var(--background)"}
                            stroke={color}
                            strokeWidth={1.5}
                            opacity={dim ? 0.15 : 1}
                          />
                        )}
                        {!dim && (
                          <circle
                            cx={cx}
                            cy={cy}
                            r={7}
                            fill="transparent"
                            className="cursor-pointer"
                            onMouseEnter={() => setPoint({ index: s, year: payload.year, x: cx, y: cy })}
                            onClick={() => setPoint({ index: s, year: payload.year, x: cx, y: cy })}
                          />
                        )}
                      </g>
                    )
                  }}
                />
              )
            })}
          </LineChart>
        </ChartContainer>
        {point && pointSchool && pointSeason && (
          <div
            className="pointer-events-none absolute z-10"
            style={tooltipPosition(point, wrapRef.current?.clientWidth ?? 600)}
          >
            <SeasonTooltip
              school={pointSchool}
              season={pointSeason}
              color={ELITE_COLORS[point.index % ELITE_COLORS.length]!}
              index={point.index}
              copy={copy}
            />
          </div>
        )}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Filled points are {copy.titles}. Ranks {ELITE_RANK_FLOOR} and lower sit on the bottom line.{" "}
        {focus !== null && (
          <Link href={copy.href(chart.schools[focus])} className="underline">
            Open {copy.name(chart.schools[focus])}
          </Link>
        )}
      </p>
    </section>
  )
}

/** The chart as a section of the Schools rankings page. Loads the NDT history itself. */
export function NdtEliteSchoolsSection({ className = "" }: { className?: string }) {
  const history = useNdtHistory()
  if (!history) {
    return (
      <p className={`rounded-lg border px-4 py-6 text-center text-sm text-muted-foreground ${className}`}>
        Loading the top {ELITE_COUNT} chart...
      </p>
    )
  }
  return <NdtEliteSchoolsChart history={history} className={className} />
}

/** The high school charts' wording, per event. */
const HS_EVENT_NAMES: Record<SchoolSeasonEvent, string> = {
  Policy: "Policy",
  "Lincoln-Douglas": "LD",
  "Public Forum": "PF",
}

/** Two-thirds of the default full Top 20 height (460px, 520px from `sm`). */
const HS_POLICY_CHART_HEIGHT = "h-[307px] sm:h-[347px]"

function hsCopy(event: SchoolSeasonEvent, chart: EliteSchoolsChart): EliteChartCopy {
  const label = HS_EVENT_NAMES[event]
  return {
    id: `hs-top-${HS_ELITE_COUNT}-${schoolSeasonKey(event)}-title`,
    title: `Top ${HS_ELITE_COUNT}: the top high school ${label} programs of the last ${HS_ELITE_RANK_SEASONS} years`,
    intro: (
      <>
        The {HS_ELITE_COUNT} high schools with the most {label} program points over the last {HS_ELITE_RANK_SEASONS}{" "}
        seasons ({decadeSpan(chart, HS_ELITE_RANK_SEASONS)}), numbered by those points, charted from {chart.firstYear}:
        each season shows where the school ranked among every {label} program by its points over the last{" "}
        {HS_ELITE_WINDOW} seasons — Tournament of Champions finishes (champion 30, runner-up 18, top speaker 10), plus
        each season&apos;s two best top-100 entries and TOC qualifiers from 2015-16 on. Hover a line to follow one
        school, or a point for what it did that year.
      </>
    ),
    rankOf: `${label} programs`,
    seasonLabel: "this season",
    window: HS_ELITE_WINDOW,
    empty: `No TOC finishes or top-100 ${label} entries this season.`,
    titles: `TOC ${label} titles`,
    highSchool: true,
    ...(event === "Policy" && { bare: true, chartHeight: HS_POLICY_CHART_HEIGHT }),
    name: (school) => school.school,
    href: (school) => (school.handle ? `/@${school.handle}` : schoolHref(school.school)),
  }
}

/**
 * One high school event's Top 20, as a section of the Schools rankings
 * page. Loads the chart from the server ({@link fetchSchoolElite}).
 *
 * @param props.event - Policy, Lincoln-Douglas or Public Forum.
 */
export function HsEliteSchoolsSection({ event, className = "" }: { event: SchoolSeasonEvent; className?: string }) {
  const [state, setState] = useState<{ event: SchoolSeasonEvent; chart: EliteSchoolsChart | null; error?: boolean }>()
  useEffect(() => {
    let live = true
    fetchSchoolElite(event).then(
      (chart) => live && setState({ event, chart }),
      () => live && setState({ event, chart: null, error: true }),
    )
    return () => {
      live = false
    }
  }, [event])
  const chart = state?.event === event ? state.chart : undefined
  const copy = useMemo(() => (chart ? hsCopy(event, chart) : null), [event, chart])
  if (state?.event === event && state.error) return null
  if (!chart || !copy) {
    return (
      <p className={`rounded-lg border px-4 py-6 text-center text-sm text-muted-foreground ${className}`}>
        Loading the top {HS_ELITE_COUNT} chart...
      </p>
    )
  }
  return (
    <div className={`space-y-4 ${className}`}>
      <EliteSchoolsBumpChart key={event} chart={chart} copy={copy} />
    </div>
  )
}
