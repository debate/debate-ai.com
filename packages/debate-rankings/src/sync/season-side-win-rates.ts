/**
 * @fileoverview Aff / Neg / Aff Elim / Neg Elim win rates for a past season's
 * top-ranked teams, computed from Tabroom ballots (and the rankings
 * submodule's archived Tabroom CSV exports).
 *
 * The live Elo ratings for past seasons carry no side win rates — those only
 * exist in the current season's Bradley-Terry CSVs — so the leaderboard shows
 * "—" for Aff/Neg/Elim on every prior season. This module fills that gap for
 * the top {@link SIDE_WIN_RATE_TEAM_LIMIT} teams when Tabroom results support
 * it: every decided round a top team debated (not only vs other top teams),
 * counting ballot wins the same way `debate-rankings-sync-data`'s Python
 * pipeline does. Inferred elim winners from public pairing pages are kept
 * out so rates stay ballot-backed.
 *
 * Written as `data/season-side-win-rates/<format>/<season>.json` by
 * `season-side-win-rates-cli.ts`, then merged into Extinction.GG past-season
 * loads by {@link mergeSeasonSideWinRates} / `loadRankingDataset`.
 * @module sync/season-side-win-rates
 */

import {
  HEAD_TO_HEAD_FORMAT_BY_DATASET,
  RESULT,
  type HeadToHeadFormat,
  type SeasonCoverage,
} from "../leaderboard/network/headToHeadSeasons"
import type { RankingDatasetId, RankingEntry, SideWinRates } from "../types"
import type { TeamMatcher, TournamentRead } from "./head-to-head-history"
import { debatersKey, schoolSimilarity } from "./sync-toc-bids-sheet"

/** How many top-ranked teams get side win rates (matches the h2h top-100 cut). */
export const SIDE_WIN_RATE_TEAM_LIMIT = 100

/**
 * Formats that have season rankings + Tabroom circuit data for past seasons
 * (Extinction.GG Elo for PF/LD/Policy/College; NPDL points for Parli).
 */
export const SIDE_WIN_RATE_FORMATS: readonly HeadToHeadFormat[] = ["pf", "ld", "policy", "college", "parli"]

/** Dataset id → season-side-win-rates format folder. */
export const SIDE_WIN_RATE_FORMAT_BY_DATASET: Partial<Record<RankingDatasetId, HeadToHeadFormat>> = {
  hspf: "pf",
  hsld: "ld",
  hscx: "policy",
  cpd: "college",
}

/** Per-side counters used while aggregating a season. */
export interface SideRoundCounts {
  affWins: number
  affRounds: number
  negWins: number
  negRounds: number
  affElimWins: number
  affElimRounds: number
  negElimWins: number
  negElimRounds: number
}

/** One top team's rates plus the raw counts that produced them. */
export interface SeasonSideWinRateTeam extends SideWinRates {
  school: string
  name: string
  /** Extinction.GG / NPDL rank that season. */
  rank: number
  /** Decided rounds (aff + neg), matching the CSV "Matches" column. */
  matches: number
  counts: SideRoundCounts
}

/** One `data/season-side-win-rates/<format>/<season>.json`. */
export interface SeasonSideWinRatesFile {
  v: 1
  format: HeadToHeadFormat
  /** Season year (the year the season ends in). */
  season: number
  fetchedAt: string
  /** Where the ballots came from. */
  sources: string[]
  coverage: SeasonCoverage & {
    /** Top teams that received at least one decided round. */
    teamsWithRates: number
    /** Tabroom entry codes that never matched a ranked team. */
    unmatchedCodes: number
  }
  teams: SeasonSideWinRateTeam[]
}

const emptyCounts = (): SideRoundCounts => ({
  affWins: 0,
  affRounds: 0,
  negWins: 0,
  negRounds: 0,
  affElimWins: 0,
  affElimRounds: 0,
  negElimWins: 0,
  negElimRounds: 0,
})

/** `wins / rounds` as a percent to two decimals, or `null` when there were no rounds. */
export function winRatePercent(wins: number, rounds: number): number | null {
  if (rounds <= 0) return null
  return Math.round((10000 * wins) / rounds) / 100
}

/** Turns counters into the four leaderboard columns. */
export function ratesFromCounts(counts: SideRoundCounts): SideWinRates & { matches: number } {
  return {
    affWinRate: winRatePercent(counts.affWins, counts.affRounds),
    negWinRate: winRatePercent(counts.negWins, counts.negRounds),
    affElimWinRate: winRatePercent(counts.affElimWins, counts.affElimRounds),
    negElimWinRate: winRatePercent(counts.negElimWins, counts.negElimRounds),
    matches: counts.affRounds + counts.negRounds,
  }
}

/**
 * Whether a pairing result is a ballot-backed decision (not an advancement
 * inference and not unknown). Only these feed win rates.
 */
export function isBallotResult(result: number): result is typeof RESULT.aff | typeof RESULT.neg {
  return result === RESULT.aff || result === RESULT.neg
}

/** Records one decided round for `side` onto `counts`. */
function record(counts: SideRoundCounts, side: "aff" | "neg", won: boolean, elim: boolean): void {
  counts[`${side}Rounds`]++
  if (won) counts[`${side}Wins`]++
  if (elim) {
    counts[`${side}ElimRounds`]++
    if (won) counts[`${side}ElimWins`]++
  }
}

/**
 * Aggregates ballot-backed Aff/Neg/Elim win rates for every team in the
 * matcher ranked ≤ {@link SIDE_WIN_RATE_TEAM_LIMIT}.
 *
 * Unlike the head-to-head graph, a round counts when *either* side is a kept
 * team (vs any opponent), so rates match the season-long sample the rankings
 * CSV uses.
 */
export function computeSeasonSideWinRates(
  matcher: TeamMatcher,
  reads: readonly TournamentRead[],
  meta: { fetchedAt: string; sources: string[]; tournamentsListed: number; teamLimit?: number },
): SeasonSideWinRatesFile {
  const limit = meta.teamLimit ?? SIDE_WIN_RATE_TEAM_LIMIT
  const kept = new Map(matcher.teams.filter((t) => t.rank <= limit).map((t) => [t.key, t]))
  const byKey = new Map<string, SideRoundCounts>()
  for (const key of kept.keys()) byKey.set(key, emptyCounts())

  const coverage: SeasonSideWinRatesFile["coverage"] = {
    tournaments: meta.tournamentsListed,
    synced: 0,
    loginRequired: 0,
    empty: 0,
    pairingsRead: 0,
    teamsWithRates: 0,
    unmatchedCodes: 0,
  }
  const seenUnmatched = new Set<string>()

  for (const read of reads) {
    if (read.status === "login") coverage.loginRequired++
    else if (read.status === "empty") coverage.empty++
    else coverage.synced++
    if (read.status !== "ok") continue

    for (const round of read.rounds) {
      for (const pairing of round.pairings) {
        coverage.pairingsRead++
        if (!isBallotResult(pairing.result)) continue
        const affTeam = matcher.match(pairing.aff, read.names?.get(pairing.aff))
        const negTeam = matcher.match(pairing.neg, read.names?.get(pairing.neg))
        if (!affTeam && !seenUnmatched.has(pairing.aff)) {
          seenUnmatched.add(pairing.aff)
          coverage.unmatchedCodes++
        }
        if (!negTeam && !seenUnmatched.has(pairing.neg)) {
          seenUnmatched.add(pairing.neg)
          coverage.unmatchedCodes++
        }
        const affWon = pairing.result === RESULT.aff
        if (affTeam && byKey.has(affTeam.key)) record(byKey.get(affTeam.key)!, "aff", affWon, round.elim)
        if (negTeam && byKey.has(negTeam.key)) record(byKey.get(negTeam.key)!, "neg", !affWon, round.elim)
      }
    }
  }

  const teams: SeasonSideWinRateTeam[] = []
  for (const [key, counts] of byKey) {
    const rates = ratesFromCounts(counts)
    if (rates.matches <= 0) continue
    const team = kept.get(key)!
    teams.push({
      school: team.school,
      name: team.name,
      rank: team.rank,
      ...rates,
      counts,
    })
  }
  teams.sort((a, b) => a.rank - b.rank || a.school.localeCompare(b.school))
  coverage.teamsWithRates = teams.length

  return {
    v: 1,
    format: "college", // overwritten by callers that know the format
    season: 0,
    fetchedAt: meta.fetchedAt,
    sources: meta.sources,
    coverage,
    teams,
  }
}

/** Attaches format/season to a computed file. */
export function withSeasonMeta(
  file: Omit<SeasonSideWinRatesFile, "format" | "season"> & Partial<Pick<SeasonSideWinRatesFile, "format" | "season">>,
  format: HeadToHeadFormat,
  season: number,
): SeasonSideWinRatesFile {
  return { ...file, format, season }
}

/**
 * Copies season side win rates onto matching Extinction.GG entries (same
 * debater-pair + school scoring as {@link mergeSideWinRates}). Unmatched
 * entries keep `null` rates — never invent percentages.
 */
export function mergeSeasonSideWinRates(
  entries: readonly RankingEntry[],
  seasonTeams: readonly SeasonSideWinRateTeam[],
): RankingEntry[] {
  const byPair = new Map<string, SeasonSideWinRateTeam[]>()
  for (const team of seasonTeams) {
    const key = debatersKey(team.name)
    if (!key) continue
    byPair.set(key, [...(byPair.get(key) ?? []), team])
  }
  const used = new Set<SeasonSideWinRateTeam>()
  return entries.map((entry) => {
    const candidates = (byPair.get(debatersKey(entry.name)) ?? []).filter((c) => !used.has(c))
    let best: SeasonSideWinRateTeam | undefined
    let bestScore = 0
    for (const c of candidates) {
      const score = schoolSimilarity(c.school, entry.school)
      if (score > bestScore) {
        best = c
        bestScore = score
      }
    }
    if (!best && candidates.length === 1 && (byPair.get(debatersKey(entry.name)) ?? []).length === 1) {
      best = candidates[0]
    }
    if (!best) return entry
    used.add(best)
    return {
      ...entry,
      matches: best.matches > 0 ? best.matches : entry.matches,
      affWinRate: best.affWinRate,
      negWinRate: best.negWinRate,
      affElimWinRate: best.affElimWinRate,
      negElimWinRate: best.negElimWinRate,
    }
  })
}

/** Format folder for a rankings dataset, when past-season side rates exist. */
export function sideWinRateFormatForDataset(id: RankingDatasetId): HeadToHeadFormat | null {
  return SIDE_WIN_RATE_FORMAT_BY_DATASET[id] ?? HEAD_TO_HEAD_FORMAT_BY_DATASET[id] ?? null
}

/**
 * Drops per-team `counts` so a large top-500 file fits D1's statement limit.
 * Leaderboard merge only needs the rate fields; full counts stay in package JSON.
 */
export function slimSeasonSideWinRatesForSeed(file: SeasonSideWinRatesFile): SeasonSideWinRatesFile {
  return {
    ...file,
    teams: file.teams.map(({ counts: _counts, ...team }) => ({
      ...team,
      counts: {
        affWins: 0,
        affRounds: 0,
        negWins: 0,
        negRounds: 0,
        affElimWins: 0,
        affElimRounds: 0,
        negElimWins: 0,
        negElimRounds: 0,
      },
    })),
  }
}
