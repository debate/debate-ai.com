/**
 * @fileoverview "All seasons" button on a college school's NDT record and the
 * modal it opens: every NDT team (a pair of debaters) and every school ranked
 * by all-seasons NDT points — elim finishes, Copeland Awards, first-round
 * at-large bids and speaker awards, plus the season under way's live college
 * rankings — with each row's point breakdown and the
 * scoring printed underneath. A picker ranks people three ways
 * ({@link NdtRankingMode}): individual debaters, teams with their debaters'
 * other partnerships, or teams strictly on what the pair did together. The
 * debater ranking lists only college NDT debaters with points (a debater
 * known only from the high school TOC and NDCA results is left out). The list
 * scrolls all the way down, loading more rows as it nears the end. Teams
 * link to their past-team pages, schools to their school pages. A school with
 * a wordmark shows the logo alone (not the name again); each row's year is
 * its latest NDT season, not a first–last span. The school whose page it is
 * is highlighted. The same ranking also sits inline on the Schools rankings
 * page ({@link NdtAllSeasonsSection}).
 * @module leaderboard/profile/NdtAllSeasonsDialog
 */

"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import katex from "katex"
import "katex/dist/katex.min.css"
import { CircleHelp, Medal, X } from "lucide-react"
import type { NdtSchoolHistory } from "../../sync/ndt-school-history"
import { LegendsListInfo } from "../LegendsListInfo"
import { Button } from "../ui/primitives/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/primitives/tooltip"
import { useSchoolLogo } from "../lib/school-art-settings"
import { SchoolLogo } from "../SchoolLogo"
import { TeamSpeakerAwards } from "../TeamSpeakerAwards"
import { highSchoolPairHref } from "./nationalsHistory"
import { pastTeamHref } from "./pastTeamHelpers"
import { schoolHref } from "./rankingProfileHelpers"
import {
  buildNdtAllSeasons,
  HS_NDCA_POINTS,
  HS_NDCA_FINISH_POINTS,
  HS_NDCA_SPEAKER_POINTS,
  HS_TOC_POINTS,
  highSchoolPlaceLabel,
  NDT_ERA_CUTOFF_YEAR,
  NDT_MACD_TEX,
  NDT_POINTS_MULTIPLIERS,
  NDT_PRE_ERA_MULTIPLIER,
  NDT_POINTS_PARTS,
  NDT_RANKING_MODES,
  ndtMacd,
  ndtSchoolDisplayName,
  rowRanks,
  type NdtAllSeasonsTable,
  type NdtCurrentSeason,
  type NdtHighSchoolResult,
  type NdtPointsRow,
  type NdtRankingMode,
} from "./ndtAllSeasons"
import { formatProgramMomentum } from "../../program-momentum"
import { rankingPoints, seasonLabel, STRENGTH_WEIGHTS } from "./programStrength"
import { useNdtHistory } from "./ndtHistory"
import { buildNdtTopSpeakers, ndtTeamSpeakers, type TopSpeaker } from "./topSpeakers"
import { currentRankingSeasonYear, loadRankingDataset } from "../../extinction"

/** Rows rendered at first, and added each time the list scrolls near its end. */
const PAGE = 100

let cachedTable: { history: NdtSchoolHistory[]; season: NdtCurrentSeason | null; table: NdtAllSeasonsTable } | null = null

function allSeasonsTable(history: NdtSchoolHistory[], season: NdtCurrentSeason | null): NdtAllSeasonsTable {
  if (cachedTable?.history !== history || cachedTable.season !== season) {
    cachedTable = { history, season, table: buildNdtAllSeasons(history, undefined, undefined, season) }
  }
  return cachedTable.table
}

let seasonPromise: Promise<NdtCurrentSeason> | null = null

/** Loads the season under way's live college rankings once. */
function loadCurrentCollegeSeason(): Promise<NdtCurrentSeason> {
  seasonPromise ??= loadRankingDataset("cpd").then((dataset) => ({
    year: dataset.seasonYear ?? currentRankingSeasonYear(),
    entries: dataset.entries.map(({ rank, school, name, debaters }) => ({ rank, school, name, debaters })),
  }))
  seasonPromise.catch(() => {
    seasonPromise = null
  })
  return seasonPromise
}

/** The season under way and its live college rankings, or `null` until they load (or if they can't). */
function useCurrentCollegeSeason(): NdtCurrentSeason | null {
  const [season, setSeason] = useState<NdtCurrentSeason | null>(null)
  useEffect(() => {
    let cancelled = false
    loadCurrentCollegeSeason()
      .then((loaded) => !cancelled && setSeason(loaded))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  return season
}

/** The rows a mode ranks. */
function modeRows(table: NdtAllSeasonsTable, mode: NdtRankingMode): NdtPointsRow[] {
  return mode === "debaters" ? table.debaters : mode === "strict" ? table.strictTeams : table.teams
}

/** Latest NDT year only — career spans are not shown as ranges. */
const years = (row: Pick<NdtPointsRow, "lastYear">) => `${row.lastYear}`

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`

/**
 * School link as its wordmark alone when one is available (and logos are on),
 * otherwise the display name. Matches {@link SchoolCell} / {@link EliteChipMark}.
 */
function NdtSchoolLink({
  school,
  className,
  logoClassName,
}: {
  school: string
  className?: string
  logoClassName?: string
}) {
  const name = ndtSchoolDisplayName(school)
  const logo = useSchoolLogo(name)
  return (
    <Link
      href={schoolHref(name)}
      aria-label={logo ? name : undefined}
      className={className}
    >
      {logo ? <SchoolLogo school={name} className={logoClassName} /> : name}
    </Link>
  )
}

/** Header school mark: wordmark alone when available, else the display name. */
function NdtSchoolHeaderMark({ school }: { school: string }) {
  const name = ndtSchoolDisplayName(school)
  const logo = useSchoolLogo(name)
  if (logo) {
    return <SchoolLogo school={name} className="mr-1.5 inline-block h-5 w-auto align-text-bottom" />
  }
  return <>{name}</>
}

/** A row's points by part, with compact counts; each stat's `title` spells it out. */
function Breakdown({ row }: { row: NdtPointsRow }) {
  const c = row.counts
  const sides = row.sidePartnerships?.length ?? 0
  const hs = row.highSchool?.length ?? 0
  const detail: Record<string, { short: string; long: string }> = {
    elims: {
      short: `${c.elims}${c.titles ? ` · ${plural(c.titles, "title")}` : ""}`,
      long: `${plural(c.elims, "NDT elim")}${c.titles ? `, ${plural(c.titles, "title")}` : ""}`,
    },
    copeland: { short: `${c.copeland}×`, long: `${plural(c.copeland, "Copeland Award")}` },
    bids: { short: `${c.bids}×`, long: `${plural(c.bids, "first-round bid")}` },
    speakers: { short: `${c.speakerAwards}`, long: plural(c.speakerAwards, "speaker award") },
    season:
      row.team && row.seasonRank
        ? { short: `#${row.seasonRank}`, long: `ranked #${row.seasonRank} this season` }
        : { short: plural(c.ranked, "team"), long: `${plural(c.ranked, "ranked team")} this season` },
    partners: { short: `${sides}`, long: plural(sides, "side team") },
    highSchool: { short: `${hs}`, long: plural(hs, "TOC/NDCA result") },
  }
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
      {NDT_POINTS_PARTS.filter(({ key }) => row.parts[key] > 0).map(({ key, label, brief }) => (
        <span key={key} title={`${label}: ${row.parts[key]} pts, ${detail[key].long}`}>
          {brief} <span className="tabular-nums text-foreground">{row.parts[key]}</span>{" "}
          <span className="text-muted-foreground/80">({detail[key].short})</span>
        </span>
      ))}
      {row.programMomentum && <ProgramMomentumStat momentum={row.programMomentum} />}
      {row.momentum && <MacdStat momentum={row.momentum} />}
    </div>
  )
}

/** Program momentum (−9..+9) from EMA vs all-time / 30y / 10y baselines. */
function ProgramMomentumStat({ momentum }: { momentum: NonNullable<NdtPointsRow["programMomentum"]> }) {
  const title =
    `Program momentum ${formatProgramMomentum(momentum.total)} (−9 to +9): 3-year EMA of yearly strength share ` +
    `vs all-time (${formatProgramMomentum(momentum.vsAll)}), 30-year (${formatProgramMomentum(momentum.vs30)}) and ` +
    `10-year (${formatProgramMomentum(momentum.vs10)}) baselines through ${seasonLabel(momentum.through)}.`
  return (
    <span title={title} data-program-momentum>
      Trend{" "}
      <span className="tabular-nums text-foreground">{formatProgramMomentum(momentum.total)}</span>
    </span>
  )
}

const MACD_FORMULA_HTML = katex.renderToString(NDT_MACD_TEX, {
  displayMode: true,
  throwOnError: false,
})

/** School MACD (3-year EMA − 10-year EMA) with a KaTeX formula help tip. */
function MacdStat({ momentum }: { momentum: NonNullable<NdtPointsRow["momentum"]> }) {
  const value = ndtMacd(momentum)
  const latest = seasonLabel(momentum.through)
  return (
    <span className="inline-flex items-center gap-1" data-macd>
      MACD <span className="tabular-nums text-foreground">{value}</span>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            aria-label="MACD formula"
          >
            <CircleHelp className="size-3.5" aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-xs space-y-2 p-3 text-left">
          <p>
            MACD is the gap between this school&apos;s 3-year and 10-year EMA of yearly strength points (through {latest}
            {momentum.partial ? ", so far" : ""}
            {momentum.seasons < 10 ? `; only ${momentum.seasons} seasons so far` : ""}).
          </p>
          <div
            className="overflow-x-auto text-[0.95em] [&_.katex]:text-background"
            dangerouslySetInnerHTML={{ __html: MACD_FORMULA_HTML }}
          />
          <p className="opacity-80">
            The EMAs are recursive (pandas `ewm(span=N, adjust=False)`), seeded with the first season&apos;s points;
            seasons sat out count 0; a window never reaches before the school&apos;s first points.
          </p>
        </TooltipContent>
      </Tooltip>
    </span>
  )
}

/** A high school result's debater and partner(s), linked to the pair's team page when it has one. */
function HighSchoolPair({ result }: { result: NdtHighSchoolResult }) {
  const href = highSchoolPairHref(result.school, [result.debater, ...result.partners])
  const text = (
    <>
      <span className="text-foreground">{result.debater}</span>
      {result.partners.length > 0 && <> with {result.partners.join(" & ")}</>}
    </>
  )
  return href ? (
    <Link href={href} className="hover:underline underline-offset-4">
      {text}
    </Link>
  ) : (
    text
  )
}

function RankedRows({
  rows,
  kind,
  highlight,
  speakers,
}: {
  rows: { row: NdtPointsRow; rank: number }[]
  kind: "teams" | "debaters" | "schools"
  highlight: string | null
  speakers: readonly TopSpeaker[]
}) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted-foreground">No matches.</p>
  return (
    <ol className="divide-y">
      {rows.map(({ row, rank }) => {
        const own = highlight !== null && row.school === highlight
        return (
          <li
            key={row.key}
            className={`flex items-start gap-3 px-2 py-2 ${own ? "rounded-md bg-primary/10" : ""}`}
            data-own-school={own || undefined}
          >
            <span className="w-9 shrink-0 pt-0.5 text-right text-sm font-semibold tabular-nums text-muted-foreground">
              #{rank}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                {kind === "debaters" ? (
                  <>
                    {/* A debater links to their best partnership's team page. */}
                    {row.sidePartnerships?.[0] ? (
                      <Link
                        href={pastTeamHref({ school: row.sidePartnerships[0].school, name: row.sidePartnerships[0].team })}
                        className="font-medium text-foreground hover:underline underline-offset-4"
                      >
                        {row.team}
                      </Link>
                    ) : (
                      <span className="font-medium text-foreground">{row.team}</span>
                    )}
                    <span className="text-sm text-muted-foreground">{ndtSchoolDisplayName(row.school)}</span>
                  </>
                ) : kind === "teams" ? (
                  <>
                    <Link
                      href={pastTeamHref({ school: row.school, name: row.team })}
                      className="font-medium text-foreground hover:underline underline-offset-4"
                    >
                      {row.team}
                    </Link>
                    <NdtSchoolLink
                      school={row.school}
                      className="inline-flex items-center gap-1 self-center text-sm text-muted-foreground hover:underline underline-offset-4"
                      logoClassName="h-4 w-auto shrink-0"
                    />
                  </>
                ) : (
                  <NdtSchoolLink
                    school={row.school}
                    className="inline-flex items-center gap-1.5 self-center font-medium text-foreground hover:underline underline-offset-4"
                    logoClassName="h-5 w-auto shrink-0"
                  />
                )}
                <span className="text-xs tabular-nums text-muted-foreground/80">{years(row)}</span>
              </div>
              <Breakdown row={row} />
              {kind !== "schools" && (
                <TeamSpeakerAwards
                  speakers={ndtTeamSpeakers(speakers, row)}
                  href={
                    kind === "debaters"
                      ? row.sidePartnerships?.[0] && pastTeamHref({ school: row.sidePartnerships[0].school, name: row.sidePartnerships[0].team })
                      : pastTeamHref({ school: row.school, name: row.team })
                  }
                />
              )}
              {row.sidePartnerships && row.sidePartnerships.length > 0 && (
                <ul className="mt-1 space-y-0.5 border-l pl-2 text-xs text-muted-foreground" aria-label={kind === "debaters" ? "Partnerships" : "Side partnerships"}>
                  {row.sidePartnerships.map((side) => (
                    <li key={side.key} className="flex flex-wrap items-baseline gap-x-2">
                      <Link
                        href={pastTeamHref({ school: side.school, name: side.team })}
                        className="text-foreground hover:underline underline-offset-4"
                      >
                        {side.team}
                      </Link>
                      <span className="tabular-nums">{years(side)}</span>
                      <span className="tabular-nums">
                        <span className="text-foreground">{kind === "debaters" ? side.credit : `+${side.credit}`}</span> pts
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {row.highSchool && row.highSchool.length > 0 && (
                <ul className="mt-1 space-y-0.5 border-l pl-2 text-xs text-muted-foreground" aria-label="High school results">
                  {row.highSchool.map((result) => (
                    <li
                      key={`${result.tournament}-${result.year}-${result.place}-${result.rank ?? ""}-${result.debater}-${result.partners.join("+")}`}
                      className="flex flex-wrap items-baseline gap-x-2"
                    >
                      <span className="tabular-nums">{result.year}</span>
                      <span>
                        {result.tournament} {highSchoolPlaceLabel(result)}: <HighSchoolPair result={result} />
                      </span>
                      <span>{result.school}</span>
                      <span className="tabular-nums">
                        <span className="text-foreground">+{result.points}</span> pts
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <span className="shrink-0 pt-0.5 text-sm font-semibold tabular-nums text-foreground">{row.total} pts</span>
          </li>
        )
      })}
    </ol>
  )
}

const ELIM_ROUNDS = ["Champion", "Finals", "Semis", "Quarters", "Octas", "Doubles"]

/** The scoring, printed under the table. */
export function NdtAllSeasonsScoring() {
  const w = STRENGTH_WEIGHTS
  const m = NDT_POINTS_MULTIPLIERS
  const hs = (points: number) => points * m.highSchool
  return (
    <details className="mt-3 text-xs text-muted-foreground">
      <summary className="cursor-pointer text-sm text-foreground">How the points work</summary>
      <ul className="mt-2 list-disc space-y-0.5 pl-5">
        <li>
          Each NDT a team broke at, by the deepest round it reached:{" "}
          {ELIM_ROUNDS.map((round) => `${round} ${w.ndtElim[round]}`).join(", ")}. A title is Champion, not Finals
          plus a bonus.
        </li>
        <li>
          Copeland Award (the season's top first-round at-large seed): {w.copeland * m.copeland} ({w.copeland} ×{" "}
          {m.copeland}, extra credit for the season-long best team)
        </li>
        <li>Each first-round at-large bid: {w.firstRoundBid}. The Copeland winner holds a bid too, so it scores both.</li>
        <li>
          Each NDT speaker award: top speaker {w.speaker[0].points}, 2nd–5th {w.speaker[1].points}, 6th–10th{" "}
          {w.speaker[2].points}, 11th–20th {w.speaker[3].points}, credited to the speaker's team that year
        </li>
        <li>
          The season under way counts before its NDT is held: each team in the live college rankings' top 100 scores
          (101 − rank) ÷ {w.rankingDivisor}, so #1 is {rankingPoints(1)}, #16 is {rankingPoints(16)} and #100 is{" "}
          {rankingPoints(100)}, credited to the team and its school. Once that season's NDT results are in, they replace
          its rankings.
        </li>
        <li>
          Results from seasons before {NDT_ERA_CUTOFF_YEAR} count {NDT_PRE_ERA_MULTIPLIER}× (40% less), season by
          season: a 1990s title is worth 18 instead of 30, and a team with results on both sides of{" "}
          {NDT_ERA_CUTOFF_YEAR} has only its earlier ones reduced.
        </li>
        <li>
          A team also gets {m.partners === 0.25 ? "a quarter" : `${m.partners} ×`} of the points each of its
          debaters scored with other partners, listed under it (Miles & Vellayappan add a quarter of what
          Vellayappan scored with Peyton Lee).
        </li>
        <li>
          High school: each debater's Tournament of Champions and NDCA national championship policy results, with
          any partner, count {m.highSchool === 0.5 ? "half" : `${m.highSchool} ×`} of their base points: TOC champion{" "}
          {hs(HS_TOC_POINTS.Champion)}, runner-up {hs(HS_TOC_POINTS["Runner-up"])}, semifinalist {hs(HS_TOC_POINTS.Semifinalist)}, top speaker{" "}
          {hs(HS_TOC_POINTS["Top speaker"])}; NDCA champion {hs(HS_NDCA_POINTS.Champion)}, top speaker{" "}
          {hs(HS_NDCA_POINTS["Top speaker"])}; NDCA finalist {hs(HS_NDCA_FINISH_POINTS.Finalist)}, semifinalist{" "}
          {hs(HS_NDCA_FINISH_POINTS.Semifinalist)}, quarterfinalist {hs(HS_NDCA_FINISH_POINTS.Quarterfinalist)},
          octafinalist {hs(HS_NDCA_FINISH_POINTS.Octafinalist)}, double-octafinalist{" "}
          {hs(HS_NDCA_FINISH_POINTS["Double-octafinalist"])} (the full 2006 and 2009 brackets, the 2011 and 2012
          finalists and the 2015–2018 finalists and semifinalists); NDCA speaker 2nd–5th {hs(HS_NDCA_SPEAKER_POINTS[0].points)},
          6th–10th {hs(HS_NDCA_SPEAKER_POINTS[1].points)}, 11th–15th {hs(HS_NDCA_SPEAKER_POINTS[2].points)}. Debaters
          are matched by full name or a known spelling variant, and each result names the high school partner.
        </li>
        <li>
          MACD (schools): 3-year and 10-year EMA of yearly strength points (short−long, like classic MACD).
          Seasons a school sat out count 0, a window never reaches before its first points, and the season under way
          counts only its live rankings points so far.
        </li>
      </ul>
      <p className="mt-2">
        A team's score is elims + {m.copeland} × Copeland + bids + speakers + this season + {m.partners} × other
        partners +{" "}
        {m.highSchool} × high school, with each pre-{NDT_ERA_CUTOFF_YEAR} result then times {NDT_PRE_ERA_MULTIPLIER}.
        It ranks what a partnership did together first; other partners and high school are supplementary.
      </p>
      <ul className="mt-2 list-disc space-y-0.5 pl-5">
        <li>
          <span className="text-foreground">Individual debaters</span>: each debater's NDT elims, Copeland Awards and
          bids with every partner in full, their own speaker awards, and their own high school results. The list
          is college NDT debaters with points; high school-only debaters are not ranked.
        </li>
        <li>
          <span className="text-foreground">Teams, with partners' points</span>: each debater's best partnership,
          plus the share of their other partnerships above and their high school results.
        </li>
        <li>
          <span className="text-foreground">Teams, strictly together</span>: every partnership on only what that
          pair did together at the NDT. Nothing from other partners or high school.
        </li>
      </ul>
      <p className="mt-2">
        A team is one pair of debaters at one school, across every season they debated together; a debater with two
        partners has two teams. A partnership gets its own row only when it is both debaters' best; any other
        shows under the team it adds to. A school adds up every team it sent, plus speaker awards that can't be matched to
        one listed team. Results come from the NDT's published school history: elims and speakers from 1947,
        first-round bids and the Copeland Award from 1973, when they began.
      </p>
    </details>
  )
}

/**
 * The ranking itself: short header + info tooltip (full title and scoring
 * blurb), the teams/schools tabs, the "Rank by" picker, a filter and the
 * ranked rows with the scoring underneath. The modal and the Schools
 * rankings page both render it.
 * @param props.history - The loaded NDT school history.
 * @param props.school - NDT name of a school to highlight and summarize, or `null` for none.
 * @param props.titleId - id for the title, so a dialog or section can be labelled by it.
 * @param props.onClose - Shows a close button when given.
 * @param props.className - Classes for the outer column, e.g. a max height.
 * @param props.tab - Shows only teams or only schools and hides the teams/schools tabs (the rankings page switches with its own toggle).
 */
export function NdtAllSeasonsRankings({
  history,
  school = null,
  titleId,
  onClose,
  className = "",
  tab: controlledTab,
}: {
  history: NdtSchoolHistory[]
  school?: string | null
  titleId: string
  onClose?: () => void
  className?: string
  tab?: "teams" | "schools"
}) {
  const [pickedTab, setTab] = useState<"teams" | "schools">("teams")
  const tab = controlledTab ?? pickedTab
  const [mode, setMode] = useState<NdtRankingMode>("teams")
  const [schoolSpan, setSchoolSpan] = useState<"allTime" | "decade">("allTime")
  const [query, setQuery] = useState("")
  const [onlyOwn, setOnlyOwn] = useState(false)
  const [shown, setShown] = useState(PAGE)

  const season = useCurrentCollegeSeason()
  const table = useMemo(() => allSeasonsTable(history, season), [history, season])
  const speakers = useMemo(() => buildNdtTopSpeakers(history), [history])
  const seasonCounted = !!season && table.schools.some((row) => row.parts.season > 0)
  const schoolRows = schoolSpan === "decade" ? table.decadeSchools : table.schools

  useEffect(() => setShown(PAGE), [tab, mode, query, onlyOwn, schoolSpan])

  const scrollRef = useRef<HTMLDivElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)

  const view = useMemo(() => {
    const people = modeRows(table, mode)
    const rows = tab === "schools" ? schoolRows : people
    const ranks = rowRanks(rows)
    const needle = query.trim().toLowerCase()
    const matches = rows
      .map((row, index) => ({ row, rank: ranks[index] }))
      .filter(({ row }) => (!onlyOwn || row.school === school) && (!needle || `${row.team} ${row.school}`.toLowerCase().includes(needle)))
    const ownSchool = school === null ? -1 : schoolRows.findIndex((row) => row.school === school)
    return {
      matches,
      ownSchoolRank: ownSchool >= 0 ? rowRanks(schoolRows)[ownSchool] : null,
      ownBestTeam: (() => {
        const index = school === null ? -1 : people.findIndex((row) => row.school === school)
        return index >= 0 ? { row: people[index], rank: rowRanks(people)[index] } : null
      })(),
      peopleCount: people.length,
      schoolCount: schoolRows.length,
    }
  }, [table, tab, mode, query, onlyOwn, school, schoolRows])

  // Fully scrolling: render more rows whenever the end of the list nears the bottom of the scroll area.
  // With no IntersectionObserver (old browsers, tests) a scroll listener does the same.
  const total = view.matches.length
  useEffect(() => {
    if (shown >= total) return
    const sentinel = sentinelRef.current
    const root = scrollRef.current
    const more = () => setShown((count) => Math.min(count + PAGE, total))
    if (typeof IntersectionObserver === "undefined" || !sentinel) {
      if (!root) return
      const onScroll = () => {
        if (root.scrollTop + root.clientHeight >= root.scrollHeight - 800) more()
      }
      root.addEventListener("scroll", onScroll, { passive: true })
      return () => root.removeEventListener("scroll", onScroll)
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) more()
      },
      { root, rootMargin: "800px 0px" },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [shown, total])

  const modeInfo = NDT_RANKING_MODES.find((option) => option.key === mode)!

  return (
    <div className={`flex flex-col ${className}`}>
      <header className="border-b px-4 pb-3 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="flex items-center gap-2 text-lg font-semibold">
              All seasons
              <LegendsListInfo
                title="All seasons: NDT points"
                description={
                  <>
                    Every NDT team and school since 1947, ranked by points for elim finishes, Copeland Awards,
                    first-round bids and speaker awards, plus each debater&apos;s high school TOC and NDCA results.
                    Individual debaters are college NDT debaters with points. Seasons before {NDT_ERA_CUTOFF_YEAR}{" "}
                    count {NDT_PRE_ERA_MULTIPLIER}×.
                    {season && seasonCounted && (
                      <> The {seasonLabel(season.year)} season counts so far through the live rankings.</>
                    )}
                  </>
                }
              />
            </h2>
          </div>
          {onClose && (
            <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close">
              <X aria-hidden />
            </Button>
          )}
        </div>
        {school !== null && (
          <p className="mt-2 text-sm">
            <NdtSchoolHeaderMark school={school} />:{" "}
            {view.ownSchoolRank ? (
              <>
                school <span className="font-semibold tabular-nums">#{view.ownSchoolRank}</span> of{" "}
                {view.schoolCount}
              </>
            ) : (
              "no NDT points"
            )}
            {view.ownBestTeam && (
              <>
                {" "}
                · best {mode === "debaters" ? "debater" : "team"} {view.ownBestTeam.row.team}{" "}
                <span className="font-semibold tabular-nums">#{view.ownBestTeam.rank}</span>
              </>
            )}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {!controlledTab && (
          <div role="tablist" aria-label="Rank" className="inline-flex rounded-md border p-0.5">
            {(["teams", "schools"] as const).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`rounded px-3 py-1 text-sm ${tab === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {key === "teams" ? `${modeInfo.noun} (${view.peopleCount})` : `Schools (${view.schoolCount})`}
              </button>
            ))}
          </div>
          )}
          {tab === "schools" && (
            <div role="tablist" aria-label="Span" className="inline-flex rounded-md border p-0.5">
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
                  aria-selected={schoolSpan === id}
                  onClick={() => setSchoolSpan(id)}
                  className={`rounded px-3 py-1 text-sm ${schoolSpan === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {tab === "teams" && (
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value as NdtRankingMode)}
              aria-label="Rank by"
              className="h-8 rounded-md border bg-background px-2 text-sm"
            >
              {NDT_RANKING_MODES.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by name or school"
            aria-label="Filter by name or school"
            className="h-8 min-w-0 flex-1 rounded-md border bg-transparent px-2 text-sm"
          />
          {tab === "teams" && school !== null && (
            <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <input type="checkbox" checked={onlyOwn} onChange={(event) => setOnlyOwn(event.target.checked)} />
              Only {ndtSchoolDisplayName(school)}
            </label>
          )}
        </div>
      </header>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
        <RankedRows
          rows={view.matches.slice(0, shown)}
          kind={tab === "schools" ? "schools" : mode === "debaters" ? "debaters" : "teams"}
          highlight={school}
          speakers={speakers}
        />
        {total > shown && (
          <div ref={sentinelRef} className="py-3 text-center text-xs text-muted-foreground" aria-hidden>
            Loading {total - shown} more...
          </div>
        )}
        <div className="px-2 pb-2">
          <NdtAllSeasonsScoring />
        </div>
      </div>
    </div>
  )
}

/**
 * The ranking as a section of the Schools rankings page, with no school
 * highlighted. Loads the NDT history itself.
 */
export function NdtAllSeasonsSection({ className = "" }: { className?: string }) {
  const history = useNdtHistory()
  return (
    <section aria-labelledby="ndt-all-seasons-section-title" className={`rounded-lg border ${className}`}>
      {history ? (
        <NdtAllSeasonsRankings history={history} titleId="ndt-all-seasons-section-title" className="max-h-[80vh]" />
      ) : (
        <p id="ndt-all-seasons-section-title" className="px-4 py-6 text-center text-sm text-muted-foreground">
          Loading all-seasons NDT points...
        </p>
      )}
    </section>
  )
}

/**
 * @param props.history - The NDT school history, already loaded by the NDT card.
 * @param props.school - The NDT name of the school whose page it is, highlighted in the table.
 */
export function NdtAllSeasonsButton({ history, school }: { history: NdtSchoolHistory[]; school: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)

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
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Medal aria-hidden />
        All seasons
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby="ndt-all-seasons-title"
        onClose={() => setOpen(false)}
        onClick={(event) => event.target === event.currentTarget && setOpen(false)}
        className="m-auto w-[min(48rem,calc(100vw-2rem))] max-h-[85vh] overflow-hidden rounded-lg border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        {open && (
          <NdtAllSeasonsRankings
            history={history}
            school={school}
            titleId="ndt-all-seasons-title"
            onClose={() => setOpen(false)}
            className="max-h-[85vh]"
          />
        )}
      </dialog>
    </>
  )
}
