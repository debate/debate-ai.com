/**
 * @fileoverview Top-N college policy ranking for the College Debate Results
 * season sync: Extinction.GG Elo when the season is covered (2015-16 on), else
 * a win-total ranking built from the season's {@link TournamentRead}s so
 * pre-Extinction seasons still get a top-500 cut.
 * @module sync/college-results-ranking
 */

import {
  combineDebateData,
  extinctionEntries,
  EXTINCTION_BASE_URL,
  EXTINCTION_FIRST_SEASON_YEAR,
  extinctionFileName,
  extinctionSeasonCode,
  type RatingsResponse,
} from "../extinction"
import { offsetEntryRatings, rankBySiteRating } from "../rating-offset"
import type { RankingEntry } from "../types"
import { RESULT } from "../leaderboard/network/headToHeadSeasons"
import { isBallotResult } from "./season-side-win-rates"
import { extinctionMatcher, type TeamMatcher, type TournamentRead } from "./head-to-head-history"
import { debatersKey } from "./sync-toc-bids-sheet"

/** Fetches Extinction.GG college policy ratings for a season end-year. */
export async function fetchCollegeExtinctionRanking(
  season: number,
  fetcher: typeof fetch = fetch,
): Promise<RankingEntry[]> {
  if (season < EXTINCTION_FIRST_SEASON_YEAR) return []
  const file = extinctionFileName("collegepolicy", extinctionSeasonCode(season))
  const url = `${EXTINCTION_BASE_URL}/teams/${file}`
  const res = await fetcher(url, { headers: { accept: "application/json" } })
  if (res.status === 403 || res.status === 404) return []
  if (!res.ok) throw new Error(`Extinction.GG ${file}: HTTP ${res.status}`)
  const data = (await res.json()) as RatingsResponse
  return rankBySiteRating(
    extinctionEntries(combineDebateData("collegepolicy", extinctionSeasonCode(season), data, null)).map(
      offsetEntryRatings,
    ),
  )
}

/**
 * Ranks teams by decided-round wins from College Debate Results reads (used
 * when Extinction.GG has no file for the season). Team key = entry code
 * (site team name); display name prefers debater surnames when present.
 */
export function rankCollegeResultsByWins(
  reads: readonly TournamentRead[],
  limit: number,
): { entries: RankingEntry[]; matcher: TeamMatcher } {
  const wins = new Map<string, { wins: number; rounds: number; names?: string }>()
  for (const read of reads) {
    if (read.status !== "ok") continue
    for (const round of read.rounds) {
      for (const pairing of round.pairings) {
        if (!isBallotResult(pairing.result)) continue
        const bump = (code: string, won: boolean) => {
          const row = wins.get(code) ?? { wins: 0, rounds: 0, names: read.names?.get(code) }
          row.rounds++
          if (won) row.wins++
          if (!row.names) row.names = read.names?.get(code)
          wins.set(code, row)
        }
        bump(pairing.aff, pairing.result === RESULT.aff)
        bump(pairing.neg, pairing.result === RESULT.neg)
      }
    }
  }

  const sorted = [...wins.entries()].sort(
    (a, b) => b[1].wins - a[1].wins || b[1].rounds - a[1].rounds || a[0].localeCompare(b[0]),
  )
  const entries: RankingEntry[] = sorted.slice(0, limit).map(([code, row], i) => {
    const school = code.replace(/\s+\S{1,5}$/, "") || code
    const name = row.names || code
    return {
      rank: i + 1,
      school,
      name,
      adjustedRating: row.wins,
      deviation: 0,
      matches: row.rounds,
      rating: row.wins,
      hash: `cdr-wins|${code}`,
      teamCode: code.slice(school.length).trim() || undefined,
      affWinRate: null,
      negWinRate: null,
      affElimWinRate: null,
      negElimWinRate: null,
    }
  })

  return { entries, matcher: collegeResultsCodeMatcher(entries, "College Debate Results win totals") }
}

/**
 * Matcher tuned for College Debate Results team codes (`"Michigan BS"`):
 * exact code, then Extinction-style school + debater surnames.
 */
export function collegeResultsCodeMatcher(entries: readonly RankingEntry[], rankedBy: string): TeamMatcher {
  const teams = entries.map((e) => ({
    key: e.hash,
    school: e.school,
    name: e.name,
    rank: e.rank,
    rating: Math.round(e.adjustedRating * 10) / 10,
    state: null as string | null,
    code: e.teamCode ? (e.teamCode.includes(" ") ? e.teamCode : `${e.school} ${e.teamCode}`) : `${e.school}`,
  }))
  // Prefer full site codes when Extinction entries carry SchoolTeamCode-like teamCode.
  const byCode = new Map<string, (typeof teams)[number][]>()
  const byNames = new Map<string, (typeof teams)[number][]>()
  const norm = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim()
  for (const team of teams) {
    if (team.code) byCode.set(norm(team.code), [...(byCode.get(norm(team.code)) ?? []), team])
    // Also index bare Extinction SchoolTeamCode without the ": Names" suffix when present.
    const names = debatersKey(team.name)
    if (names) byNames.set(names, [...(byNames.get(names) ?? []), team])
  }

  const base = extinctionMatcher(entries)
  return {
    teams,
    rankedBy,
    match(code, names) {
      const direct = byCode.get(norm(code))
      if (direct?.length === 1) return direct[0]
      if (direct && direct.length > 1 && names) {
        const key = debatersKey(names)
        const hit = direct.find((t) => debatersKey(t.name) === key)
        if (hit) return hit
      }
      // Extinction matcher: school + surnames when the site code did not hit.
      return base.match(code, names)
    },
  }
}

/**
 * Ranking + matcher for a season: Extinction.GG when available, else win totals
 * from `reads` (pass reads from College Debate Results after scraping).
 */
export async function collegeResultsSeasonMatcher(
  season: number,
  reads: readonly TournamentRead[],
  teamLimit: number,
  fetcher: typeof fetch = fetch,
): Promise<{ matcher: TeamMatcher; rankedBy: string; entryCount: number } | null> {
  const extinction = await fetchCollegeExtinctionRanking(season, fetcher)
  if (extinction.length) {
    const sliced = extinction.slice(0, teamLimit).map((e, i) => ({ ...e, rank: i + 1 }))
    return {
      matcher: collegeResultsCodeMatcher(sliced, "Extinction.GG Elo"),
      rankedBy: "Extinction.GG Elo",
      entryCount: sliced.length,
    }
  }
  if (!reads.length) return null
  const { matcher, entries } = rankCollegeResultsByWins(reads, teamLimit)
  if (!entries.length) return null
  return { matcher, rankedBy: matcher.rankedBy, entryCount: entries.length }
}
