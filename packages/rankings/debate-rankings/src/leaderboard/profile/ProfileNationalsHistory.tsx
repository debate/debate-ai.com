/**
 * @fileoverview National championships section of a high school's profile:
 * one compact list of the school's Tournament of Champions, NDCA national
 * championship, Barkley Forum, Cal Invitational (UC Berkeley), Harvard National,
 * Glenbrooks and NSDA National Tournament finishes, newest season first, each row tagged with its
 * tournament (and its event when the school has more than one). Each team's
 * (or LD debater's) name links to its `@handle` profile, the same way NDT and
 * CEDA history rows do. A short stat line counts TOC titles, runner-ups and
 * top speakers and NDCA titles, elim finishes and top speakers; zero counts
 * are left out. Speaker places below first aren't listed: they only score in
 * the all-seasons NDT points. Renders nothing for a school with neither record.
 *
 * When the school also has a program-strength chart, {@link ProfileSchoolStrength}
 * folds this list into the sidebar beside the chart; this card is only the
 * fallback for schools with nationals finishes but no strength series.
 * @module leaderboard/profile/ProfileNationalsHistory
 */

"use client"

import Link from "next/link"
import { useMemo } from "react"
import { Trophy } from "lucide-react"
import { isGlenbrooksTitle } from "../../sync/glenbrooks-champions"
import { isHarvardTitle } from "../../sync/harvard-champions"
import { isNsdaTitle } from "../../sync/nsda-champions"
import { Badge } from "../ui/primitives/badge"
import { Card, CardContent, CardHeader, CardTitle } from "../ui/primitives/card"
import { schoolNationals, type NationalsRow, type SchoolNationals } from "./nationalsHistory"
import { seasonLabel } from "./programStrength"
import { teamHref } from "./rankingProfileHelpers"

/** Short event names for the row tag. */
export const NATIONALS_EVENT_SHORT: Record<string, string> = {
  Policy: "Policy",
  "Lincoln-Douglas": "LD",
  "Public Forum": "PF",
  "Silver Public Forum": "Silver PF",
  "World Schools": "WS",
  "Extemporaneous Speaking": "Extemp",
  "Original Oratory": "OO",
  "Dramatic Interpretation": "DI",
  "Duo Interpretation": "Duo",
  "Humorous Interpretation": "HI",
  "Oral Interpretation": "OI",
  "Program Oral Interpretation": "POI",
  "Informative Speaking": "Info",
}

function placeVariant(place: string): "default" | "secondary" | "outline" {
  if (place === "Champion" || place === "Co-champion") return "default"
  if (place === "Top speaker") return "outline"
  return "secondary"
}

export const NATIONALS_TOURNAMENT_TAG: Record<NationalsRow["tournament"], string> = {
  TOC: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  NDCA: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  Barkley: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  Cal: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  Harvard: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  Glenbrooks: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  NSDA: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
}

/** "TOC, NDCA, Barkley, Cal, Harvard, Glenbrooks & NSDA nationals": always names all seven tournaments, whichever the school has finishes at. */
export const NATIONALS_SECTION_TITLE = "TOC, NDCA, Barkley, Cal, Harvard, Glenbrooks & NSDA nationals"

/** `1 TOC title`, `2 NDCA elim finishes`. */
function count(n: number, one: string, many: string): string | null {
  return n > 0 ? `${n} ${n === 1 ? one : many}` : null
}

/**
 * Compact title / runner-up / speaker counts for the school's nationals card
 * and the merged program-strength sidebar. Zero counts are left out.
 */
export function nationalsStatsLine(nationals: SchoolNationals): string | null {
  const { toc, ndca, barkley, cal, harvard, glenbrooks, nsda } = nationals
  const barkleyTitles = barkley.filter((r) => r.place === "Champion").length
  const calTitles = cal.filter((r) => r.place === "Champion").length
  const harvardTitles = harvard.filter(isHarvardTitle).length
  const glenbrooksTitles = glenbrooks.filter(isGlenbrooksTitle).length
  const nsdaTitles = nsda.filter(isNsdaTitle).length
  const stats = [
    count(toc?.titles ?? 0, "TOC title", "TOC titles"),
    count(toc?.runnerUps ?? 0, "TOC runner-up", "TOC runner-ups"),
    count(toc?.topSpeakers ?? 0, "TOC top speaker", "TOC top speakers"),
    count(ndca?.titles ?? 0, "NDCA title", "NDCA titles"),
    count(ndca?.elimFinishes ?? 0, "NDCA elim finish", "NDCA elim finishes"),
    count(ndca?.topSpeakers ?? 0, "NDCA top speaker", "NDCA top speakers"),
    count(barkleyTitles, "Barkley title", "Barkley titles"),
    count(calTitles, "Cal title", "Cal titles"),
    count(harvardTitles, "Harvard title", "Harvard titles"),
    count(glenbrooksTitles, "Glenbrooks title", "Glenbrooks titles"),
    count(nsdaTitles, "NSDA title", "NSDA titles"),
  ].filter((s): s is string => s !== null)
  return stats.length ? stats.join(" · ") : null
}

/**
 * One nationals finish row. When `showYear` is false (grouped under a season
 * heading), the season label is omitted.
 */
export function NationalsFinishRow({
  row,
  school,
  showEvent,
  showYear = true,
}: {
  row: NationalsRow
  school: string
  showEvent: boolean
  showYear?: boolean
}) {
  return (
    <li className="flex flex-wrap items-baseline gap-x-2">
      {showYear && (
        <span className="w-16 shrink-0 tabular-nums text-foreground">{seasonLabel(row.year)}</span>
      )}
      <span
        className={`rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide ${NATIONALS_TOURNAMENT_TAG[row.tournament]}`}
      >
        {row.tournament}
      </span>
      {showEvent && (
        <span className="text-xs text-muted-foreground">{NATIONALS_EVENT_SHORT[row.event] ?? row.event}</span>
      )}
      <Badge variant={placeVariant(row.place)} className="text-xs">
        {row.label}
      </Badge>
      {row.competitors.trim() ? (
        <Link
          href={teamHref({ school, name: row.competitors })}
          className="text-foreground hover:underline underline-offset-4"
        >
          {row.competitors}
        </Link>
      ) : null}
      {row.formerName && <span className="text-xs text-muted-foreground">as {row.formerName}</span>}
      {row.probable && (
        <span className="text-xs italic text-muted-foreground" title="Inferred from the source, not confirmed">
          probable
        </span>
      )}
    </li>
  )
}

/**
 * @param props.school - School name as the rankings spell it.
 */
export function ProfileNationalsHistory({ school }: { school: string }) {
  const nationals = useMemo(() => schoolNationals(school), [school])
  const { rows } = nationals

  if (rows.length === 0) return null

  const showEvent = new Set(rows.map((r) => r.event)).size > 1
  const stats = nationalsStatsLine(nationals)

  return (
    <Card className="mt-4">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Trophy className="h-4 w-4" aria-hidden />
          {NATIONALS_SECTION_TITLE}
        </CardTitle>
        {stats && <p className="text-sm tabular-nums text-foreground">{stats}</p>}
      </CardHeader>
      <CardContent>
        <ul className="space-y-0.5 text-sm">
          {rows.map((row, i) => (
            <NationalsFinishRow
              key={`${row.tournament}-${row.year}-${row.event}-${row.label}-${row.competitors}-${i}`}
              row={row}
              school={school}
              showEvent={showEvent}
            />
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
