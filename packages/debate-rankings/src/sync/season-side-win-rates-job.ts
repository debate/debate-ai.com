/**
 * @fileoverview Shared params and JSON helpers for the Aff/Neg/Elim side-win-rates
 * job — used by the CLI and by the admin Worker batch runner.
 *
 * Defaults match the product ask: all five formats, the last ten prior seasons,
 * top 100 teams. Source toggles cover Tabroom ballots and Extinction.GG rankings
 * (HS Elo + college policy); Parli rankings come from NPDL separately.
 * @module sync/season-side-win-rates-job
 */

import {
  HEAD_TO_HEAD_FORMAT_LABELS,
  HEAD_TO_HEAD_PRIOR_SEASONS,
  headToHeadSeasonYears,
  type HeadToHeadFormat,
} from "../leaderboard/network/headToHeadSeasons"
import { currentSeasonYear } from "../leaderboard/leaderboardUtils"
import type { TournamentRead } from "./head-to-head-history"
import { SIDE_WIN_RATE_TEAM_LIMIT } from "./season-side-win-rates"

/** Formats the side-win-rates job can fill (all five major circuits). */
export const SIDE_WIN_RATE_JOB_FORMATS: readonly HeadToHeadFormat[] = [
  "pf",
  "ld",
  "policy",
  "college",
  "parli",
]

export const SIDE_WIN_RATE_JOB_FORMAT_LABELS: Record<HeadToHeadFormat, string> = {
  ...HEAD_TO_HEAD_FORMAT_LABELS,
}

/** Operator-selectable job parameters. */
export interface SideWinRateJobParams {
  formats: HeadToHeadFormat[]
  /** Season end years, newest first. */
  seasons: number[]
  teamLimit: number
  /** Read ballots / circuit calendars from Tabroom (needs a signed-in session). */
  useTabroom: boolean
  /**
   * Fetch top-N teams (and HS bid lists) from Extinction.GG — covers HS PF/LD/Policy
   * and college policy. Parli uses NPDL instead.
   */
  useExtinction: boolean
  /** Cap tournaments listed per format×season (tests / dry runs). */
  maxTournaments?: number
}

/** One format×season cell in the work queue. */
export interface SideWinRateWorkUnit {
  format: HeadToHeadFormat
  season: number
}

/** JSON-safe {@link TournamentRead} (Maps flattened to records). */
export type TournamentReadJson = Omit<TournamentRead, "states" | "names"> & {
  states?: Record<string, string>
  names?: Record<string, string>
}

/** Last {@link HEAD_TO_HEAD_PRIOR_SEASONS} prior seasons (excludes the live season). */
export function defaultSideWinRateSeasons(now = new Date()): number[] {
  const current = currentSeasonYear(now)
  return headToHeadSeasonYears(current).slice(1, 1 + HEAD_TO_HEAD_PRIOR_SEASONS)
}

/** Defaults: 5 formats, last 10 prior seasons, top 100, both sources on. */
export function defaultSideWinRateJobParams(now = new Date()): SideWinRateJobParams {
  return {
    formats: [...SIDE_WIN_RATE_JOB_FORMATS],
    seasons: defaultSideWinRateSeasons(now),
    teamLimit: SIDE_WIN_RATE_TEAM_LIMIT,
    useTabroom: true,
    useExtinction: true,
  }
}

/** Validates and normalizes a partial params object from the admin API. */
export function parseSideWinRateJobParams(
  input: Partial<SideWinRateJobParams> | null | undefined,
  now = new Date(),
): { ok: true; value: SideWinRateJobParams } | { ok: false; error: string } {
  const defaults = defaultSideWinRateJobParams(now)
  const formatsRaw = input?.formats ?? defaults.formats
  if (!Array.isArray(formatsRaw) || formatsRaw.length === 0) {
    return { ok: false, error: "Select at least one format." }
  }
  const formats: HeadToHeadFormat[] = []
  for (const f of formatsRaw) {
    if (!SIDE_WIN_RATE_JOB_FORMATS.includes(f as HeadToHeadFormat)) {
      return {
        ok: false,
        error: `Unknown format "${String(f)}"; use ${SIDE_WIN_RATE_JOB_FORMATS.join(", ")}.`,
      }
    }
    if (!formats.includes(f as HeadToHeadFormat)) formats.push(f as HeadToHeadFormat)
  }

  const seasonsRaw = input?.seasons ?? defaults.seasons
  if (!Array.isArray(seasonsRaw) || seasonsRaw.length === 0) {
    return { ok: false, error: "Select at least one season." }
  }
  const seasons: number[] = []
  for (const s of seasonsRaw) {
    const year = Number(s)
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return { ok: false, error: `Invalid season year "${String(s)}".` }
    }
    if (!seasons.includes(year)) seasons.push(year)
  }
  seasons.sort((a, b) => b - a)

  const teamLimit = Number(input?.teamLimit ?? defaults.teamLimit)
  if (!Number.isInteger(teamLimit) || teamLimit < 1 || teamLimit > 500) {
    return { ok: false, error: "Top N must be an integer from 1 to 500." }
  }

  const useTabroom = input?.useTabroom ?? defaults.useTabroom
  const useExtinction = input?.useExtinction ?? defaults.useExtinction
  if (typeof useTabroom !== "boolean" || typeof useExtinction !== "boolean") {
    return { ok: false, error: "Source toggles must be booleans." }
  }
  if (!useTabroom && !useExtinction) {
    return { ok: false, error: "Enable Tabroom and/or Extinction.GG rankings." }
  }

  let maxTournaments: number | undefined
  if (input?.maxTournaments != null) {
    const n = Number(input.maxTournaments)
    if (!Number.isInteger(n) || n < 1) {
      return { ok: false, error: "maxTournaments must be a positive integer." }
    }
    maxTournaments = n
  }

  return {
    ok: true,
    value: { formats, seasons, teamLimit, useTabroom, useExtinction, maxTournaments },
  }
}

/** Cartesian product of formats × seasons (formats outer, seasons newest first). */
export function buildSideWinRateWorkUnits(params: SideWinRateJobParams): SideWinRateWorkUnit[] {
  const units: SideWinRateWorkUnit[] = []
  for (const format of params.formats) {
    for (const season of params.seasons) {
      units.push({ format, season })
    }
  }
  return units
}

/** Formats that need Extinction.GG for the top-N list (Parli uses NPDL). */
export function formatNeedsExtinction(format: HeadToHeadFormat): boolean {
  return format !== "parli"
}

export function tournamentReadToJson(read: TournamentRead): TournamentReadJson {
  return {
    ref: read.ref,
    status: read.status,
    results: read.results,
    rounds: read.rounds,
    ...(read.states ? { states: Object.fromEntries(read.states) } : {}),
    ...(read.names ? { names: Object.fromEntries(read.names) } : {}),
  }
}

export function tournamentReadFromJson(json: TournamentReadJson): TournamentRead {
  return {
    ref: json.ref,
    status: json.status,
    results: json.results,
    rounds: json.rounds,
    ...(json.states ? { states: new Map(Object.entries(json.states)) } : {}),
    ...(json.names ? { names: new Map(Object.entries(json.names)) } : {}),
  }
}
