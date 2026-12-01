/**
 * @fileoverview Sortable Schools table: every school with ranked entries,
 * ranked by its balanced score, alongside its best rating and a balanced
 * score led by its top three entries.
 * @module leaderboard/SchoolRankingsTable
 */

"use client"

import Link from "next/link"
import { useMemo } from "react"
import { ChevronDown, ChevronUp, Info } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/primitives/tooltip"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/primitives/table"
import { cn } from "./ui/lib/utils"
import type { SchoolRanking, SchoolSortKey, SchoolSortState } from "./leaderboardTypes"
import { findNdtSchoolHistory, schoolHref } from "./profile/rankingProfileHelpers"
import { useNdtHistory } from "./profile/ndtHistory"
import { summarizeNdtHistory, type SchoolNdtSummary } from "./schoolRankingsSnapshot"
import { SchoolLogo } from "./SchoolLogo"
import { SchoolStateCode, splitSchoolState } from "./SchoolStateCode"
import { useSchoolLogo } from "./lib/school-art-settings"
import { LegendaryBadge, ROW_TIER_CLASS, rowTier, type RowTier } from "./rowTier"
import { LegendStatusBadge } from "./LegendStatusBadge"
import { RatingDigits } from "./RatingDigits"
import { TeamLabel } from "./team-label/TeamLabel"
import { teamDisplayParts } from "../index"
import { RANK_CHANGE_TOOLTIP, schoolRankChangeKey, type RankChanges } from "./rankChange"
import { RankChangeCell } from "./RankChangeCell"

/** One table column: which field it shows and how. */
interface Column {
  key: SchoolSortKey | "events" | "ndt"
  label: string
  /** Right-align and use tabular figures. */
  numeric?: boolean
  /** Explains how the value is computed. */
  tooltip?: string
  width: number
  render: (
    row: SchoolRanking,
    tier: RowTier,
    format: string | undefined,
    ndt: SchoolNdtSummary | undefined,
    rankChanges: RankChanges | undefined,
  ) => React.ReactNode
}

/**
 * The school column: its logo in place of the name, or the name while logos
 * are off or missing, then its state as a bare code ("TX").
 */
export function SchoolCell({ school }: { school: string }) {
  const logo = useSchoolLogo(school)
  const { name, state } = splitSchoolState(school)
  return (
    <Link href={schoolHref(school)} className="font-medium text-foreground hover:underline underline-offset-4 flex items-center gap-1.5">
      {logo ? <SchoolLogo school={school} className="h-4 w-auto" /> : name}
      <SchoolStateCode state={state} />
    </Link>
  )
}

const COLUMNS: Column[] = [
  {
    key: "rank",
    label: "#",
    numeric: true,
    width: 120,
    render: (r, tier, format) => (
      <>
        {tier === "legendary" && <LegendaryBadge format={format} />}
        <span className="ml-1 font-semibold">{r.rank}</span>
      </>
    ),
  },
  {
    key: "rankChange",
    label: "+/−",
    numeric: true,
    width: 80,
    tooltip: RANK_CHANGE_TOOLTIP,
    render: (r, _tier, _format, _ndt, changes) => <RankChangeCell change={changes?.get(schoolRankChangeKey(r))} />,
  },
  {
    key: "school",
    label: "School",
    width: 240,
    render: (r) => <SchoolCell school={r.school} />,
  },
  {
    key: "bestRating",
    label: "Best Rating",
    numeric: true,
    width: 120,
    tooltip: "Highest adjusted rating (Rating − 2 × Deviation) among the school's ranked entries.",
    render: (r) => (
      <span className="inline-flex flex-col items-end gap-0.5">
        <RatingDigits value={r.bestRating} />
        <LegendStatusBadge rating={r.bestRating} />
      </span>
    ),
  },
  {
    key: "bestEntry",
    label: "Top Entry",
    width: 220,
    render: (r) => (
      <span>
        <TeamLabel {...teamDisplayParts({ school: r.school, name: r.bestEntry })} title={`${r.school} · ${r.bestEntry}`} />{" "}
        <span className="text-xs text-muted-foreground/70">({r.bestEvent})</span>
      </span>
    ),
  },
  {
    key: "balancedScore",
    label: "Balanced",
    numeric: true,
    width: 120,
    tooltip:
      "1.1 × (0.7 × average of the top 3 entries + 0.3 × (½ Avg Rating + ½ depth)), where depth grows with team count and reaches 10 at 15 teams. Schools under 4 teams are diluted (×0.80 for 1 team up to ×1.00 for 4); capped at 10.0. Schools rank on it.",
    render: (r) => <RatingDigits value={r.balancedScore} />,
  },
  { key: "teams", label: "Teams", numeric: true, width: 90, render: (r) => r.teams },
  { key: "events", label: "Events", width: 160, render: (r) => r.events.join(", ") },
]

/** Top Entry without its "(event)" tag, for a table of one event. */
const BEST_ENTRY_NO_EVENT: Column = {
  key: "bestEntry",
  label: "Top Entry",
  width: 220,
  render: (r) => (
    <TeamLabel {...teamDisplayParts({ school: r.school, name: r.bestEntry })} title={`${r.school} · ${r.bestEntry}`} />
  ),
}

/** Shown only when some listed school has attended the National Debate Tournament. */
const NDT_COLUMN: Column = {
  key: "ndt",
  label: "NDT",
  width: 200,
  tooltip: "NDT championships, CEDA national championships and NDT elim qualifiers.",
  render: (_row, _tier, _format, ndt) => {
    if (!ndt) return null
    const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`
    const parts = [
      ndt.ndtTitles ? count(ndt.ndtTitles, "NDT title") : null,
      ndt.cedaTitles ? count(ndt.cedaTitles, "CEDA title") : null,
      count(ndt.elims, "elim"),
    ]
    return <span title={ndt.ndtSchool}>{parts.filter(Boolean).join(" · ")}</span>
  },
}

/** Props for the {@link SchoolRankingsTable} component. */
interface SchoolRankingsTableProps {
  /** Pre-sorted and pre-filtered rows to render. */
  rows: SchoolRanking[]
  /** How many top ranks are legendary, from the whole list ({@link legendaryCount}). */
  legendary: number
  /** Short format label for the legend badge ("PF"), or omitted when the list spans every format. */
  format?: string
  /** Current sort state. */
  sort: SchoolSortState
  /** Called when the user clicks a sortable column header. */
  onToggleSort: (key: SchoolSortKey) => void
  /**
   * Precomputed NDT summaries by school (from the snapshot). Without it the
   * table loads the NDT history and matches each row itself.
   */
  ndt?: Readonly<Record<string, SchoolNdtSummary>>
  /**
   * Places moved since last month (or last available), keyed by `schoolRankChangeKey`; the +/−
   * column shows only when this is given (an earlier saved ranking exists).
   */
  rankChanges?: RankChanges
  /** Replaces the +/− header's tooltip (naming the saved baseline in use). */
  rankChangeTooltip?: string
  /**
   * Show the NDT column (college). `false` hides it, as high school tables do;
   * left out, it shows whenever a listed school attended the NDT.
   */
  showNdt?: boolean
}

/**
 * Renders the Schools table. Every column but Events sorts; the rating
 * columns explain how they are computed. The top few schools are marked
 * legendary (see {@link legendaryCount}) and schools with a balanced score of 80+ get a gold border
 * (see {@link rowTier}). Scrolls horizontally on narrow screens.
 *
 * @param props - See {@link SchoolRankingsTableProps}.
 */
export function SchoolRankingsTable({
  rows,
  legendary,
  format,
  sort,
  onToggleSort,
  ndt,
  rankChanges,
  rankChangeTooltip,
  showNdt,
}: SchoolRankingsTableProps) {
  const ndtSchools = useNdtHistory(!ndt && showNdt !== false)
  const ndtByRow = useMemo(() => {
    const matched = new Map<string, SchoolNdtSummary>()
    if (ndt) {
      for (const row of rows) {
        const summary = ndt[row.school]
        if (summary) matched.set(row.school, summary)
      }
      return matched
    }
    if (!ndtSchools) return matched
    for (const row of rows) {
      const history = findNdtSchoolHistory(ndtSchools, row.school)
      if (history) matched.set(row.school, summarizeNdtHistory(history, row.school))
    }
    return matched
  }, [ndt, ndtSchools, rows])
  // One event across every row (a single division): the Events column and the Top Entry's event tag say nothing.
  const singleEvent = new Set(rows.flatMap((row) => row.events)).size <= 1
  const baseColumns = COLUMNS.filter(
    (col) => (rankChanges || col.key !== "rankChange") && !(singleEvent && col.key === "events"),
  ).map((col) => {
    if (col.key === "rankChange" && rankChangeTooltip) return { ...col, tooltip: rankChangeTooltip }
    if (col.key === "bestEntry" && singleEvent) return BEST_ENTRY_NO_EVENT
    return col
  })
  const columns = showNdt !== false && ndtByRow.size > 0 ? [...baseColumns, NDT_COLUMN] : baseColumns

  return (
    <div className="rounded-lg border bg-card shadow-sm overflow-x-auto">
      <Table
        className="table-fixed text-sm"
        style={{ width: columns.reduce((total, col) => total + col.width, 0) }}
      >
        <TableHeader className="bg-muted/50">
          <TableRow>
            {columns.map((col) => {
              const sortKey = col.key === "events" || col.key === "ndt" ? null : col.key
              const active = sortKey !== null && sort.key === sortKey
              return (
                <TableHead
                  key={col.key}
                  aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                  style={{ width: col.width }}
                  className={cn("overflow-hidden whitespace-nowrap px-2 py-1", col.numeric && "text-right")}
                >
                  <span className={cn("inline-flex max-w-full items-center gap-1", col.numeric && "flex-row-reverse")}>
                    {sortKey ? (
                      <button
                        type="button"
                        onClick={() => onToggleSort(sortKey)}
                        className={cn(
                          "inline-flex items-center gap-0.5 select-none hover:text-foreground",
                          active && "text-foreground",
                        )}
                      >
                        {col.label}
                        {active &&
                          (sort.dir === "desc" ? (
                            <ChevronDown className="h-3 w-3" />
                          ) : (
                            <ChevronUp className="h-3 w-3" />
                          ))}
                      </button>
                    ) : (
                      col.label
                    )}
                    {col.tooltip && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Info className="h-3 w-3 cursor-help opacity-60" aria-label={`About ${col.label}`} />
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs text-xs font-normal">{col.tooltip}</TooltipContent>
                      </Tooltip>
                    )}
                  </span>
                </TableHead>
              )
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const tier = rowTier(row.rank, row.balancedScore, legendary)
            return (
            <TableRow key={row.school} data-tier={tier ?? undefined} className={tier ? ROW_TIER_CLASS[tier] : undefined}>
              {columns.map((col) => (
                <TableCell
                  key={col.key}
                  className={cn(
                    "truncate whitespace-nowrap text-muted-foreground px-2 py-1",
                    col.numeric && "text-right tabular-nums",
                  )}
                  title={col.key === "school" ? row.school : col.key === "bestEntry" ? row.bestEntry : undefined}
                >
                  {col.render(row, tier, format, ndtByRow.get(row.school), rankChanges)}
                </TableCell>
              ))}
            </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
