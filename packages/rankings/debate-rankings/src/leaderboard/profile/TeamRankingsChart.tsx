/**
 * @fileoverview Team-page chart of ranking score and rank over the saved
 * weekly Elo snapshots (`leaderboard/eloHistory.ts`), plus the team's
 * current standing. Hovering a point shows that week's (or legacy month's)
 * score and rank. Missing or failed history still leaves the current point,
 * and a team with nothing finite to plot renders nothing so the page stays
 * intact.
 * @module leaderboard/profile/TeamRankingsChart
 */

"use client"

import { useMemo, useRef, useState } from "react"
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import { formatSiteRating, RATING_MAX } from "../../index"
import { eloPeriodLabel, eloPeriodOrder, isEloHistoryPeriod, type EloHistoryPoint } from "../eloHistory"
import { ChartContainer, type ChartConfig } from "../ui/charts/chart"

/** One plotted ranking period. */
export interface TeamRankingsChartPoint {
  /** `YYYY-Www` for a saved week, legacy `YYYY-MM`, or `current` for the live ranking. */
  period: string
  label: string
  rating: number
  rank: number
  current: boolean
}

/** `2026-11` → `Nov 2026`. Kept for callers that still label a legacy month. */
export function rankingMonthLabel(month: string): string {
  return eloPeriodLabel(month)
}

/**
 * Saved weeks (oldest first) plus the live ranking as the last point.
 * Legacy `YYYY-MM` rows still plot. Drops incomplete history rows so a bad
 * snapshot cannot crash the page.
 */
export function teamRankingsChartPoints(
  history: readonly EloHistoryPoint[] | undefined,
  current?: { rating: number; rank: number } | null,
): TeamRankingsChartPoint[] {
  const points: TeamRankingsChartPoint[] = []
  const rows = [...(history ?? [])].sort((a, b) =>
    eloPeriodOrder(typeof a?.month === "string" ? a.month : "").localeCompare(
      eloPeriodOrder(typeof b?.month === "string" ? b.month : ""),
    ),
  )
  for (const row of rows) {
    if (!row || typeof row.month !== "string" || !isEloHistoryPeriod(row.month)) continue
    if (!Number.isFinite(row.rating) || !Number.isFinite(row.rank)) continue
    points.push({
      period: row.month,
      label: eloPeriodLabel(row.month),
      rating: row.rating,
      rank: row.rank,
      current: false,
    })
  }
  if (current && Number.isFinite(current.rating) && Number.isFinite(current.rank)) {
    points.push({
      period: "current",
      label: "Current",
      rating: current.rating,
      rank: current.rank,
      current: true,
    })
  }
  return points
}

/**
 * Chart box height. A single live point stays a short strip so the team
 * header is not a large empty plot; a week-by-week line is still compact.
 */
export function teamRankingsChartHeightClass(pointCount: number, compact: boolean): string {
  if (pointCount <= 1) return compact ? "h-[40px]" : "h-[56px]"
  return compact ? "h-[72px]" : "h-[112px]"
}

const chartConfig = {
  rating: { label: "Score", color: "var(--primary)" },
  rank: { label: "Rank", color: "var(--muted-foreground)" },
} satisfies ChartConfig

function PointTooltip({ point }: { point: TeamRankingsChartPoint }) {
  return (
    <div className="w-max whitespace-nowrap rounded border bg-background px-2 py-1.5 text-xs shadow-sm" data-testid="team-rankings-tooltip">
      <p className="mb-1 font-medium">{point.label}</p>
      <p className="tabular-nums text-muted-foreground">Score {formatSiteRating(point.rating)}</p>
      <p className="tabular-nums text-muted-foreground">Rank #{point.rank}</p>
    </div>
  )
}

/** Keep the tooltip inside the chart: left of a right-edge point, otherwise to its right. */
function tooltipStyle(x: number, y: number, width: number) {
  const left = x > width * 0.62
  return {
    left: left ? x - 8 : x + 8,
    top: y,
    transform: left ? "translate(-100%, -50%)" : "translate(0, -50%)",
  }
}

function RankDot({
  cx,
  cy,
  index,
  payload,
  hovered,
  compact,
  onHover,
}: {
  cx?: number
  cy?: number
  index?: number
  payload?: TeamRankingsChartPoint
  hovered: { period: string; x: number; y: number } | null
  compact: boolean
  onHover: (next: { period: string; x: number; y: number }) => void
}) {
  if (cx === undefined || cy === undefined || !payload) return <g key={`empty-rank-${index}`} />
  const active = hovered?.period === payload.period || payload.current
  return (
    <g key={`rank-${payload.period}`}>
      <circle
        cx={cx}
        cy={cy}
        r={active ? (compact ? 3 : 4) : compact ? 2 : 2.5}
        fill={payload.current ? "var(--color-rank)" : "var(--background)"}
        stroke="var(--color-rank)"
        strokeWidth={1.25}
      />
      <circle
        cx={cx}
        cy={cy}
        r={8}
        fill="transparent"
        className="cursor-pointer"
        data-testid="team-rankings-rank-point"
        data-period={payload.period}
        onMouseEnter={() => onHover({ period: payload.period, x: cx, y: cy })}
        onClick={() => onHover({ period: payload.period, x: cx, y: cy })}
      />
    </g>
  )
}

/**
 * Ranking progress for one team in the selected division.
 *
 * @param props.history - Saved weeks from `/api/rankings/elo-history`, if any.
 * @param props.current - The team's live rating and rank in this division.
 * @param props.compact - Shorter chart with tighter padding, for the team
 *   page's stats header.
 */
export function TeamRankingsChart({
  history,
  current,
  compact = false,
}: {
  history: readonly EloHistoryPoint[] | undefined
  current?: { rating: number; rank: number } | null
  compact?: boolean
}) {
  const points = useMemo(() => teamRankingsChartPoints(history, current), [history, current])
  const wrapRef = useRef<HTMLDivElement>(null)
  const [hovered, setHovered] = useState<{ period: string; x: number; y: number } | null>(null)
  if (points.length === 0) return null

  const hoveredPoint = hovered ? (points.find((point) => point.period === hovered.period) ?? null) : null
  const ratings = points.map((point) => point.rating)
  const ranks = points.map((point) => point.rank)
  const min = Math.min(...ratings)
  const max = Math.max(...ratings)
  const minRank = Math.min(...ranks)
  const maxRank = Math.max(...ranks)
  // Site scores show one decimal (rating / 10). A tight domain repeats those
  // labels on a single-point or nearly flat line, so keep at least 8 rating
  // points of padding (0.8 on the displayed score).
  const pad = Math.max(8, (max - min) * 0.2)
  const rankPad = Math.max(1, Math.round((maxRank - minRank) * 0.2) || 1)
  const savedPoints = points.filter((point) => !point.current)
  const saved = savedPoints.length
  const single = points.length === 1
  const showRankSeries = points.length > 1
  const savedLabel =
    saved === 0
      ? "Current ranking"
      : savedPoints.every((point) => /^\d{4}-W\d{2}$/.test(point.period))
        ? saved === 1
          ? "1 saved week"
          : `${saved} saved weeks`
        : savedPoints.every((point) => /^\d{4}-\d{2}$/.test(point.period))
          ? saved === 1
            ? "1 saved month"
            : `${saved} saved months`
          : saved === 1
            ? "1 saved period"
            : `${saved} saved periods`
  const latest = points[points.length - 1]!
  const heightClass = teamRankingsChartHeightClass(points.length, compact)

  // One live point is a strip, not a plot. A chart beside the radar leaves a
  // tall empty column under a single dot.
  if (single) {
    return (
      <section
        aria-label="Ranking progress"
        className={compact ? "min-w-0 px-3 py-1.5" : "border-t px-4 py-2"}
        data-testid="team-rankings-chart"
        data-chart-size="single"
        data-point-count={1}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Ranking progress
          </h3>
          <span className="text-xs tabular-nums text-muted-foreground">
            Current ranking · {formatSiteRating(latest.rating)} · #{latest.rank}
          </span>
        </div>
      </section>
    )
  }

  return (
    <section
      aria-label="Ranking progress"
      className={compact ? "min-w-0 px-3 py-1" : "border-t px-4 py-2"}
      data-testid="team-rankings-chart"
      data-chart-size="history"
      data-point-count={points.length}
    >
      <div className={`${compact ? "mb-0" : "mb-1"} flex flex-wrap items-baseline justify-between gap-2`}>
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Ranking progress
        </h3>
        <span className="text-xs tabular-nums text-muted-foreground">
          {savedLabel}
        </span>
      </div>
      {showRankSeries && (
        <p className="mb-0.5 flex flex-wrap gap-x-3 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-primary" />
            Score
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-muted-foreground" />
            Rank
          </span>
        </p>
      )}
      <div
        ref={wrapRef}
        className="relative"
        onMouseLeave={() => setHovered(null)}
        onClick={(event) => {
          // A tap off the points closes the tooltip on touch screens, where there is no mouse leave.
          if (!(event.target as Element).classList?.contains("cursor-pointer")) setHovered(null)
        }}
      >
        <ChartContainer config={chartConfig} className={`aspect-auto w-full ${heightClass}`}>
          <LineChart
            data={points}
            margin={{
              top: compact ? 2 : 4,
              right: showRankSeries ? (compact ? 22 : 28) : 8,
              left: 0,
              bottom: single ? 0 : compact ? 0 : 2,
            }}
          >
            {!single && <CartesianGrid vertical={false} strokeDasharray="3 3" />}
            <XAxis
              dataKey="label"
              tick={single ? false : { fontSize: compact ? 9 : 10 }}
              tickLine={false}
              minTickGap={20}
              interval="preserveStartEnd"
              hide={single}
            />
            <YAxis
              yAxisId="rating"
              domain={[Math.max(0, min - pad), Math.min(RATING_MAX, max + pad)]}
              tick={single ? false : { fontSize: compact ? 9 : 10 }}
              tickCount={single ? 2 : 3}
              tickFormatter={(value: number) => formatSiteRating(value)}
              width={single ? 0 : 32}
              tickLine={false}
              axisLine={false}
              hide={single}
            />
            {showRankSeries && (
              <YAxis
                yAxisId="rank"
                orientation="right"
                reversed
                domain={[Math.max(1, minRank - rankPad), maxRank + rankPad]}
                tick={{ fontSize: compact ? 9 : 10 }}
                tickCount={3}
                tickFormatter={(value: number) => `#${Math.round(value)}`}
                width={compact ? 28 : 32}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
              />
            )}
            <Line
              yAxisId="rating"
              type="monotone"
              dataKey="rating"
              stroke="var(--color-rating)"
              strokeWidth={compact ? 1.5 : 2}
              isAnimationActive={false}
              activeDot={false}
              dot={(props: { cx?: number; cy?: number; index?: number; payload?: TeamRankingsChartPoint }) => {
                const { cx, cy, index, payload } = props
                if (cx === undefined || cy === undefined || !payload) return <g key={`empty-${index}`} />
                const active = hovered?.period === payload.period || payload.current
                return (
                  <g key={payload.period}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={active ? (compact ? 3.5 : 4.5) : compact ? 2.5 : 3}
                      fill={payload.current ? "var(--color-rating)" : "var(--background)"}
                      stroke="var(--color-rating)"
                      strokeWidth={1.5}
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={8}
                      fill="transparent"
                      className="cursor-pointer"
                      data-testid="team-rankings-point"
                      data-period={payload.period}
                      onMouseEnter={() => setHovered({ period: payload.period, x: cx, y: cy })}
                      onClick={() => setHovered({ period: payload.period, x: cx, y: cy })}
                    />
                  </g>
                )
              }}
            />
            {showRankSeries && (
              <Line
                yAxisId="rank"
                type="monotone"
                dataKey="rank"
                stroke="var(--color-rank)"
                strokeWidth={compact ? 1.25 : 1.5}
                strokeDasharray="4 3"
                isAnimationActive={false}
                activeDot={false}
                dot={(props: { cx?: number; cy?: number; index?: number; payload?: TeamRankingsChartPoint }) => (
                  <RankDot
                    {...props}
                    hovered={hovered}
                    compact={compact}
                    onHover={setHovered}
                  />
                )}
              />
            )}
          </LineChart>
        </ChartContainer>
        {hovered && hoveredPoint && (
          <div
            className="pointer-events-none absolute z-10 w-max"
            style={tooltipStyle(hovered.x, hovered.y, wrapRef.current?.clientWidth ?? 600)}
          >
            <PointTooltip point={hoveredPoint} />
          </div>
        )}
      </div>
    </section>
  )
}
