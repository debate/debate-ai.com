/**
 * @fileoverview Program strength section of a high school's profile, the
 * high school counterpart of {@link ProfileProgramStrength}: a stacked bar
 * chart of the school's score for every season from its first TOC, NDCA, Cal,
 * Glenbrooks or NSDA finish (or
 * 2015-16, when ranked seasons begin) to now (by event), and
 * one sidebar list that merges national championship finishes (TOC, NDCA,
 * Barkley, Cal, Harvard, Glenbrooks, NSDA) with the best one or two ranked entries per event
 * behind each season's score. Finished seasons come from
 * `/api/rankings/school-seasons`; the current one
 * from the rankings the page has loaded. Scoring is
 * {@link HS_STRENGTH_WEIGHTS}, printed under the chart. Renders the standalone
 * nationals card when the school has championship finishes but no strength
 * series; otherwise nothing.
 * @module leaderboard/profile/ProfileSchoolStrength
 */

"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { ListOrdered, Trophy, X } from "lucide-react"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import {
  HS_STRENGTH_WEIGHTS,
  SCHOOL_SEASON_FIRST_YEAR,
  SCHOOL_SEASON_FORMATS,
  SCHOOL_SEASON_TEAMS_PER_EVENT,
  SCHOOL_STRENGTH_COMPONENTS,
  currentRankingSeasonYear,
  fetchSchoolSeasons,
  formatSiteRating,
  schoolSeasonScores,
  schoolSeasonsFromEntries,
  type SchoolSeasonEvent,
  type SchoolSeasonsResult,
  type SchoolStrengthRank,
  type SchoolStrengthSeason,
} from "../../index"
import { findHsProgramRecord } from "../../sync/hs-program-records"
import { Button } from "../ui/primitives/button"
import { Card, CardContent, CardHeader } from "../ui/primitives/card"
import { ChartContainer, ChartTooltip, type ChartConfig } from "../ui/charts/chart"
import { StatTile } from "./StatTile"
import { CaselistSyncButton, type CaselistSyncTarget } from "./CaselistSyncButton"
import { seasonLabel } from "./programStrength"
import { highSchoolHonors, honorHint } from "./schoolHonors"
import { schoolNationals, type NationalsRow } from "./nationalsHistory"
import {
  NationalsFinishRow,
  ProfileNationalsHistory,
  nationalsStatsLine,
} from "./ProfileNationalsHistory"
import {
  SchoolStrengthRankDialog,
  type SchoolStrengthSpan,
  type SchoolStrengthSpanId,
} from "./SchoolStrengthRankDialog"
import { teamHref, type ProfileEntry } from "./rankingProfileHelpers"

const DEBATE_EVENTS = new Set<string>(SCHOOL_SEASON_FORMATS.map((f) => f.event))

const EVENT_KEYS = { Policy: "policy", "Lincoln-Douglas": "ld", "Public Forum": "pf" } as const
const EVENT_SHORT = { Policy: "Policy", "Lincoln-Douglas": "LD", "Public Forum": "PF" } as const

const chartConfig = {
  policy: { label: "Policy", color: "var(--chart-1)" },
  ld: { label: "Lincoln-Douglas", color: "var(--chart-3)" },
  pf: { label: "Public Forum", color: "var(--chart-5)" },
} satisfies ChartConfig

/** Finished seasons from the server; `null` while loading. `failed` when they could not be loaded. */
function usePastSeasons(school: string): (SchoolSeasonsResult & { failed: boolean }) | null {
  const [state, setState] = useState<(SchoolSeasonsResult & { failed: boolean }) | null>(null)
  useEffect(() => {
    let cancelled = false
    setState(null)
    fetchSchoolSeasons(school)
      .then((result) => !cancelled && setState({ ...result, failed: false }))
      .catch(() => !cancelled && setState({ seasons: [], ranks: null, pending: 0, failed: true }))
    return () => {
      cancelled = true
    }
  }, [school])
  return state
}

function SeasonTooltip({ season }: { season: SchoolStrengthSeason }) {
  const parts = SCHOOL_STRENGTH_COMPONENTS.filter(({ key }) => season.parts[key] > 0)
  return (
    <div className="grid min-w-[11rem] gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <div className="font-medium text-foreground">
        {seasonLabel(season.year)} · <span className="tabular-nums">{season.total} pts</span>
      </div>
      {parts.length === 0 && <div className="text-muted-foreground">No ranked entries</div>}
      {parts.map(({ key, label }) => (
        <div key={key} className="flex justify-between gap-3 text-muted-foreground">
          <span>{label}</span>
          <span className="tabular-nums text-foreground">{season.parts[key]}</span>
        </div>
      ))}
      {season.seasons.map(({ event, teams }) => (
        <div key={event} className="text-muted-foreground">
          {EVENT_SHORT[event]}:{" "}
          {teams
            .map((team) =>
              typeof team.rating === "number"
                ? `#${team.rank} ${team.name} (${formatSiteRating(team.rating)})`
                : `#${team.rank} ${team.name}`,
            )
            .join(", ")}
        </div>
      ))}
    </div>
  )
}

/**
 * One listed entry, linked to its team page: the ranked team's profile when
 * it is in the current rankings, else its past-season profile
 * (`PastHighSchoolTeamProfile`), which every listed season's entry has.
 */
function TeamEntry({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-foreground hover:underline underline-offset-4">
      {children}
    </Link>
  )
}

/** One year in the merged sidebar: championships and/or best ranked entries. */
interface HistoryYear {
  year: number
  season: SchoolStrengthSeason | null
  nationals: NationalsRow[]
}

/** Seasons the strength series already surfaces (ranked entries or points). */
function strengthHistorySeasons(series: readonly SchoolStrengthSeason[]): SchoolStrengthSeason[] {
  return series.filter((season) => season.seasons.length || season.total > 0).reverse()
}

/**
 * Newest-first years that have championship finishes and/or best ranked
 * entries — the union of the strength series and the nationals list.
 */
function mergeHistoryYears(
  series: readonly SchoolStrengthSeason[],
  nationals: readonly NationalsRow[],
): HistoryYear[] {
  const byYear = new Map<number, HistoryYear>()
  for (const season of strengthHistorySeasons(series)) {
    byYear.set(season.year, { year: season.year, season, nationals: [] })
  }
  for (const row of nationals) {
    const existing = byYear.get(row.year)
    if (existing) existing.nationals.push(row)
    else byYear.set(row.year, { year: row.year, season: null, nationals: [row] })
  }
  return [...byYear.values()].sort((a, b) => b.year - a.year)
}

/**
 * Championships (TOC, NDCA, Barkley, Cal, Harvard, Glenbrooks, NSDA) and best ranked entries
 * in one scrollable list beside the chart. Years with only nationals finishes
 * (before ranked seasons, or with no Elo top-100) still appear.
 */
function SeasonHistoryList({
  years,
  school,
  nationalsSummary,
  showNationalsEvent,
  className = "",
}: {
  years: readonly HistoryYear[]
  school: string
  nationalsSummary: string | null
  showNationalsEvent: boolean
  className?: string
}) {
  const pastTeams = pastSeasonTargets(
    years.flatMap((y) => (y.season ? [y.season] : [])),
    school,
  )
  return (
    <section className={`min-w-0 ${className}`} data-testid="school-strength-history">
      <h3 className="mb-1 text-sm font-medium text-muted-foreground">Championships &amp; best ranked entries</h3>
      {nationalsSummary && <p className="mb-1.5 text-xs tabular-nums text-muted-foreground">{nationalsSummary}</p>}
      <ul
        className="max-h-72 space-y-1.5 overflow-y-auto pr-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:max-h-64"
        tabIndex={0}
        aria-label="Championships and best ranked entries by season"
      >
        {years.map((year) => (
          <li key={year.year} className="flex gap-3">
            <span className="w-16 shrink-0 tabular-nums text-muted-foreground">{seasonLabel(year.year)}</span>
            <div className="min-w-0 flex-1 space-y-0.5">
              {year.nationals.length > 0 && (
                <ul className="space-y-0.5">
                  {year.nationals.map((row, i) => (
                    <NationalsFinishRow
                      key={`${row.tournament}-${row.year}-${row.event}-${row.label}-${row.competitors}-${i}`}
                      row={row}
                      school={school}
                      showEvent={showNationalsEvent}
                      showYear={false}
                    />
                  ))}
                </ul>
              )}
              {year.season && year.season.seasons.length === 0 && year.nationals.length === 0 && (
                <div className="text-muted-foreground">
                  {year.season.parts.toc + year.season.parts.nationals > 0
                    ? "National finishes only (no rankings this season)"
                    : "No ranked entries"}
                </div>
              )}
              {year.season?.seasons.map(({ event, teams }) => (
                <div key={event} className="flex flex-wrap items-baseline gap-x-3">
                  <span className="w-12 shrink-0 text-xs text-muted-foreground">{EVENT_SHORT[event]}</span>
                  {teams.map((team) => (
                    <TeamEntry key={`${team.rank}-${team.name}`} href={teamHref({ school, name: team.name })}>
                      <span className="tabular-nums font-medium">#{team.rank}</span> {team.name}
                    </TeamEntry>
                  ))}
                </div>
              ))}
              {!year.season && year.nationals.length === 0 && (
                <div className="text-muted-foreground">No ranked entries</div>
              )}
            </div>
            {year.season && (
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{year.season.total} pts</span>
            )}
          </li>
        ))}
      </ul>
      <CaselistSyncButton
        targets={pastTeams}
        label={`Sync ${pastTeams.length} past team${pastTeams.length === 1 ? "" : "s"} from openCaselist`}
        className="mt-3"
      />
    </section>
  )
}

/** The listed teams of finished seasons, as caselist sync targets (one per team, every season of it is searched). */
function pastSeasonTargets(
  seasons: readonly Pick<SchoolStrengthSeason, "year" | "seasons">[],
  school: string,
): CaselistSyncTarget[] {
  const current = currentRankingSeasonYear()
  const targets = new Map<string, CaselistSyncTarget>()
  for (const season of seasons) {
    if (season.year >= current) continue
    for (const { event, teams } of season.seasons) {
      const format = SCHOOL_SEASON_FORMATS.find((f) => f.event === event)
      if (!format) continue
      for (const team of teams) {
        targets.set(`${format.datasetId}|${team.name}`, { dataset: format.datasetId, school, team: team.name })
      }
    }
  }
  return [...targets.values()]
}

/** The formula, as printed under the chart. */
function StrengthFormula() {
  const w = HS_STRENGTH_WEIGHTS
  return (
    <details className="mt-3 text-xs text-muted-foreground">
      <summary className="cursor-pointer text-sm text-foreground">How the score works</summary>
      <p className="mt-2">
        A season&apos;s score adds up, in Policy, Lincoln-Douglas and Public Forum, the school&apos;s best{" "}
        {SCHOOL_SEASON_TEAMS_PER_EVENT} entries in each event and its national championship results:
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        <li>
          Each counted entry in that season&apos;s Elo top 100: (101 − rank) ÷ {w.rankingDivisor}, so #1 is 5
          and #100 is 0.05
        </li>
        <li>
          Each counted entry that qualified for the TOC ({w.qualifyingBids}+ bids): {w.tocQualified}
        </li>
        <li>
          TOC finishes: champion {w.toc.Champion}, runner-up {w.toc["Runner-up"]}, semifinalist{" "}
          {w.toc.Semifinalist}, top speaker {w.toc["Top speaker"]}
        </li>
        <li>NDCA, Cal Invitational, Harvard, Glenbrooks and NSDA finishes score the same, a finalist as a runner-up</li>
      </ul>
      <p className="mt-2">
        Ranks are among every entry rated that season ({seasonLabel(SCHOOL_SEASON_FIRST_YEAR)} on), so
        earlier seasons, back to the school&apos;s first national finish, score those results only. The current season counts
        the rankings so far.
      </p>
      <p className="mt-2">
        The all-time rank is the school&apos;s place on the Greatest of all time list for the event, the same points over every
        finished season among every program with a TOC, NDCA, Cal, Harvard, Glenbrooks or NSDA finish or a ranked entry; the last decade
        ranks those points over its seasons alone.
      </p>
    </details>
  )
}

/** The strength series and honors for a school, once its past seasons have loaded; `null` view until then or when there is nothing to chart. */
function useSchoolStrengthView(school: string, entries: readonly ProfileEntry[]) {
  const past = usePastSeasons(school)

  const view = useMemo(() => {
    if (!past) return null
    const current = currentRankingSeasonYear()
    const seasons = [...past.seasons.filter((s) => s.year < current), ...schoolSeasonsFromEntries(entries, current)]
    const toc = findHsProgramRecord(school)
    // Back to the school's first debate TOC, NDCA, Cal, Harvard, Glenbrooks or NSDA finish, else the first ranked season.
    const first = Math.min(
      SCHOOL_SEASON_FIRST_YEAR,
      ...(toc?.results ?? []).filter((r) => DEBATE_EVENTS.has(r.event)).map((r) => r.year),
    )
    const series = schoolSeasonScores(seasons, toc, first, current)
    // An empty chart (every season 0 points, e.g. only entries ranked below 100) is hidden.
    if (!series.some((season) => season.total > 0)) return null
    return {
      current,
      first,
      series,
      honors: highSchoolHonors(school),
      chart: series.map((season) => ({
        year: season.year,
        season,
        policy: season.byEvent.Policy,
        ld: season.byEvent["Lincoln-Douglas"],
        pf: season.byEvent["Public Forum"],
      })),
    }
  }, [past, entries, school])

  return { past, view }
}

/**
 * Compact rank / honor tile with an optional corner list icon that opens the
 * full ranking or championships list (same pattern as college program-strength
 * and NDT elim-rank cards).
 */
function ListStatTile({
  label,
  title,
  value,
  note,
  onShowAll,
  listLabel,
}: {
  label: string
  title?: string
  value: ReactNode
  note?: ReactNode
  onShowAll?: () => void
  listLabel?: string
}) {
  return (
    <div className={`relative rounded-md border bg-card px-2.5 py-1.5 ${onShowAll ? "pr-9" : ""}`} title={title}>
      <div className="text-xs leading-tight text-muted-foreground">{label}</div>
      <div className="text-base font-semibold leading-snug tabular-nums">{value}</div>
      {note ? <div className="text-xs leading-tight tabular-nums text-muted-foreground/80">{note}</div> : null}
      {onShowAll && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onShowAll}
          aria-haspopup="dialog"
          aria-label={listLabel ?? `Full list: ${label}`}
          title="Show the full list"
          className="absolute right-0.5 top-0.5 h-7 w-7 text-muted-foreground hover:text-foreground"
          data-testid="school-tile-full-list"
        >
          <ListOrdered aria-hidden />
        </Button>
      )}
    </div>
  )
}

/** One compact rank box: `#3 of 198` over its points, or why there is none. */
function rankTile(
  label: string,
  title: string,
  rank: SchoolStrengthRank | null,
  pending: boolean,
  onShowAll?: () => void,
) {
  return (
    <ListStatTile
      key={label}
      label={label}
      title={title}
      value={
        rank ? (
          <>
            #{rank.rank}
            <span className="text-[10px] font-normal text-muted-foreground"> of {rank.of}</span>
          </>
        ) : (
          "—"
        )
      }
      note={rank ? `${rank.score} pts` : pending ? "still counting" : "no results"}
      onShowAll={onShowAll}
      listLabel={`Full ranking: ${label}`}
    />
  )
}

/** Dialog with this school's TOC / NDCA / Barkley / Cal / Harvard / Glenbrooks / NSDA finishes. */
function SchoolChampionshipsDialog({
  school,
  open,
  onClose,
}: {
  school: string
  open: boolean
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const nationals = useMemo(() => schoolNationals(school), [school])
  const stats = nationalsStatsLine(nationals)
  const showEvent = new Set(nationals.rows.map((r) => r.event)).size > 1

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal()
      else dialog.setAttribute("open", "")
    } else if (!open && dialog.open) {
      if (typeof dialog.close === "function") dialog.close()
      else dialog.removeAttribute("open")
    }
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="school-championships-title"
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="m-auto w-[min(40rem,calc(100vw-2rem))] max-h-[85vh] overflow-hidden rounded-lg border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
      data-testid="school-championships-dialog"
    >
      {open && (
        <div className="flex max-h-[85vh] flex-col">
          <header className="border-b px-4 pb-3 pt-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="school-championships-title" className="flex items-center gap-2 text-lg font-semibold">
                  <Trophy className="h-4 w-4" aria-hidden />
                  Championships
                </h2>
                <p className="text-sm text-muted-foreground">
                  {school}&apos;s TOC, NDCA, Barkley, Cal, Harvard, Glenbrooks and NSDA finishes, newest first.
                </p>
                {stats && <p className="mt-1 text-sm tabular-nums text-foreground">{stats}</p>}
              </div>
              <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close">
                <X aria-hidden />
              </Button>
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
            {nationals.rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No championship finishes on file.</p>
            ) : (
              <ul className="space-y-0.5 text-sm">
                {nationals.rows.map((row, i) => (
                  <NationalsFinishRow
                    key={`${row.tournament}-${row.year}-${row.event}-${row.label}-${row.competitors}-${i}`}
                    row={row}
                    school={school}
                    showEvent={showEvent}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </dialog>
  )
}

/**
 * The school's program-strength numbers as stat boxes, for the grid of tiles
 * under its name: its rank in each event over the last 3 seasons, last decade
 * and all time (among every program in that event, by the
 * greatest-of-all-time program points), then its championships, finalists and
 * top speakers. Last-3, decade, all-time and Championships tiles carry a
 * corner list icon that opens the full list. Programs are ranked per event
 * (the #1 Policy school, the #1 PF school), never across events combined.
 * Renders nothing until the seasons load.
 *
 * @param props.school - School name as the rankings spell it.
 * @param props.entries - The school's rows in the current rankings, for the current season.
 */
export function SchoolStrengthTiles({ school, entries }: { school: string; entries: readonly ProfileEntry[] }) {
  const { past, view } = useSchoolStrengthView(school, entries)
  const [rankOpen, setRankOpen] = useState<{ event: SchoolSeasonEvent; span: SchoolStrengthSpanId } | null>(null)
  const [championshipsOpen, setChampionshipsOpen] = useState(false)
  if (!view) return null
  const ranks = past?.ranks?.byEvent ?? null
  const pending = !past?.ranks
  const lastFinished = view.current - 1
  const decadeFrom = past?.ranks?.decadeFrom ?? lastFinished - 8
  const last3From = past?.ranks?.last3From ?? lastFinished - 2
  const last3Label = `Last 3 seasons, ${seasonLabel(last3From)} to ${seasonLabel(lastFinished)}`
  const decadeLabel = `Last decade, ${seasonLabel(decadeFrom)} on`
  const allTimeLabel = `All time, since ${seasonLabel(view.first)}`
  const rows = SCHOOL_SEASON_FORMATS.map(({ event }) => {
    const best = view.series.reduce<SchoolStrengthSeason | null>(
      (top, season) => (season.byEvent[event] > (top?.byEvent[event] ?? 0) ? season : top),
      null,
    )
    return { event, best, ranks: ranks?.[event] ?? null }
  }).filter(({ best, ranks: own }) => best || own?.allTime)
  const openEvent = rankOpen?.event ?? rows[0]?.event ?? "Policy"
  const spans: SchoolStrengthSpan[] = [
    { id: "last3", label: `${EVENT_SHORT[openEvent]} · last 3 seasons`, short: "Last 3 seasons", title: last3Label },
    { id: "decade", label: `${EVENT_SHORT[openEvent]} · last decade`, short: "Last decade", title: decadeLabel },
    { id: "allTime", label: `${EVENT_SHORT[openEvent]} · all time`, short: "All time", title: allTimeLabel },
  ]
  return (
    <>
      {rows.flatMap(({ event, ranks: own }) => [
        rankTile(`${EVENT_SHORT[event]} · last 3 seasons`, last3Label, own?.last3 ?? null, pending, () =>
          setRankOpen({ event, span: "last3" }),
        ),
        rankTile(`${EVENT_SHORT[event]} · last decade`, decadeLabel, own?.decade ?? null, pending, () =>
          setRankOpen({ event, span: "decade" }),
        ),
        rankTile(`${EVENT_SHORT[event]} · all time`, allTimeLabel, own?.allTime ?? null, pending, () =>
          setRankOpen({ event, span: "allTime" }),
        ),
      ])}
      <ListStatTile
        label="Championships"
        value={view.honors.championships.total}
        note={honorHint(view.honors.championships)}
        onShowAll={() => setChampionshipsOpen(true)}
        listLabel="Full championships list"
      />
      <StatTile label="Finalists" value={view.honors.finalists.total} note={honorHint(view.honors.finalists)} />
      <StatTile label="Top speakers" value={view.honors.topSpeakers.total} note={honorHint(view.honors.topSpeakers)} />
      <SchoolStrengthRankDialog
        school={school}
        event={openEvent}
        spans={spans}
        spanId={rankOpen?.span ?? null}
        decadeFrom={decadeFrom}
        last3From={last3From}
        onSpan={(span) => setRankOpen((current) => (current ? { ...current, span } : { event: openEvent, span }))}
        onClose={() => setRankOpen(null)}
      />
      <SchoolChampionshipsDialog school={school} open={championshipsOpen} onClose={() => setChampionshipsOpen(false)} />
    </>
  )
}

/**
 * @param props.school - School name as the rankings spell it.
 * @param props.entries - The school's rows in the current rankings, for the current season.
 */
export function ProfileSchoolStrength({ school, entries }: { school: string; entries: readonly ProfileEntry[] }) {
  const { past, view } = useSchoolStrengthView(school, entries)
  const nationals = useMemo(() => schoolNationals(school), [school])

  // No strength series yet (still loading, or none): show the standalone nationals
  // card so championship finishes aren't delayed or dropped.
  if (!view) {
    return nationals.rows.length > 0 ? <ProfileNationalsHistory school={school} /> : null
  }

  const years = mergeHistoryYears(view.series, nationals.rows)
  const nationalsSummary = nationalsStatsLine(nationals)
  const showNationalsEvent = new Set(nationals.rows.map((r) => r.event)).size > 1

  return (
    <Card className="mt-3">
      {!!past?.pending && (
        <CardHeader className="p-4 pb-0">
          <p className="text-xs text-muted-foreground">
            Ranks count only the seasons loaded so far; {past.pending} older season{past.pending === 1 ? "" : "s"} fill in
            with the daily refresh.
          </p>
        </CardHeader>
      )}
      <CardContent className={past?.pending ? "p-4 pt-2" : "p-4"}>
        <div
          className={`grid gap-x-6 gap-y-4 ${years.length ? "lg:grid-cols-2 lg:items-start" : ""}`}
          data-testid="school-strength-layout"
        >
          <div className="order-1 min-w-0 lg:order-2 lg:sticky lg:top-4" data-testid="school-strength-chart">
            <ChartContainer config={chartConfig} className="h-[220px] w-full lg:h-[280px]">
              <BarChart data={view.chart} margin={{ top: 5, right: 5, left: 0, bottom: 5 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="year" tick={{ fontSize: 10 }} tickLine={false} minTickGap={16} />
                <YAxis tick={{ fontSize: 10 }} width={36} tickLine={false} axisLine={false} />
                <ChartTooltip
                  cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                  content={({ active, payload }) =>
                    active && payload?.[0] ? (
                      <SeasonTooltip season={(payload[0].payload as { season: SchoolStrengthSeason }).season} />
                    ) : null
                  }
                />
                {SCHOOL_SEASON_FORMATS.map(({ event }, i) => (
                  <Bar
                    key={event}
                    dataKey={EVENT_KEYS[event]}
                    stackId="events"
                    fill={`var(--color-${EVENT_KEYS[event]})`}
                    radius={i === SCHOOL_SEASON_FORMATS.length - 1 ? [2, 2, 0, 0] : 0}
                  />
                ))}
              </BarChart>
            </ChartContainer>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {SCHOOL_SEASON_FORMATS.map(({ event }) => (
                <span key={event} className="flex items-center gap-1.5">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm"
                    style={{ background: chartConfig[EVENT_KEYS[event]].color }}
                    aria-hidden
                  />
                  {event}
                </span>
              ))}
              <span>Bars are labeled by the year the season ends.</span>
            </div>
            {past?.failed && (
              <p className="mt-1 text-xs text-muted-foreground">Past seasons could not be loaded; showing this season only.</p>
            )}
          </div>

          {years.length > 0 && (
            <SeasonHistoryList
              years={years}
              school={school}
              nationalsSummary={nationalsSummary}
              showNationalsEvent={showNationalsEvent}
              className="order-2 lg:order-1"
            />
          )}
        </div>

      </CardContent>
    </Card>
  )
}
