/**
 * @fileoverview Past seasons of the "Who debated whom" graph: the compact
 * per-season files under `data/head-to-head/<format>/<season>.json` that
 * `bun run sync-h2h-history` writes from Tabroom, and their decoding into the
 * {@link RankingEntry} nodes and {@link HeadToHeadRound} links the shared
 * `buildHeadToHeadNetwork` draws.
 *
 * Each file is self-contained: the season's best-ranked teams as the ranking
 * source of that season ranked them (Extinction.GG's Elo for PF, LD, HS
 * Policy and College Policy; the NPDL's points for Parli), and every round
 * two of them debated each other, keyed by index so the files stay small.
 *
 * React-free and runtime-agnostic: the sync writes this shape and the UI
 * reads it.
 * @module @debate-ai/rankings/leaderboard/network/headToHeadSeasons
 */

import type { RankingDatasetId, RankingEntry } from "../../types"
import { tabroomRoundUrl, type HeadToHeadRound } from "./headToHeadNetwork"

/** The major formats with a "Who debated whom" graph. */
export type HeadToHeadFormat = "pf" | "ld" | "policy" | "college" | "parli"

export const HEAD_TO_HEAD_FORMATS: readonly HeadToHeadFormat[] = ["pf", "ld", "policy", "college", "parli"]

export const HEAD_TO_HEAD_FORMAT_LABELS: Record<HeadToHeadFormat, string> = {
  pf: "Public Forum",
  ld: "Lincoln-Douglas",
  policy: "HS Policy",
  college: "College Policy",
  parli: "HS Parli",
}

/** The format each rankings dataset's graph draws (LD's Sep–Oct slice shares LD's seasons). */
export const HEAD_TO_HEAD_FORMAT_BY_DATASET: Record<RankingDatasetId, HeadToHeadFormat> = {
  hspf: "pf",
  hsld: "ld",
  hsld_sepoct: "ld",
  hscx: "policy",
  cpd: "college",
}

/** How many seasons before the current one the season select offers. */
export const HEAD_TO_HEAD_PRIOR_SEASONS = 10

/** Most teams a season file keeps (the graph draws the top 50). */
export const HEAD_TO_HEAD_TEAM_LIMIT = 100

/** The current season year, then the {@link HEAD_TO_HEAD_PRIOR_SEASONS} before it, newest first. */
export function headToHeadSeasonYears(current: number): number[] {
  return Array.from({ length: HEAD_TO_HEAD_PRIOR_SEASONS + 1 }, (_, i) => current - i)
}

/** `2026` → `"2025-26"`. */
export function headToHeadSeasonLabel(year: number): string {
  return `${year - 1}-${String(year % 100).padStart(2, "0")}`
}

/** `"2025-26"` → `2026`; `null` for anything else. */
export function headToHeadSeasonYear(label: string): number | null {
  const m = label.match(/^(\d{4})-(\d{2})$/)
  return m ? Number(m[1]) + 1 : null
}

/**
 * A pairing's result: unknown, a side's win read from ballots, or a side's
 * win inferred from who advanced to the next elimination round.
 */
export const RESULT = { unknown: 0, aff: 1, neg: 2, affInferred: 3, negInferred: 4 } as const
export type PairingResult = (typeof RESULT)[keyof typeof RESULT]

/** `[school, name, rank, rating, state]`; `state` is a two-letter code or `""`. */
export type SeasonTeam = [school: string, name: string, rank: number, rating: number, state: string]
/** `[Tabroom tournament id or folder slug, name]`. */
export type SeasonTournament = [id: string, name: string]
/** `[tournament index, label, elim (1) or prelim (0), Tabroom round id or ""]`. */
export type SeasonRound = [tournament: number, label: string, elim: 0 | 1, roundId: string]
/** `[round index, aff (gov) team index, neg (opp) team index, result]`. */
export type SeasonPairing = [round: number, aff: number, neg: number, result: PairingResult]

/** What the sync could and could not read for a season. */
export interface SeasonCoverage {
  /** Tournaments on the season's list (bid list, circuit calendar, championship). */
  tournaments: number
  /** Tournaments that gave at least one pairing. */
  synced: number
  /** Tournaments whose pairings Tabroom serves only to a signed-in session. */
  loginRequired: number
  /** Tournaments with no event of the format, or nothing posted. */
  empty: number
  /** Pairings read before keeping only those between two kept teams. */
  pairingsRead: number
}

/** One `data/head-to-head/<format>/<season>.json`. */
export interface HeadToHeadSeasonFile {
  v: 1
  format: HeadToHeadFormat
  /** Season year (the year the season ends in). */
  season: number
  /** ISO time of the sync. */
  fetchedAt: string
  /** Where the winners came from: every round's ballots, public pages only (elims inferred), or both. */
  results: "ballots" | "public" | "mixed"
  /** What ranked the teams, for the graph's note. */
  rankedBy: string
  /** Where the rounds came from, for the graph's note. */
  sources: string[]
  teams: SeasonTeam[]
  tournaments: SeasonTournament[]
  rounds: SeasonRound[]
  pairings: SeasonPairing[]
  coverage: SeasonCoverage
}

/** `data/head-to-head/index.json`: each synced season's size, so the season select knows which hold rounds without loading them. */
export type HeadToHeadSeasonIndex = Partial<
  Record<HeadToHeadFormat, Record<string, { pairings: number; teams: number; tournaments: number; results: HeadToHeadSeasonFile["results"] }>>
>

/** Node id of a season file's team. */
export function seasonTeamKey(format: HeadToHeadFormat, season: number, index: number): string {
  return `h2h-${format}-${season}-${index}`
}

/** A season file's teams as graph entries and its pairings as graph rounds. */
export interface DecodedSeason {
  entries: RankingEntry[]
  rounds: HeadToHeadRound[]
  /** Pairings with a known winner. */
  known: number
}

/** Decodes a season file for `buildHeadToHeadNetwork` (with `keyOf: (e) => e.hash`). */
export function decodeHeadToHeadSeason(file: HeadToHeadSeasonFile): DecodedSeason {
  const entries = file.teams.map(([school, name, rank, rating, state], i): RankingEntry => ({
    rank,
    school,
    name,
    adjustedRating: rating,
    deviation: 0,
    matches: 0,
    rating,
    hash: seasonTeamKey(file.format, file.season, i),
    affWinRate: null,
    negWinRate: null,
    affElimWinRate: null,
    negElimWinRate: null,
    ...(state ? { state } : {}),
  }))
  let known = 0
  const rounds: HeadToHeadRound[] = []
  for (const [roundIndex, a, n, result] of file.pairings) {
    const round = file.rounds[roundIndex]
    const aff = entries[a]?.hash
    const neg = entries[n]?.hash
    if (!round || !aff || !neg || aff === neg) continue
    const [tournamentIndex, label, elim, roundId] = round
    const [tournamentId, tournamentName] = file.tournaments[tournamentIndex] ?? ["", ""]
    const winner =
      result === RESULT.aff || result === RESULT.affInferred ? aff : result === RESULT.neg || result === RESULT.negInferred ? neg : null
    if (winner) known++
    rounds.push({
      aff,
      neg,
      winner,
      tournament: tournamentId,
      tournamentName,
      elim: elim === 1,
      roundLabel: label,
      ...(roundId ? { roundId, url: tabroomRoundUrl(roundId) } : {}),
      ...(result === RESULT.affInferred || result === RESULT.negInferred ? { inferred: true } : {}),
    })
  }
  return { entries, rounds, known }
}

/** Builder for {@link HeadToHeadSeasonFile}: interns teams, tournaments and rounds as pairings are added. */
export class SeasonFileBuilder {
  private readonly teams = new Map<string, SeasonTeam>()
  private readonly tournaments = new Map<string, number>()
  private readonly tournamentList: SeasonTournament[] = []
  private readonly rounds = new Map<string, number>()
  private readonly roundList: SeasonRound[] = []
  private readonly pairings: { round: number; aff: string; neg: string; result: PairingResult }[] = []
  private readonly seen = new Set<string>()

  /** Adds a team under `key`; the first spelling wins. */
  team(key: string, team: SeasonTeam): void {
    if (!this.teams.has(key)) this.teams.set(key, team)
  }

  /**
   * Adds one pairing between two added teams. A pairing already added for the
   * same round (two sources reading one round) is skipped.
   */
  pairing(
    tournament: SeasonTournament,
    round: { label: string; elim: boolean; roundId?: string },
    aff: string,
    neg: string,
    result: PairingResult,
  ): void {
    if (!this.teams.has(aff) || !this.teams.has(neg) || aff === neg) return
    let t = this.tournaments.get(tournament[0])
    if (t === undefined) {
      t = this.tournamentList.push(tournament) - 1
      this.tournaments.set(tournament[0], t)
    }
    const roundKey = round.roundId ? `id:${round.roundId}` : `${t}:${round.label}`
    let r = this.rounds.get(roundKey)
    if (r === undefined) {
      r = this.roundList.push([t, round.label, round.elim ? 1 : 0, round.roundId ?? ""]) - 1
      this.rounds.set(roundKey, r)
    }
    const dedupe = `${r}|${[aff, neg].sort().join("|")}`
    if (this.seen.has(dedupe)) return
    this.seen.add(dedupe)
    this.pairings.push({ round: r, aff, neg, result })
  }

  /** The file, with only teams that debated another kept team, best-ranked first. */
  build(meta: Omit<HeadToHeadSeasonFile, "v" | "teams" | "tournaments" | "rounds" | "pairings">): HeadToHeadSeasonFile {
    const used = new Set(this.pairings.flatMap((p) => [p.aff, p.neg]))
    const keys = [...used].sort((a, b) => this.teams.get(a)![2] - this.teams.get(b)![2] || a.localeCompare(b))
    const index = new Map(keys.map((key, i) => [key, i]))
    return {
      v: 1,
      ...meta,
      teams: keys.map((key) => this.teams.get(key)!),
      tournaments: this.tournamentList,
      rounds: this.roundList,
      pairings: this.pairings.map((p) => [p.round, index.get(p.aff)!, index.get(p.neg)!, p.result]),
    }
  }
}
