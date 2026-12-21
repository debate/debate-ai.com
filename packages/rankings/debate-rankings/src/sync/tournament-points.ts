/**
 * Tournament points for high school and college results:
 * `min(Entries, Cap) × DTM(schools) × PWM(prelim wins) × ESM(elim round)`.
 *
 * The cited NDCA program announces the formula and a worked example
 * (125 × 2.0 × 0.9 × 2.3 = 517.5, rounded to 518). It publishes the entry
 * caps, the DTM endpoints, three PWM values, and that ESM is unchanged.
 * Intermediate DTM tiers (3–15 schools) and PWM for 0, 2, 3 and 4 wins are
 * not in that source or in this repo's prior scoring code, so those inputs
 * stay unscored rather than guessed. See the standings docs for the gap.
 *
 * @module sync/tournament-points
 */

import type { OutroundFinish } from "./ndca-standings"

/** High school or college. The same confirmed multipliers apply to both. */
export type TournamentLevel = "high-school" | "college"

/** Formats whose entry cap the source publishes. Other divisions are uncapped. */
export type CappedDebateFormat = "policy" | "ld" | "pf"

export const ENTRY_CAPS: Record<CappedDebateFormat, number> = {
  policy: 80,
  ld: 100,
  pf: 125,
}

/** Published ESM values. Doubles and triples are not in the cited table. */
export const ELIMINATION_SUCCESS_MULTIPLIER: Partial<Record<OutroundFinish, number>> = {
  prelims: 1.0,
  cleared: 1.1,
  octofinalist: 1.2,
  quarterfinalist: 1.4,
  semifinalist: 1.6,
  finalist: 1.8,
  champion: 2.3,
}

export interface TournamentPointsInput {
  division: string
  finish: OutroundFinish
  prelimWins: number
  /** Entries in the division. Required to score. */
  entries?: number
  /** Distinct schools attending. Required to score. */
  schoolCount?: number
  level?: TournamentLevel
}

export interface TournamentPointsScore {
  /** Rounded points, or `null` when a required input or multiplier is unpublished. */
  points: number | null
  /** `min(entries, cap)`, or the raw entry count when the division has no published cap. */
  cappedEntries: number | null
  /** Tournament weight: capped entries × DTM, when DTM is confirmed. */
  weight: number | null
  dtm: number | null
  pwm: number | null
  esm: number | null
  /** Why the result was left unscored. Empty when `points` is a number. */
  unpublished: string[]
}

/** Policy, LD and PF caps. College and high school use the same format caps. */
export function debateFormatFromDivision(division: string): CappedDebateFormat | null {
  const value = division.trim().toLowerCase()
  if (/\b(public forum|pf|forum)\b/.test(value)) return "pf"
  if (/\b(lincoln[- ]douglas|ld)\b/.test(value)) return "ld"
  if (/\b(policy|cx|cross[- ]examination)\b/.test(value)) return "policy"
  return null
}

export function entryCapForDivision(division: string): number | null {
  const format = debateFormatFromDivision(division)
  return format ? ENTRY_CAPS[format] : null
}

/**
 * DTM from distinct schools. Confirmed endpoints only: 1–2 schools → 1.0,
 * 16 or more → 2.0. Counts from 3 through 15 are unpublished.
 */
export function diversityMultiplier(schoolCount: number): number | null {
  if (!Number.isInteger(schoolCount) || schoolCount < 1) return null
  if (schoolCount <= 2) return 1.0
  if (schoolCount >= 16) return 2.0
  return null
}

/**
 * PWM from preliminary wins. Confirmed: 1 win → 0.2, 5 wins → 0.9,
 * 6 or more → 1.0. Zero and 2–4 wins are unpublished.
 */
export function prelimWinsMultiplier(prelimWins: number): number | null {
  if (!Number.isInteger(prelimWins) || prelimWins < 0) return null
  if (prelimWins >= 6) return 1.0
  if (prelimWins === 5) return 0.9
  if (prelimWins === 1) return 0.2
  return null
}

export function eliminationMultiplier(finish: OutroundFinish): number | null {
  return ELIMINATION_SUCCESS_MULTIPLIER[finish] ?? null
}

/** Half-up to a whole number, matching the source example 517.5 → 518. */
export function roundTournamentPoints(value: number): number {
  return Math.round(value)
}

/**
 * Scores one team's performance. School points for that performance are the
 * same rounded total, credited to the team's school.
 */
export function scoreTournamentPoints(input: TournamentPointsInput): TournamentPointsScore {
  const unpublished: string[] = []
  const entries = input.entries
  const schoolCount = input.schoolCount

  if (entries == null || !Number.isInteger(entries) || entries < 0) {
    unpublished.push("entries")
  }
  if (schoolCount == null || !Number.isInteger(schoolCount) || schoolCount < 1) {
    unpublished.push("schools attending")
  }

  const cap = entryCapForDivision(input.division)
  const cappedEntries =
    entries != null && Number.isInteger(entries) && entries >= 0
      ? cap == null
        ? entries
        : Math.min(entries, cap)
      : null

  const dtm = schoolCount != null ? diversityMultiplier(schoolCount) : null
  if (schoolCount != null && Number.isInteger(schoolCount) && schoolCount >= 1 && dtm == null) {
    unpublished.push("DTM for 3–15 schools")
  }

  const pwm = prelimWinsMultiplier(input.prelimWins)
  if (pwm == null) unpublished.push(`PWM for ${input.prelimWins} prelim wins`)

  const esm = eliminationMultiplier(input.finish)
  if (esm == null) unpublished.push(`ESM for ${input.finish}`)

  if (unpublished.length > 0 || cappedEntries == null || dtm == null || pwm == null || esm == null) {
    return { points: null, cappedEntries, weight: null, dtm, pwm, esm, unpublished }
  }

  const weight = cappedEntries * dtm
  return {
    points: roundTournamentPoints(weight * pwm * esm),
    cappedEntries,
    weight,
    dtm,
    pwm,
    esm,
    unpublished: [],
  }
}

/** School points earned by one team performance: the team's tournament points. */
export function schoolPointsForPerformance(input: TournamentPointsInput): number | null {
  return scoreTournamentPoints(input).points
}
