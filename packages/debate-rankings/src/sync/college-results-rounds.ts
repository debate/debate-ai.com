/**
 * @fileoverview College Debate Results (collegedebateresults.vercel.app) →
 * {@link TournamentRead} for Aff/Neg/Elim aggregation and per-team records.
 *
 * The site's public JSON backend lists every college-policy tournament and
 * every debate with sides and an explicit AFF/NEG decision. This module walks
 * a season's tournaments the same way the video "Look up results" path does
 * (`debate-videos-admin`'s college-results), then shapes each pairing as a
 * Tabroom-style {@link TournamentRead} so {@link computeSeasonSideWinRates}
 * and the records builder can reuse the existing Aff/Neg/Elim counters.
 *
 * No Tabroom session is required — this is the college-policy source when
 * `TABROOM_API_KEY` is unavailable for past NDT/CEDA calendars.
 * @module sync/college-results-rounds
 */

import { RESULT, type PairingResult } from "../leaderboard/network/headToHeadSeasons"
import {
  COLLEGE_RESULTS_API,
  collegeResultsFetcher,
  type CollegeResultsGetJson,
} from "./college-participants"

export type { CollegeResultsGetJson }
import type { TournamentRead } from "./head-to-head-history"

export { COLLEGE_RESULTS_API }

/** How many prior seasons (excluding the live one) the college-results sync fills. */
export const COLLEGE_RESULTS_PRIOR_SEASONS = 15

/** Top-N college teams per season (Extinction.GG when available; else win rank). */
export const COLLEGE_RESULTS_TEAM_LIMIT = 500

/** One row of `GET /tournaments?season=`. */
export interface CollegeResultsTournament {
  id: number
  name: string
  display_name: string | null
  host_school: string | null
  tournament_type: string | null
  season: string
  start_date: string | null
}

interface TournamentPage {
  results: CollegeResultsTournament[]
  total?: number
  total_pages?: number
  page?: number
  per_page?: number
}

interface RoundSummary {
  round_number: string
  round_type: string
}

/** One debate on a tournament's "By Round" tab. */
export interface CollegeResultsRoundRow {
  aff_team: string | null
  aff_team_id: number | null
  aff_debaters: string | null
  neg_team: string | null
  neg_team_id: number | null
  neg_debaters: string | null
  judge: string | null
  decision: string | null
}

/** `2026` → `"2025-2026"` (College Debate Results season label). */
export function collegeResultsSeasonLabel(endYear: number): string {
  return `${endYear - 1}-${endYear}`
}

/** Last {@link COLLEGE_RESULTS_PRIOR_SEASONS} prior season end-years, newest first. */
export function collegeResultsPriorSeasons(currentEndYear: number, count = COLLEGE_RESULTS_PRIOR_SEASONS): number[] {
  return Array.from({ length: count }, (_, i) => currentEndYear - 1 - i)
}

/** Lowercase ASCII tokens for round-label matching. */
function normalizeRound(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

/**
 * Whether a College Debate Results round is elimination (Finals … Triples, or
 * `round_type === "elim"`). Prelims and unknown labels stay non-elim.
 */
export function isCollegeResultsElimRound(roundNumber: string, roundType?: string | null): boolean {
  if (roundType && /^elim/i.test(roundType.trim())) return true
  const text = normalizeRound(roundNumber)
  if (!text || /^(?:round|rd|r)\s*\d{1,2}$/.test(text)) return false
  return /^(triples?|triple octa?s?|triple octo?s?|triple octa?finals?|triple octofinals?|doubles?|double octa?s?|double octos?|double octa?finals?|double octofinals?|dubs|octa?s?|octos?|octa?finals?|octofinals?|eighths|quarters?|quarter ?finals?|qtrs?|qf|semis?|semi ?finals?|sf|finals?|championship)$/.test(
    text,
  )
}

/** `"AFF"` / `"NEG 3-2"` → ballot result; byes and blanks stay unknown. */
export function collegeResultsDecisionResult(decision: string | null | undefined): PairingResult {
  const text = (decision ?? "").trim().toUpperCase()
  if (/^AFF/.test(text)) return RESULT.aff
  if (/^NEG/.test(text)) return RESULT.neg
  return RESULT.unknown
}

/**
 * Debater cell → `"Last & Last"` (or a single last name) for
 * {@link TeamMatcher.match}. Speaker points in parentheses are stripped.
 */
export function collegeResultsDebaterNames(cell: string | null | undefined): string | undefined {
  if (!cell?.trim()) return undefined
  const parts = cell
    .split(",")
    .map((part) => part.replace(/\([^)]*\)/g, "").trim())
    .filter(Boolean)
    .map((name) => {
      const words = name.split(/\s+/).filter(Boolean)
      return words[words.length - 1] ?? ""
    })
    .filter(Boolean)
  if (!parts.length) return undefined
  return parts.length === 1 ? parts[0] : `${parts[0]} & ${parts[1]}`
}

/** Every tournament in one College Debate Results season label. */
export async function listCollegeResultsTournaments(
  getJson: CollegeResultsGetJson,
  seasonLabel: string,
): Promise<CollegeResultsTournament[]> {
  const first = await getJson<TournamentPage>(
    `/tournaments?season=${encodeURIComponent(seasonLabel)}&page=1&per_page=50`,
  )
  const all = [...(first.results ?? [])]
  const pages = Math.max(1, first.total_pages ?? 1)
  for (let page = 2; page <= pages; page++) {
    const next = await getJson<TournamentPage>(
      `/tournaments?season=${encodeURIComponent(seasonLabel)}&page=${page}&per_page=50`,
    )
    all.push(...(next.results ?? []))
  }
  return all
}

/** One tournament's rounds as a {@link TournamentRead} (team codes = site team names). */
export async function readCollegeResultsTournament(
  getJson: CollegeResultsGetJson,
  tournament: Pick<CollegeResultsTournament, "id" | "name" | "display_name" | "start_date">,
): Promise<TournamentRead> {
  const ref = {
    id: String(tournament.id),
    name: tournament.display_name?.trim() || tournament.name,
    start: tournament.start_date,
  }
  const summaries = await getJson<RoundSummary[]>(`/tournaments/${tournament.id}/rounds`)
  if (!summaries.length) return { ref, status: "empty", results: "ballots", rounds: [] }

  const names = new Map<string, string>()
  const rounds: TournamentRead["rounds"] = []
  for (const summary of summaries) {
    const rows = await getJson<CollegeResultsRoundRow[]>(
      `/tournaments/${tournament.id}/rounds/${encodeURIComponent(summary.round_number)}`,
    )
    const pairings: TournamentRead["rounds"][number]["pairings"] = []
    for (const row of rows) {
      const aff = row.aff_team?.trim()
      const neg = row.neg_team?.trim()
      if (!aff || !neg) continue
      const affNames = collegeResultsDebaterNames(row.aff_debaters)
      const negNames = collegeResultsDebaterNames(row.neg_debaters)
      if (affNames) names.set(aff, affNames)
      if (negNames) names.set(neg, negNames)
      pairings.push({
        aff,
        neg,
        result: collegeResultsDecisionResult(row.decision),
      })
    }
    if (pairings.length) {
      rounds.push({
        label: summary.round_number,
        elim: isCollegeResultsElimRound(summary.round_number, summary.round_type),
        pairings,
      })
    }
  }
  return {
    ref,
    status: rounds.length ? "ok" : "empty",
    results: "ballots",
    rounds,
    names,
  }
}

export interface ReadCollegeResultsSeasonOptions {
  /** Cap tournaments (tests / dry runs). */
  maxTournaments?: number
  /** Called after each tournament is read. */
  onTournament?: (read: TournamentRead, index: number, total: number) => void
}

/**
 * Every College Debate Results tournament in a season end-year as
 * {@link TournamentRead}s. Season labels use {@link collegeResultsSeasonLabel};
 * unknown seasons return an empty list (the API's empty page).
 */
export async function readCollegeResultsSeason(
  getJson: CollegeResultsGetJson,
  seasonEndYear: number,
  options: ReadCollegeResultsSeasonOptions = {},
): Promise<{ seasonLabel: string; tournaments: CollegeResultsTournament[]; reads: TournamentRead[] }> {
  const label = collegeResultsSeasonLabel(seasonEndYear)
  const listed = await listCollegeResultsTournaments(getJson, label)
  const tournaments = listed.slice(0, options.maxTournaments ?? listed.length)
  const reads: TournamentRead[] = []
  for (let i = 0; i < tournaments.length; i++) {
    const read = await readCollegeResultsTournament(getJson, tournaments[i])
    reads.push(read)
    options.onTournament?.(read, i, tournaments.length)
  }
  return { seasonLabel: label, tournaments, reads }
}

/** Default JSON client for College Debate Results. */
export function defaultCollegeResultsClient(fetcher: typeof fetch = fetch, retries = 3): CollegeResultsGetJson {
  return collegeResultsFetcher(fetcher, retries)
}
