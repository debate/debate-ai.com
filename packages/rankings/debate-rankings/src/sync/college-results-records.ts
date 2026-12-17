/**
 * @fileoverview Per-team college-policy records from College Debate Results:
 * every decided round a top-N team debated (any opponent), with Aff/Neg and
 * Aff Elim / Neg Elim counters matching {@link computeSeasonSideWinRates}.
 *
 * Compact on disk: teams + tournaments + rounds + pairings (indices), plus the
 * same rate fields the leaderboard merges for past seasons. Opponents outside
 * the top-N cut are kept as teams with `rank` past the limit so "who they
 * debated" stays queryable without dropping outsiders.
 * @module sync/college-results-records
 */

import { RESULT, type PairingResult } from "../leaderboard/network/headToHeadSeasons"
import type { SideWinRates } from "../types"
import type { TeamMatcher, TournamentRead } from "./head-to-head-history"
import { isBallotResult, ratesFromCounts, type SideRoundCounts } from "./season-side-win-rates"
import { COLLEGE_RESULTS_TEAM_LIMIT } from "./college-results-rounds"

export { COLLEGE_RESULTS_PRIOR_SEASONS, COLLEGE_RESULTS_TEAM_LIMIT } from "./college-results-rounds"

/** `[school, name, rank, rating]` — rank past the cut marks an unranked opponent. */
export type CollegeResultsRecordTeam = [school: string, name: string, rank: number, rating: number]

/** `[tournament id, name]`. */
export type CollegeResultsRecordTournament = [id: string, name: string]

/** `[tournament index, label, elim (1|0)]`. */
export type CollegeResultsRecordRound = [tournament: number, label: string, elim: 0 | 1]

/**
 * `[round index, aff team index, neg team index, result, focus team index]`.
 * `focus` is the top-N team this pairing was kept for (either side when both
 * are top-N — one pairing, one row).
 */
export type CollegeResultsRecordPairing = [
  round: number,
  aff: number,
  neg: number,
  result: PairingResult,
  focus: number,
]

/** Aggregates + rates for one top-N team (same meaning as season-side-win-rates). */
export interface CollegeResultsTeamStats extends SideWinRates {
  /** Index into {@link CollegeResultsRecordsFile.teams}. */
  team: number
  matches: number
  counts: SideRoundCounts
}

/** One `data/college-results-records/<season>.json`. */
export interface CollegeResultsRecordsFile {
  v: 1
  format: "college"
  /** Season end year. */
  season: number
  /** `"2025-2026"`. */
  seasonLabel: string
  fetchedAt: string
  sources: string[]
  rankedBy: string
  teamLimit: number
  teams: CollegeResultsRecordTeam[]
  tournaments: CollegeResultsRecordTournament[]
  rounds: CollegeResultsRecordRound[]
  pairings: CollegeResultsRecordPairing[]
  /** Top-N teams that had at least one decided round, with Aff/Neg/Elim stats. */
  stats: CollegeResultsTeamStats[]
  coverage: {
    tournaments: number
    synced: number
    empty: number
    pairingsRead: number
    teamsWithRates: number
    unmatchedCodes: number
  }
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

function record(counts: SideRoundCounts, side: "aff" | "neg", won: boolean, elim: boolean): void {
  counts[`${side}Rounds`]++
  if (won) counts[`${side}Wins`]++
  if (elim) {
    counts[`${side}ElimRounds`]++
    if (won) counts[`${side}ElimWins`]++
  }
}

/**
 * Builds the season records file: every ballot-backed round involving a
 * top-{@link teamLimit} team, plus Aff/Neg/Elim stats for those teams.
 */
export function buildCollegeResultsRecords(
  matcher: TeamMatcher,
  reads: readonly TournamentRead[],
  meta: {
    season: number
    seasonLabel: string
    fetchedAt: string
    sources: string[]
    tournamentsListed: number
    teamLimit?: number
  },
): CollegeResultsRecordsFile {
  const limit = meta.teamLimit ?? COLLEGE_RESULTS_TEAM_LIMIT
  const kept = new Map(matcher.teams.filter((t) => t.rank <= limit).map((t) => [t.key, t]))
  const byKey = new Map<string, SideRoundCounts>()
  for (const key of kept.keys()) byKey.set(key, emptyCounts())

  const teamIndex = new Map<string, number>()
  const teams: CollegeResultsRecordTeam[] = []
  const ensureTeam = (key: string, school: string, name: string, rank: number, rating: number): number => {
    const hit = teamIndex.get(key)
    if (hit !== undefined) return hit
    const i = teams.push([school, name, rank, rating]) - 1
    teamIndex.set(key, i)
    return i
  }
  for (const team of [...kept.values()].sort((a, b) => a.rank - b.rank || a.school.localeCompare(b.school))) {
    ensureTeam(team.key, team.school, team.name, team.rank, team.rating)
  }

  const tournaments: CollegeResultsRecordTournament[] = []
  const tournamentIndex = new Map<string, number>()
  const rounds: CollegeResultsRecordRound[] = []
  const roundIndex = new Map<string, number>()
  const pairings: CollegeResultsRecordPairing[] = []
  const seenPairing = new Set<string>()

  const coverage: CollegeResultsRecordsFile["coverage"] = {
    tournaments: meta.tournamentsListed,
    synced: 0,
    empty: 0,
    pairingsRead: 0,
    teamsWithRates: 0,
    unmatchedCodes: 0,
  }
  const seenUnmatched = new Set<string>()

  for (const read of reads) {
    if (read.status === "empty") coverage.empty++
    else if (read.status === "ok") coverage.synced++
    if (read.status !== "ok") continue

    let tIdx = tournamentIndex.get(read.ref.id)
    if (tIdx === undefined) {
      tIdx = tournaments.push([read.ref.id, read.ref.name]) - 1
      tournamentIndex.set(read.ref.id, tIdx)
    }

    for (const round of read.rounds) {
      const roundKey = `${tIdx}:${round.label}`
      let rIdx = roundIndex.get(roundKey)
      if (rIdx === undefined) {
        rIdx = rounds.push([tIdx, round.label, round.elim ? 1 : 0]) - 1
        roundIndex.set(roundKey, rIdx)
      }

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

        const affKept = affTeam && byKey.has(affTeam.key) ? affTeam : null
        const negKept = negTeam && byKey.has(negTeam.key) ? negTeam : null
        if (!affKept && !negKept) continue

        const affWon = pairing.result === RESULT.aff
        if (affKept) record(byKey.get(affKept.key)!, "aff", affWon, round.elim)
        if (negKept) record(byKey.get(negKept.key)!, "neg", !affWon, round.elim)

        const affIdx = affKept
          ? ensureTeam(affKept.key, affKept.school, affKept.name, affKept.rank, affKept.rating)
          : ensureTeam(
              `opp:${pairing.aff}`,
              pairing.aff.replace(/\s+\S{1,5}$/, "") || pairing.aff,
              read.names?.get(pairing.aff) || pairing.aff,
              limit + 1,
              0,
            )
        const negIdx = negKept
          ? ensureTeam(negKept.key, negKept.school, negKept.name, negKept.rank, negKept.rating)
          : ensureTeam(
              `opp:${pairing.neg}`,
              pairing.neg.replace(/\s+\S{1,5}$/, "") || pairing.neg,
              read.names?.get(pairing.neg) || pairing.neg,
              limit + 1,
              0,
            )

        const focuses = [affKept, negKept].filter(Boolean) as NonNullable<typeof affKept>[]
        for (const focus of focuses) {
          const focusIdx = teamIndex.get(focus.key)!
          const dedupe = `${rIdx}|${affIdx}|${negIdx}|${focusIdx}`
          if (seenPairing.has(dedupe)) continue
          seenPairing.add(dedupe)
          pairings.push([rIdx, affIdx, negIdx, pairing.result, focusIdx])
        }
      }
    }
  }

  const stats: CollegeResultsTeamStats[] = []
  for (const [key, counts] of byKey) {
    const rates = ratesFromCounts(counts)
    if (rates.matches <= 0) continue
    const idx = teamIndex.get(key)
    if (idx === undefined) continue
    stats.push({
      team: idx,
      ...rates,
      counts,
    })
  }
  stats.sort((a, b) => teams[a.team][2] - teams[b.team][2] || teams[a.team][0].localeCompare(teams[b.team][0]))
  coverage.teamsWithRates = stats.length

  return {
    v: 1,
    format: "college",
    season: meta.season,
    seasonLabel: meta.seasonLabel,
    fetchedAt: meta.fetchedAt,
    sources: meta.sources,
    rankedBy: matcher.rankedBy,
    teamLimit: limit,
    teams,
    tournaments,
    rounds,
    pairings,
    stats,
    coverage,
  }
}

/**
 * Slim file for D1 seeding when the full records body exceeds the statement
 * limit: keeps teams + Aff/Neg/Elim stats, drops round/pairing arrays.
 */
export function slimCollegeResultsRecords(file: CollegeResultsRecordsFile): CollegeResultsRecordsFile {
  return {
    ...file,
    tournaments: [],
    rounds: [],
    pairings: [],
  }
}

/** Side-win-rates shape from a records file (for writing season-side-win-rates JSON). */
export function sideWinRatesFromRecords(file: CollegeResultsRecordsFile) {
  return {
    v: 1 as const,
    format: "college" as const,
    season: file.season,
    fetchedAt: file.fetchedAt,
    sources: file.sources,
    coverage: {
      tournaments: file.coverage.tournaments,
      synced: file.coverage.synced,
      loginRequired: 0,
      empty: file.coverage.empty,
      pairingsRead: file.coverage.pairingsRead,
      teamsWithRates: file.coverage.teamsWithRates,
      unmatchedCodes: file.coverage.unmatchedCodes,
    },
    teams: file.stats.map((s) => {
      const [school, name, rank] = file.teams[s.team]
      return {
        school,
        name,
        rank,
        affWinRate: s.affWinRate,
        negWinRate: s.negWinRate,
        affElimWinRate: s.affElimWinRate,
        negElimWinRate: s.negElimWinRate,
        matches: s.matches,
        counts: s.counts,
      }
    }),
  }
}
