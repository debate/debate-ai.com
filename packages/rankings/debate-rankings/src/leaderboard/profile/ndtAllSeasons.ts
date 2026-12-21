/**
 * @fileoverview All-seasons NDT points table: every college policy team (a
 * pair of debaters at one school) and every school ranked by the points their
 * National Debate Tournament results earned across every NDT on record, 1947
 * on. Four things score, with the weights the program strength chart uses
 * ({@link STRENGTH_WEIGHTS}), each part then scaled by
 * {@link NDT_POINTS_MULTIPLIERS} (the Copeland Award counts 1.5×):
 *
 * - each NDT the team broke at, by the deepest elim round it reached (a title
 *   is Champion, not Finals plus a bonus);
 * - the Copeland Award (the season's top first-round at-large seed);
 * - each first-round at-large bid (a Copeland winner holds one too, so it
 *   scores both);
 * - each NDT speaker award, by place, credited to the team the speaker
 *   debated on that year.
 *
 * A pair is the same team across seasons whatever order its names come in;
 * a debater with two partners is two teams. A team also gets a quarter of the
 * points each of its debaters scored with other partners (Miles &
 * Vellayappan get a quarter of Vellayappan & Lee's), and those side partnerships
 * are listed under it ({@link NdtPointsRow.sidePartnerships}). A partnership
 * is its own row only when it is both debaters' best; any other (Vellayappan &
 * Lee) is ranked only through the teams it feeds. A team's debaters also
 * score, at lower weights ({@link HS_TOC_POINTS}, {@link hsNdcaPoints}, then
 * halved), for their high school Tournament of Champions and NDCA national
 * championship policy results with any partner (NDCA titles, top speakers,
 * elimination finishes and speaker places), matched by full name or a listed alias
 * ({@link NDCA_NAME_ALIASES}) ({@link NdtPointsRow.highSchool}). Results from seasons before
 * {@link NDT_ERA_CUTOFF_YEAR} count {@link NDT_PRE_ERA_MULTIPLIER}× (40% less),
 * season by season, so a team with results on both sides of 2000 has only its
 * earlier ones reduced. A speaker award whose speaker isn't on exactly one of the
 * school's listed teams that year still counts for the school, just not for
 * any team.
 *
 * The season under way counts too, before its NDT is held: each of its teams
 * in the live college rankings' top 100 scores {@link rankingPoints} (#1 is 5,
 * #100 is 0.05, as in the program strength chart), credited to the pair and
 * its school ({@link NdtCurrentSeason}). Once that season's NDT results are in
 * the history, its rankings stop counting, so a season is never scored twice.
 * @module leaderboard/profile/ndtAllSeasons
 */

import type { NdtSchoolHistory } from "../../sync/ndt-school-history"
import { latestProgramMomentum, type ProgramMomentum } from "../../program-momentum"
import { findNdtSchoolHistory, profileSlug } from "./rankingProfileHelpers"
import { rankingPoints, speakerPoints, STRENGTH_WEIGHTS } from "./programStrength"
import { TOC_HISTORY, type TocPlace, type TocResult } from "../../sync/toc-champions"
import {
  NDCA_NAME_ALIASES,
  NDCA_POLICY_HISTORY,
  ndcaPlaceLabel,
  type NdcaElimFinish,
  type NdcaPlace,
  type NdcaResult,
} from "../../sync/ndca-champions"

/** What a team's or school's NDT points came from. */
export type NdtPointsPart = "elims" | "copeland" | "bids" | "speakers" | "season" | "partners" | "highSchool"

/** Parts in the order the table lists them, with their labels. */
export const NDT_POINTS_PARTS: { key: NdtPointsPart; label: string; short: string; brief: string }[] = [
  { key: "elims", label: "NDT elims", short: "Elims", brief: "Elims" },
  { key: "copeland", label: "Copeland Award", short: "Copeland", brief: "Copeland" },
  { key: "bids", label: "First-round bids", short: "Bids", brief: "Bids" },
  { key: "speakers", label: "Speaker awards", short: "Speakers", brief: "Speakers" },
  { key: "season", label: "This season's rankings (so far)", short: "This season", brief: "Live" },
  { key: "partners", label: "Points with other partners", short: "Other partners", brief: "Partners" },
  { key: "highSchool", label: "High school TOC & NDCA (policy)", short: "High school", brief: "HS" },
]

/**
 * What each part's points are multiplied by in this table. A ranking of what a
 * partnership did together: its own NDT results count in full, the Copeland
 * Award (the season-long best team) counts extra, and results with other
 * partners or in high school are supplementary. The season under way
 * ({@link NdtCurrentSeason}) counts in full. The score is
 * `E + 1.5C + B + S + T + 0.25O + 0.5H`.
 */
export const NDT_POINTS_MULTIPLIERS: Record<NdtPointsPart, number> = {
  elims: 1,
  copeland: 1.5,
  bids: 1,
  speakers: 1,
  season: 1,
  partners: 0.25,
  highSchool: 0.5,
}

/** Seasons (the year the NDT or high school championship was held) before this count at {@link NDT_PRE_ERA_MULTIPLIER}. */
export const NDT_ERA_CUTOFF_YEAR = 2000

/** What a result from a season before {@link NDT_ERA_CUTOFF_YEAR} is multiplied by: 40% less. */
export const NDT_PRE_ERA_MULTIPLIER = 0.6

/** The era multiplier for a result from `year`. */
export function ndtEraMultiplier(year: number): number {
  return year < NDT_ERA_CUTOFF_YEAR ? NDT_PRE_ERA_MULTIPLIER : 1
}

/** Counts behind a row's points, for the breakdown. */
export interface NdtPointsCounts {
  titles: number
  elims: number
  copeland: number
  bids: number
  speakerAwards: number
  /** Teams in this season's live rankings top 100 (one for a team row). */
  ranked: number
}

/** Seasons averaged for each {@link NdtMomentum} window. */
export const NDT_MOMENTUM_WINDOWS = [1, 3, 10] as const

/**
 * A school's recent form: its EMA points per season over its last 1, 3 and
 * 10 seasons (see {@link ndtMomentum}). The UI shows the 3-year and 10-year EMA
 * ({@link ndtMacd}) rather than simple averages.
 */
export interface NdtMomentum {
  /** Points in the latest season alone. */
  last1: number
  /** 3-year EMA of yearly strength. */
  last3: number
  /** 10-year EMA of yearly strength. */
  last10: number
  /** The latest season in the table (the year its NDT is, or will be, held). */
  through: number
  /** Whether that latest season is the one under way, counted only through the live rankings. */
  partial: boolean
  /** Seasons since the school first scored, up to 10: how many seasons the 10-year EMA actually spans. */
  seasons: number
}

/**
 * KaTeX (no delimiters) for the school-row MACD: short (3-season) minus long
 * (10-season) average points, computed as the difference between the 3-year and
 * 10-year EMA of yearly strength, the same short−long structure as classic MACD.
 */
export const NDT_MACD_TEX = String.raw`\mathrm{MACD} = \bar{P}_{3} - \bar{P}_{10}`

/**
 * School MACD from the 3-year and 10-year EMA of yearly strength:
 * 3-year EMA minus 10-year EMA ({@link NDT_MACD_TEX}).
 */
export function ndtMacd(momentum: Pick<NdtMomentum, "last3" | "last10">): number {
  return round2(momentum.last3 - momentum.last10)
}

/** One ranked row: a team or a school. */
export interface NdtPointsRow {
  /** Stable id: the school for a school row, school plus last names for a team. */
  key: string
  /** NDT school name, e.g. `"Georgetown University (DC)"`. */
  school: string
  /** The debaters as the NDT spells them (`"Andrew Arsht & Andrew Markoff"`); empty for a school row. */
  team: string
  total: number
  parts: Record<NdtPointsPart, number>
  counts: NdtPointsCounts
  /** First and last NDT season the row scored in (the year the NDT was held). */
  firstYear: number
  lastYear: number
  /** The team's place in this season's live rankings, when it is in the top 100. */
  seasonRank?: number
  /**
   * A team's debaters' partnerships with other partners, best first, each
   * adding all its points to this team (the `partners` part). Empty for a
   * school row or a pair who only debated together.
   */
  sidePartnerships?: NdtSidePartnership[]
  /**
   * The team's debaters' high school TOC and NDCA policy results (with any partner),
   * oldest first, adding the `highSchool` part. Empty when none match.
   */
  highSchool?: NdtHighSchoolResult[]
  /** A school row's {@link NdtMomentum}; teams and debaters have none. */
  momentum?: NdtMomentum
  /**
   * Program momentum (−9..+9) from share-normalized yearly NDT points
   * ({@link module:program-momentum}); school rows only, omitted when history
   * is too short. Distinct from {@link momentum}'s 1·3·10 averages.
   */
  programMomentum?: ProgramMomentum
}

/** The high school national championships a college debater's results come from. */
export type HighSchoolTournament = "TOC" | "NDCA"

/** One high school Tournament of Champions or NDCA policy result of a team's debater. */
export interface NdtHighSchoolResult {
  tournament: HighSchoolTournament
  year: number
  place: TocPlace | NdcaPlace
  /** The NDCA speaker place, for `"Speaker"`. */
  rank?: number
  school: string
  /** The team's debater the result belongs to. */
  debater: string
  /** Their high school partner(s), empty for a top speaker award. */
  partners: string[]
  /** What the result adds: its {@link HS_TOC_POINTS} / {@link hsNdcaPoints} points times the `highSchool` multiplier. */
  points: number
}

/**
 * Points for a TOC policy result, well under the NDT's (an NDT title is 30):
 * the high school circuit's national championship counts a third as much.
 */
export const HS_TOC_POINTS: Record<Exclude<TocPlace, "Speaker">, number> = {
  Champion: 10,
  "Co-champion": 10,
  "Runner-up": 6,
  /** As an NDCA semifinalist ({@link HS_NDCA_FINISH_POINTS}). */
  Semifinalist: 4,
  "Top speaker": 4,
}

/** Base points (before the `highSchool` multiplier) for a TOC policy result; speaker places below first score as the NDCA's. */
export function hsTocPoints(result: Pick<TocResult, "place" | "rank">): number {
  if (result.place === "Speaker") {
    return HS_NDCA_SPEAKER_POINTS.find((tier) => (result.rank ?? Infinity) <= tier.maxRank)?.points ?? 0
  }
  return HS_TOC_POINTS[result.place]
}

/**
 * Points for an NDCA national championship title or top speaker award: the
 * same as a TOC result, since the NDCA is the high school circuit's other
 * national championship. The NDCA list has no runners-up.
 */
export const HS_NDCA_POINTS: Record<"Champion" | "Co-champion" | "Top speaker", number> = {
  Champion: HS_TOC_POINTS.Champion,
  "Co-champion": HS_TOC_POINTS["Co-champion"],
  "Top speaker": HS_TOC_POINTS["Top speaker"],
}

/**
 * Points for an NDCA elimination finish below the title: a finalist scores as
 * a TOC runner-up (6, a third of an NDT final's 18), and each earlier round a
 * third of the NDT's points for it ({@link STRENGTH_WEIGHTS}.ndtElim: semis
 * 12, quarters 8, octas 5, doubles 3), to the nearest half point.
 */
export const HS_NDCA_FINISH_POINTS: Record<NdcaElimFinish, number> = {
  Finalist: HS_TOC_POINTS["Runner-up"],
  Semifinalist: 4,
  Quarterfinalist: 2.5,
  Octafinalist: 1.5,
  "Double-octafinalist": 1,
}

/**
 * Points for an NDCA speaker place below first, by place, in the NDT speaker
 * tiers ({@link STRENGTH_WEIGHTS}.speaker) scaled down like the top speaker's 4.
 */
export const HS_NDCA_SPEAKER_POINTS: { maxRank: number; points: number }[] = [
  { maxRank: 5, points: 2 },
  { maxRank: 10, points: 1 },
  { maxRank: 20, points: 0.5 },
]

/** Base points (before the `highSchool` multiplier) for an NDCA policy result. */
export function hsNdcaPoints(result: Pick<NdcaResult, "place" | "rank">): number {
  if (result.place === "Speaker") {
    return HS_NDCA_SPEAKER_POINTS.find((tier) => (result.rank ?? Infinity) <= tier.maxRank)?.points ?? 0
  }
  if (result.place in HS_NDCA_FINISH_POINTS) return HS_NDCA_FINISH_POINTS[result.place as NdcaElimFinish]
  return HS_NDCA_POINTS[result.place as keyof typeof HS_NDCA_POINTS]
}

/** How a high school result reads after its tournament: `"champion"`, `"quarterfinalist"`, `"5th speaker"`. */
export function highSchoolPlaceLabel(result: Pick<NdtHighSchoolResult, "place" | "rank">): string {
  return ndcaPlaceLabel(result as Pick<NdcaResult, "place" | "rank">).toLowerCase()
}

/** Another partnership of one of a team's debaters, credited at {@link SIDE_PARTNERSHIP_SHARE}. */
export interface NdtSidePartnership {
  key: string
  school: string
  /** The side pair as the NDT spells them, e.g. `"Peyton Lee & Arjun Vellayappan"`. */
  team: string
  /** The debater the two teams share. */
  debater: string
  /** The side pair's own points. */
  total: number
  /** {@link total} times {@link SIDE_PARTNERSHIP_SHARE}: what it adds to the team. */
  credit: number
  firstYear: number
  lastYear: number
}

/** Share of a side partnership's points a debater's other team gets. */
export const SIDE_PARTNERSHIP_SHARE = NDT_POINTS_MULTIPLIERS.partners

/**
 * How the table ranks people rather than schools:
 * - `debaters`: each debater on their own, with every partnership's NDT
 *   points in full, their own speaker awards and their own high school results;
 * - `teams`: each debater's best partnership, plus a share of their other
 *   partnerships ({@link SIDE_PARTNERSHIP_SHARE}) and their high school results;
 * - `strict`: every partnership on only what that pair did together at the
 *   NDT, with nothing from other partners or high school.
 */
export type NdtRankingMode = "debaters" | "teams" | "strict"

/** The modes in the order the picker lists them, with their labels. */
export const NDT_RANKING_MODES: { key: NdtRankingMode; label: string; noun: string }[] = [
  { key: "debaters", label: "Individual debaters", noun: "Debaters" },
  { key: "teams", label: "Teams, with partners' points", noun: "Teams" },
  { key: "strict", label: "Teams, strictly together", noun: "Teams" },
]

/** One team in the season under way's live college rankings. */
export interface NdtCurrentSeasonEntry {
  rank: number
  /** School as the rankings spell it, e.g. `"Michigan"`. */
  school: string
  /** Team code, e.g. `"Barrett & Song"`. */
  name: string
  /** The debaters' full names, when the rankings have them. */
  debaters?: string[]
}

/** The season under way: its year (the year its NDT is held) and its live college rankings. */
export interface NdtCurrentSeason {
  year: number
  entries: readonly NdtCurrentSeasonEntry[]
}

/** The ranked table: teams and schools, best first. */
export interface NdtAllSeasonsTable {
  /** Each debater's best partnership, with side partnerships and high school ({@link NdtRankingMode} `teams`). */
  teams: NdtPointsRow[]
  /** Every partnership on its own NDT results only (`strict`). */
  strictTeams: NdtPointsRow[]
  /**
   * Every debater on their own (`debaters`); `team` is the debater's name and
   * `sidePartnerships` lists every partnership they had, each credited in full.
   */
  debaters: NdtPointsRow[]
  schools: NdtPointsRow[]
  /**
   * Schools re-ranked by points over the last decade window
   * ({@link decadeFrom} through the latest scored season). Same rows as
   * {@link schools} with totals for that span; order is decade points.
   */
  decadeSchools: NdtPointsRow[]
  /** First season year of {@link decadeSchools}. */
  decadeFrom: number
}

/** `"Kieran Lawless & Zidao Wang (Rank: 11 )"` → `"Kieran Lawless & Zidao Wang"`. */
export function cleanTeamName(team: string): string {
  return team.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim()
}

/** Debater display names from `"A B & C D"`. */
function debaterNames(team: string): string[] {
  return cleanTeamName(team)
    .split(/\s*(?:&|\/| and )\s*/i)
    .map((name) => name.trim())
    .filter(Boolean)
}

/** The debaters of `"A B & C D"`, each normalized to a slug: `["a-b", "c-d"]`. */
function debaters(team: string): string[] {
  return debaterNames(team).map((name) => profileSlug(name)).filter(Boolean)
}

/** Id of a pair at a school, the same whichever order the names come in. */
export function ndtTeamKey(school: string, team: string): string {
  const lasts = debaters(team).map((name) => name.split("-").at(-1) ?? name)
  return `${school}|${lasts.sort().join("+")}`
}

const emptyParts = (): Record<NdtPointsPart, number> => ({
  elims: 0,
  copeland: 0,
  bids: 0,
  speakers: 0,
  season: 0,
  partners: 0,
  highSchool: 0,
})
const emptyCounts = (): NdtPointsCounts => ({ titles: 0, elims: 0, copeland: 0, bids: 0, speakerAwards: 0, ranked: 0 })
/** Two decimals: a quarter-credit side partnership can add 24.25. */
const round2 = (value: number) => Math.round(value * 100) / 100

/** School name without its state tag, for display: `"Harvard University (MA)"` → `"Harvard University"`. */
export function ndtSchoolDisplayName(school: string): string {
  return school.replace(/\s*\([^)]*\)\s*$/, "")
}

/** Points for a team's deepest round at one NDT. */
export function ndtElimPoints(round: string | undefined): number {
  return STRENGTH_WEIGHTS.ndtElim[round ?? ""] ?? 0
}

/**
 * Ranks every team and school in the NDT history by all-seasons points.
 *
 * @param history - The NDT's school history (`data/ndt-school-history.json`).
 * @param tocResults - TOC results to credit debaters' high school policy record from.
 * @param ndcaResults - NDCA national championship policy results, likewise.
 * @param currentSeason - The season under way and its live college rankings;
 *   ignored once the history has that season's NDT.
 * @returns Teams and schools, each sorted by points, highest first; ties
 *   break by more titles, then by name.
 */
export function buildNdtAllSeasons(
  history: NdtSchoolHistory[],
  tocResults: readonly TocResult[] = TOC_HISTORY,
  ndcaResults: readonly NdcaResult[] = NDCA_POLICY_HISTORY,
  currentSeason?: NdtCurrentSeason | null,
): NdtAllSeasonsTable {
  const seasonBySchool = currentSeasonBySchool(history, currentSeason)
  const currentSeasonCounted = seasonBySchool.size > 0
  const scored = [...history, ...[...seasonBySchool.keys()].filter((name) => !history.some((s) => s.school === name)).map(rankingsOnlySchool)]
  const teams = new Map<string, NdtPointsRow>()
  const schools: NdtPointsRow[] = []
  /** Each school's points by season, the same weighted points that add up to its total. */
  const schoolSeasons = new Map<NdtPointsRow, Map<number, number>>()
  /** Each debater's own speaker awards, by `school|slug`, for the debater ranking. */
  const speakerByDebater = new Map<string, { points: number; count: number; years: number[] }>()

  for (const school of scored) {
    const schoolRow: NdtPointsRow = {
      key: school.school,
      school: school.school,
      team: "",
      total: 0,
      parts: emptyParts(),
      counts: emptyCounts(),
      firstYear: Infinity,
      lastYear: -Infinity,
    }
    const seasonPoints = new Map<number, number>()
    schoolSeasons.set(schoolRow, seasonPoints)
    /** Team keys per year, with each debater's slug, for crediting speaker awards. */
    const rosters = new Map<number, Map<string, string[]>>()

    const teamRow = (team: string, year: number): NdtPointsRow => {
      const key = ndtTeamKey(school.school, team)
      const roster = rosters.get(year) ?? new Map<string, string[]>()
      rosters.set(year, roster)
      roster.set(key, debaters(team))
      let row = teams.get(key)
      if (!row) {
        row = {
          key,
          school: school.school,
          team: cleanTeamName(team),
          total: 0,
          parts: emptyParts(),
          counts: emptyCounts(),
          firstYear: Infinity,
          lastYear: -Infinity,
        }
        teams.set(key, row)
      }
      return row
    }

    const score = (rows: NdtPointsRow[], year: number, part: NdtPointsPart, points: number, count: keyof NdtPointsCounts) => {
      for (const row of rows) {
        row.counts[count] += 1
        if (!points) continue
        const weighted = points * NDT_POINTS_MULTIPLIERS[part] * ndtEraMultiplier(year)
        row.parts[part] += weighted
        row.total += weighted
        if (row === schoolRow) seasonPoints.set(year, (seasonPoints.get(year) ?? 0) + weighted)
        row.firstYear = Math.min(row.firstYear, year)
        row.lastYear = Math.max(row.lastYear, year)
      }
    }

    // A team's deepest round at each NDT; a title the elim list missed is a Champion elim.
    const deepest = new Map<string, { team: string; year: number; round: string }>()
    const elims = [
      ...school.elims.map((elim) => ({ ...elim, round: elim.round ?? "" })),
      ...school.championships.map((title) => ({ ...title, round: "Champion" })),
    ]
    for (const elim of elims) {
      const id = `${elim.year}|${ndtTeamKey(school.school, elim.team)}`
      const seen = deepest.get(id)
      if (!seen || ndtElimPoints(elim.round) > ndtElimPoints(seen.round)) deepest.set(id, elim)
    }
    for (const elim of deepest.values()) {
      const rows = [teamRow(elim.team, elim.year), schoolRow]
      score(rows, elim.year, "elims", ndtElimPoints(elim.round), "elims")
      if (elim.round === "Champion") for (const row of rows) row.counts.titles += 1
    }
    for (const winner of school.copelandWinners) {
      score([teamRow(winner.team, winner.year), schoolRow], winner.year, "copeland", STRENGTH_WEIGHTS.copeland, "copeland")
    }
    for (const bid of school.atLargeBids) {
      score([teamRow(bid.team, bid.year), schoolRow], bid.year, "bids", STRENGTH_WEIGHTS.firstRoundBid, "bids")
    }
    for (const award of school.speakerAwards) {
      const speaker = profileSlug(award.speaker)
      const own = speakerByDebater.get(`${school.school}|${speaker}`) ?? { points: 0, count: 0, years: [] }
      own.count += 1
      own.points += speakerPoints(award.rank) * NDT_POINTS_MULTIPLIERS.speakers * ndtEraMultiplier(award.year)
      if (speakerPoints(award.rank)) own.years.push(award.year)
      speakerByDebater.set(`${school.school}|${speaker}`, own)
      const onTeams = [...(rosters.get(award.year) ?? new Map<string, string[]>())].filter(([, names]) =>
        names.includes(speaker),
      )
      const rows = onTeams.length === 1 ? [teams.get(onTeams[0][0])!, schoolRow] : [schoolRow]
      score(rows, award.year, "speakers", speakerPoints(award.rank), "speakerAwards")
    }
    const seasonEntries = seasonBySchool.get(school.school) ?? []
    const fullNames = seasonEntries.length ? fullNamesByLastName(school, currentSeason!.year - COLLEGE_CAREER_SEASONS) : new Map<string, string | null>()
    for (const entry of seasonEntries) {
      const team = teamRow(seasonTeamName(entry, fullNames), currentSeason!.year)
      team.seasonRank = Math.min(team.seasonRank ?? Infinity, entry.rank)
      score([team, schoolRow], currentSeason!.year, "season", rankingPoints(entry.rank), "ranked")
    }

    if (schoolRow.total > 0) schools.push(schoolRow)
  }

  const seasons = [...new Set([...schoolSeasons.values()].flatMap((points) => [...points].filter(([, value]) => value > 0).map(([year]) => year)))].sort(
    (a, b) => a - b,
  )
  const pointsTable = new Map<string, Map<number, number>>()
  for (const [row, points] of schoolSeasons) pointsTable.set(row.school, points)
  const programMomentumBySchool = latestProgramMomentum(pointsTable)
  const latestYear = seasons.at(-1) ?? 0
  const decadeFrom = latestYear ? latestYear - 9 : 0
  for (const row of schools) {
    row.momentum = ndtMomentum(schoolSeasons.get(row)!, seasons, currentSeasonCounted ? currentSeason!.year : null)
    const programMomentum = programMomentumBySchool.get(row.school)
    if (programMomentum) row.programMomentum = programMomentum
  }

  const finish = (rows: NdtPointsRow[]) => {
    for (const row of rows) {
      row.total = round2(row.total)
      for (const { key } of NDT_POINTS_PARTS) row.parts[key] = round2(row.parts[key])
    }
    return rows.sort(
      (a, b) =>
        b.total - a.total ||
        b.counts.titles - a.counts.titles ||
        a.school.localeCompare(b.school) ||
        a.team.localeCompare(b.team),
    )
  }

  const teamRows = finish([...teams.values()].filter((row) => row.total > 0))
  // Every partnership each debater had (at one school), from their own points.
  const byDebater = new Map<string, { name: string; rows: NdtPointsRow[] }>()
  for (const row of teamRows) {
    for (const name of debaterNames(row.team)) {
      const id = `${row.school}|${profileSlug(name)}`
      const entry = byDebater.get(id) ?? { name, rows: [] }
      entry.rows.push(row)
      byDebater.set(id, entry)
    }
  }
  const debaterIds = (row: NdtPointsRow) => debaterNames(row.team).map((name) => `${row.school}|${profileSlug(name)}`)
  // A partnership is ranked only when it is the best one (rows are already sorted) of both its debaters;
  // any other shows under the ranked teams it adds to.
  const highSchoolOf = highSchoolIndex(tocResults, ndcaResults)
  const ranked = teamRows.filter((row) => debaterIds(row).every((id) => byDebater.get(id)?.rows[0] === row))
  const withSides = ranked.map((row) => {
    const sides: NdtSidePartnership[] = []
    for (const id of debaterIds(row)) {
      const entry = byDebater.get(id)
      for (const other of entry?.rows ?? []) {
        if (other === row || sides.some((side) => side.key === other.key)) continue
        sides.push({
          key: other.key,
          school: other.school,
          team: other.team,
          debater: entry!.name,
          total: other.total,
          credit: round2(other.total * SIDE_PARTNERSHIP_SHARE),
          firstYear: other.firstYear,
          lastYear: other.lastYear,
        })
      }
    }
    const highSchool = debaterNames(row.team).flatMap((name) => highSchoolOf(name))
    if (!sides.length && !highSchool.length) return row
    sides.sort((a, b) => b.total - a.total)
    highSchool.sort((a, b) => a.year - b.year || a.tournament.localeCompare(b.tournament) || a.debater.localeCompare(b.debater))
    const bonus = round2(sides.reduce((sum, side) => sum + side.credit, 0))
    const hsPoints = round2(highSchool.reduce((sum, result) => sum + result.points, 0))
    return {
      ...row,
      total: round2(row.total + bonus + hsPoints),
      parts: { ...row.parts, partners: bonus, highSchool: hsPoints },
      ...(sides.length ? { sidePartnerships: sides } : {}),
      ...(highSchool.length ? { highSchool } : {}),
    }
  })
  // Each debater on their own: every partnership's NDT results in full, but only their own speaker awards.
  const debaterRows = [...byDebater].map(([id, { name, rows }]) => {
    const parts = emptyParts()
    const counts = emptyCounts()
    let firstYear = Infinity
    let lastYear = -Infinity
    for (const team of rows) {
      for (const key of ["elims", "copeland", "bids", "season"] as const) parts[key] += team.parts[key]
      for (const key of ["titles", "elims", "copeland", "bids", "ranked"] as const) counts[key] += team.counts[key]
      if (team.parts.elims || team.parts.copeland || team.parts.bids || team.parts.season) {
        firstYear = Math.min(firstYear, team.firstYear)
        lastYear = Math.max(lastYear, team.lastYear)
      }
    }
    const speakers = speakerByDebater.get(id)
    if (speakers) {
      parts.speakers = speakers.points
      counts.speakerAwards = speakers.count
      for (const year of speakers.years) {
        firstYear = Math.min(firstYear, year)
        lastYear = Math.max(lastYear, year)
      }
    }
    const highSchool = highSchoolOf(name)
    parts.highSchool = highSchool.reduce((sum, result) => sum + result.points, 0)
    const school = rows[0].school
    const row: NdtPointsRow = {
      key: id,
      school,
      team: name,
      total: NDT_POINTS_PARTS.reduce((sum, { key }) => sum + parts[key], 0),
      parts,
      counts,
      firstYear,
      lastYear,
      sidePartnerships: rows.map((team) => ({
        key: team.key,
        school: team.school,
        team: team.team,
        debater: name,
        total: team.total,
        credit: team.total,
        firstYear: team.firstYear,
        lastYear: team.lastYear,
      })),
      ...(highSchool.length ? { highSchool } : {}),
    }
    return row
  })

  const finishedSchools = finish(schools)
  const decadeSchools = finish(
    schools
      .map((row) => {
        const points = schoolSeasons.get(row)!
        let total = 0
        for (const [year, value] of points) if (year >= decadeFrom && year <= latestYear) total += value
        if (total <= 0) return null
        return { ...row, total }
      })
      .filter((row): row is NdtPointsRow => row !== null),
  )

  return {
    teams: finish(withSides),
    strictTeams: teamRows,
    debaters: finish(debaterRows.filter((row) => row.total > 0)),
    schools: finishedSchools,
    decadeSchools,
    decadeFrom,
  }
}

/**
 * A school's momentum windows: average points per season over the latest 1, 3
 * and 10 seasons, scored like its total (so seasons before 2000 count 0.6×).
 * The rankings UI surfaces {@link ndtMacd} from these windows.
 *
 * - A season is one in which some school has points, so a year with no results
 *   in the data (an NDT not yet loaded) is skipped, not counted as a zero for
 *   everyone. A season the school sat out in counts as 0, so a school that
 *   has faded shows it.
 * - A window reaches back no further than the school's first scoring season: a
 *   school with 2 seasons has the same 3- and 10-season average, over its 2
 *   (never padded with zeros for years before it existed).
 * - The season under way counts as the latest season at the points it has so
 *   far (live rankings, no projection), flagged by `partial`.
 *
 * @param points - The school's points by season year.
 * @param seasons - Every season in the table, oldest first.
 * @param underway - The season year under way and counted through the live rankings, or `null`.
 */
/**
 * Exponential moving average (pandas `ewm(span=N, adjust=False).mean()`).
 * Recursively applies `alpha * value + (1 - alpha) * previous EMA`, seeded with the
 * first season's points.
 */
function computeEMA(values: readonly number[], alpha: number): number[] {
  if (values.length === 0) return [];
  const out: number[] = [values[0]!];
  for (let i = 1; i < values.length; i++) {
    out.push(alpha * values[i]! + (1 - alpha) * out[i - 1]!);
  }
  return out;
}

export function ndtMomentum(points: ReadonlyMap<number, number>, seasons: readonly number[], underway: number | null = null): NdtMomentum {
  const first = seasons.find((year) => (points.get(year) ?? 0) > 0) ?? Infinity
  const active = seasons.filter((year) => year >= first)
  const through = seasons.at(-1) ?? NaN
  if (active.length === 0) {
    return { last1: 0, last3: 0, last10: 0, through, partial: false, seasons: 0 }
  }
  const last1 = points.get(active[active.length - 1]) ?? 0
  const fastAlpha = 2 / (3 + 1) // 0.5 for a 3-year EMA
  const slowAlpha = 2 / (10 + 1) // 2/11 for a 10-year EMA
  const ptsSeries = [...active].map((year) => (points.get(year) ?? 0))
  const emaFast = computeEMA(ptsSeries, fastAlpha)
  const emaSlow = computeEMA(ptsSeries, slowAlpha)
  return {
    last1,
    last3: round2(emaFast[emaFast.length - 1]),
    last10: round2(emaSlow[emaSlow.length - 1]),
    through,
    partial: underway !== null && through === underway,
    seasons: Math.min(active.length, 10),
  }
}

/**
 * The season under way's top-100 teams grouped by the NDT school they belong
 * to (the rankings' spelling for a school the NDT history doesn't list).
 * Empty without a season, or once the history has that season's NDT.
 */
function currentSeasonBySchool(
  history: NdtSchoolHistory[],
  season: NdtCurrentSeason | null | undefined,
): Map<string, NdtCurrentSeasonEntry[]> {
  const bySchool = new Map<string, NdtCurrentSeasonEntry[]>()
  if (!season || season.year <= latestNdtYear(history)) return bySchool
  const resolved = new Map<string, string>()
  for (const entry of season.entries) {
    if (!rankingPoints(entry.rank)) continue
    let school = resolved.get(entry.school)
    if (school === undefined) {
      school = findNdtSchoolHistory(history, entry.school)?.school ?? entry.school
      resolved.set(entry.school, school)
    }
    const list = bySchool.get(school) ?? []
    list.push(entry)
    bySchool.set(school, list)
  }
  return bySchool
}

/** The last year any NDT result in the history is from. */
export function latestNdtYear(history: NdtSchoolHistory[]): number {
  let latest = -Infinity
  for (const school of history) {
    for (const list of [school.years.map((year) => ({ year })), school.elims, school.championships, school.atLargeBids, school.speakerAwards]) {
      for (const { year } of list) latest = Math.max(latest, year)
    }
  }
  return latest
}

/** An empty NDT record for a school only the current rankings list. */
function rankingsOnlySchool(school: string): NdtSchoolHistory {
  return { school, years: [], elims: [], championships: [], atLargeBids: [], copelandWinners: [], speakerAwards: [], coachingAwards: [] }
}

/** How many seasons back a current debater's earlier NDT results can be: a college career. */
const COLLEGE_CAREER_SEASONS = 5

/**
 * Each last name (slugged) on a school's NDT teams from `sinceYear` on, mapped
 * to the debater's full name, or `null` when two of its debaters share it.
 */
function fullNamesByLastName(school: NdtSchoolHistory, sinceYear: number): Map<string, string | null> {
  const byLast = new Map<string, string | null>()
  const teams = [...school.elims, ...school.championships, ...school.atLargeBids, ...school.copelandWinners].filter(
    ({ year }) => year >= sinceYear,
  )
  for (const name of new Set(teams.flatMap(({ team }) => debaterNames(team)))) {
    const last = profileSlug(name).split("-").at(-1) ?? ""
    if (!last) continue
    const seen = byLast.get(last)
    byLast.set(last, seen === undefined || seen === name ? name : null)
  }
  return byLast
}

/**
 * A ranked team's debaters as `"A B & C D"`: the rankings' full names when it
 * has both, else each last name in its code (`"Barrett & Song"`) resolved to
 * the one debater of that school's NDT history with it, else the code itself.
 */
function seasonTeamName(entry: NdtCurrentSeasonEntry, fullNames: Map<string, string | null>): string {
  const names = (entry.debaters ?? []).map((name) => name.trim()).filter(Boolean)
  if (names.length === 2) return names.join(" & ")
  const lasts = debaterNames(entry.name)
  const resolved = lasts.map((last) => fullNames.get(profileSlug(last)) ?? last)
  return lasts.length ? resolved.join(" & ") : entry.name
}

/** `"A & B, C"` → `["A", "B", "C"]`. */
function hsNames(competitors: string): string[] {
  return competitors
    .split(/\s*(?:&|,|\/| and )\s*/i)
    .map((name) => name.trim())
    .filter(Boolean)
}

/** A high school name's slug, as the NDT spells the same debater ({@link NDCA_NAME_ALIASES}). */
function hsSlug(name: string): string {
  return profileSlug(NDCA_NAME_ALIASES[name] ?? name)
}

/**
 * Every debater named in the high school TOC and NDCA policy results, once
 * each, spelled as the NDT would ({@link NDCA_NAME_ALIASES}), in first-seen order.
 */
export function highSchoolDebaterNames(
  tocResults: readonly TocResult[] = TOC_HISTORY,
  ndcaResults: readonly NdcaResult[] = NDCA_POLICY_HISTORY,
): string[] {
  const names = new Map<string, string>()
  const competitors = [
    ...tocResults.filter((result) => result.event === "Policy" && !result.partialNames).map((result) => result.competitors),
    ...ndcaResults.filter((result) => !result.partialNames).map((result) => result.competitors),
  ]
  for (const name of competitors.flatMap(hsNames)) {
    const slug = hsSlug(name)
    if (slug && !names.has(slug)) names.set(slug, NDCA_NAME_ALIASES[name] ?? name)
  }
  return [...names.values()]
}

/**
 * Indexes high school TOC and NDCA policy results by debater, returning a
 * lookup from a debater's name (as the NDT spells it) to their results, oldest
 * first, each naming the debater's high school partner(s) and the points it
 * adds.
 *
 * @param tocResults - TOC results; only policy ones count.
 * @param ndcaResults - NDCA policy titles, top speakers, elim finishes and speaker places.
 */
export function highSchoolIndex(
  tocResults: readonly TocResult[] = TOC_HISTORY,
  ndcaResults: readonly NdcaResult[] = NDCA_POLICY_HISTORY,
): (debater: string) => NdtHighSchoolResult[] {
  type HsResult = Omit<NdtHighSchoolResult, "debater" | "partners"> & { competitors: string }
  const hsResults: HsResult[] = [
    ...tocResults
      .filter((result) => result.event === "Policy" && !result.partialNames)
      .map((result) => ({
        tournament: "TOC" as const,
        year: result.year,
        place: result.place,
        ...(result.rank !== undefined ? { rank: result.rank } : {}),
        school: result.school,
        competitors: result.competitors,
        points: hsTocPoints(result) * NDT_POINTS_MULTIPLIERS.highSchool * ndtEraMultiplier(result.year),
      })),
    ...ndcaResults
      .filter((result) => !result.partialNames)
      .map((result) => ({
        tournament: "NDCA" as const,
        year: result.year,
        place: result.place,
        ...(result.rank !== undefined ? { rank: result.rank } : {}),
        school: result.school,
        competitors: result.competitors,
        points: hsNdcaPoints(result) * NDT_POINTS_MULTIPLIERS.highSchool * ndtEraMultiplier(result.year),
      })),
  ]
  const byDebater = new Map<string, HsResult[]>()
  for (const result of hsResults) {
    for (const name of hsNames(result.competitors)) {
      const list = byDebater.get(hsSlug(name)) ?? []
      list.push(result)
      byDebater.set(hsSlug(name), list)
    }
  }
  return (debater) =>
    (byDebater.get(profileSlug(debater)) ?? [])
      .map(({ competitors, ...result }) => ({
        ...result,
        debater,
        partners: hsNames(competitors).filter((other) => hsSlug(other) !== profileSlug(debater)),
      }))
      .sort((a, b) => a.year - b.year || a.tournament.localeCompare(b.tournament))
}

/** 1-based ranks for sorted rows; equal totals share a rank. */
export function rowRanks(rows: NdtPointsRow[]): number[] {
  const ranks: number[] = []
  rows.forEach((row, index) => {
    ranks.push(index > 0 && rows[index - 1].total === row.total ? ranks[index - 1] : index + 1)
  })
  return ranks
}
