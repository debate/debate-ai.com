/**
 * @fileoverview High school Policy season ranks for a past college team's
 * debaters: Extinction.GG Elo ranks (2015-16 on) for each partner, including
 * seasons with a different high school partner than their college pair.
 *
 * Years come from each debater's TOC/NDCA policy results when those fall in
 * Extinction's range, otherwise from a short window just before the college
 * team's first debatedata season. Matching uses {@link sameHsDebater} on the
 * Extinction roster names, with a last-name fallback for `"Last & Last"`
 * spellings that omit given names.
 * @module leaderboard/profile/pastTeamHsSeasons
 */

import {
  EXTINCTION_FIRST_SEASON_YEAR,
  currentRankingSeasonYear,
  entryLastNames,
  extinctionEntries,
  extinctionSeasonCode,
  getDebateDataCached,
  toSiteRating,
  type RankingEntry,
} from "../../index"
import { sameHsDebater } from "./hsAllTimeTeams"
import { highSchoolDebaterNames, highSchoolIndex, type NdtHighSchoolResult } from "./ndtAllSeasons"
import type { PastTeamProfile } from "./pastTeamHelpers"

/** One high school Policy season a college debater appeared in. */
export interface PastTeamHsSeason {
  /** Season year (the year it ends in). */
  year: number
  /** The college partner this row belongs to, as the college sources spell them. */
  debater: string
  /** High school as Extinction.GG spelled it that season. */
  school: string
  /** The entry's name that season (`"Last & Last"` or full names). */
  name: string
  /** Their high school partner(s) that season (empty for a solo LD-style name). */
  partners: string[]
  /** 1-based rank among every Policy entry rated that season. */
  rank: number
  fieldSize: number
  /** TOC bids the entry earned that season. */
  bids: number
  /** Site-scale (0–10) rating that season. */
  rating: number
}

/** How many seasons before a college debut to scan when TOC/NDCA give no Extinction years. */
const COLLEGE_GAP_YEARS = 5

/** Cap on Extinction seasons fetched for one college team page. */
const MAX_HS_SEASON_YEARS = 8

/**
 * The college team's debaters as separate full names (or last names when that
 * is all debatedata kept).
 */
export function splitPastTeamDebaters(teamName: string): string[] {
  return (teamName ?? "")
    .split(/\s*(?:&|\/| and )\s*/i)
    .map((name) => name.trim())
    .filter(Boolean)
}

/**
 * Season years to ask Extinction for, newest first: TOC/NDCA years in range
 * (expanded by one year on each side), else the years just before the college
 * team's first debatedata season.
 */
export function pastTeamHsSeasonYears(
  hsResults: readonly Pick<NdtHighSchoolResult, "year">[],
  collegeSeasons: readonly { season: number }[],
  now = currentRankingSeasonYear(),
): number[] {
  const latest = Math.min(now, currentRankingSeasonYear())
  const fromHs = new Set<number>()
  for (const { year } of hsResults) {
    for (const y of [year - 1, year, year + 1]) {
      if (y >= EXTINCTION_FIRST_SEASON_YEAR && y <= latest) fromHs.add(y)
    }
  }
  let years = [...fromHs]
  if (years.length === 0) {
    const firstCollege = collegeSeasons.reduce((min, row) => Math.min(min, row.season), Number.POSITIVE_INFINITY)
    if (Number.isFinite(firstCollege)) {
      for (let y = firstCollege - 1; y >= firstCollege - COLLEGE_GAP_YEARS; y -= 1) {
        if (y >= EXTINCTION_FIRST_SEASON_YEAR && y <= latest) years.push(y)
      }
    }
  }
  years.sort((a, b) => b - a)
  return years.slice(0, MAX_HS_SEASON_YEARS)
}

const lastKey = (name: string) =>
  (name.trim().split(/\s+/).at(-1) ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")

/**
 * Best spelling of each college partner: prefers full names from NDT/CEDA when
 * debatedata only kept last names (`"Arsht & Markoff"` → `"Andrew Arsht"`).
 */
export function collegePartnerNames(team: Pick<PastTeamProfile, "name" | "ndt" | "ceda">): string[] {
  const byLast = new Map<string, string>()
  const consider = (name: string) => {
    const key = lastKey(name)
    if (!key) return
    const prev = byLast.get(key)
    // Prefer a spelling with a given name over a bare surname.
    if (!prev || (name.includes(" ") && !prev.includes(" ")) || name.length > prev.length) {
      byLast.set(key, name)
    }
  }
  for (const name of splitPastTeamDebaters(team.name)) consider(name)
  for (const result of team.ndt) for (const name of splitPastTeamDebaters(result.team)) consider(name)
  for (const title of team.ceda) for (const name of splitPastTeamDebaters(title.team)) consider(name)
  return [...byLast.values()]
}

/**
 * High school spellings that match the college partners (exact index key,
 * {@link sameHsDebater}, or shared surname when the college side is last-name only).
 */
export function resolveHsDebaterNames(
  collegeNames: readonly string[],
  hsNames: readonly string[] = highSchoolDebaterNames(),
): string[] {
  const resolved: string[] = []
  const seen = new Set<string>()
  for (const college of collegeNames) {
    const hits = hsNames.filter(
      (hs) => sameHsDebater(hs, college) || (!college.includes(" ") && lastKey(hs) === lastKey(college)),
    )
    const names = hits.length > 0 ? hits : [college]
    for (const name of names) {
      const key = name.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      resolved.push(name)
    }
  }
  return resolved
}

/**
 * TOC and NDCA policy results for both college partners, including different
 * high school partners, oldest first.
 */
export function pastTeamHsNationals(
  team: Pick<PastTeamProfile, "name" | "ndt" | "ceda">,
  lookup: (debater: string) => NdtHighSchoolResult[] = highSchoolIndex(),
): NdtHighSchoolResult[] {
  const partners = resolveHsDebaterNames(collegePartnerNames(team))
  const seen = new Set<string>()
  const rows: NdtHighSchoolResult[] = []
  for (const partner of partners) {
    for (const result of lookup(partner)) {
      const key = `${result.tournament}|${result.year}|${result.place}|${result.rank ?? ""}|${result.debater}|${result.partners.join("&")}`
      if (seen.has(key)) continue
      seen.add(key)
      rows.push(result)
    }
  }
  return rows.sort((a, b) => a.year - b.year || a.debater.localeCompare(b.debater))
}

/**
 * Whether an Extinction Policy entry is this debater: a roster full name via
 * {@link sameHsDebater}, else a last-name match against `"Last & Last"`.
 */
export function hsPolicyEntryMatchesDebater(entry: Pick<RankingEntry, "name" | "debaters">, debater: string): boolean {
  const roster = entry.debaters?.filter(Boolean) ?? []
  if (roster.some((name) => sameHsDebater(name, debater))) return true
  const want = lastKey(debater)
  if (!want) return false
  // Full-name roster already tried; bare last-name codes need a surname hit.
  if (roster.length > 0) return roster.some((name) => lastKey(name) === want)
  return entryLastNames(entry.name).some((last) => last.replace(/-/g, "") === want)
}

/** Partners listed on the entry, excluding the college debater. */
export function hsPolicyPartners(entry: Pick<RankingEntry, "name" | "debaters">, debater: string): string[] {
  const roster = entry.debaters?.filter(Boolean) ?? []
  if (roster.length > 0) {
    return roster.filter((name) => !sameHsDebater(name, debater) && lastKey(name) !== lastKey(debater))
  }
  const want = lastKey(debater)
  return entry.name
    .split(/\s*(?:&|\/| and )\s*/i)
    .map((part) => part.trim())
    .filter((part) => part && lastKey(part) !== want)
}

/**
 * Policy season rows for `debaters` from already-loaded Extinction entries,
 * one row per debater × season × entry (a debater with two entries that
 * season keeps both). Newest season first; same season by rank.
 */
export function collectPastTeamHsSeasons(
  byYear: ReadonlyMap<number, readonly RankingEntry[]>,
  debaters: readonly string[],
): PastTeamHsSeason[] {
  const rows: PastTeamHsSeason[] = []
  for (const [year, entries] of byYear) {
    const fieldSize = entries.length
    for (const debater of debaters) {
      for (const entry of entries) {
        if (!hsPolicyEntryMatchesDebater(entry, debater)) continue
        rows.push({
          year,
          debater,
          school: entry.school,
          name: entry.name,
          partners: hsPolicyPartners(entry, debater),
          rank: entry.rank,
          fieldSize,
          bids: entry.tocBids?.length ?? 0,
          rating: toSiteRating(entry.adjustedRating),
        })
      }
    }
  }
  rows.sort((a, b) => b.year - a.year || a.rank - b.rank || a.debater.localeCompare(b.debater))
  return rows
}

/**
 * Loads Extinction HS Policy seasons for the years {@link pastTeamHsSeasonYears}
 * picks and returns matching rows for `debaters`. Failed seasons are skipped.
 */
export async function loadPastTeamHsSeasons(
  debaters: readonly string[],
  years: readonly number[],
): Promise<PastTeamHsSeason[]> {
  if (debaters.length === 0 || years.length === 0) return []
  const byYear = new Map<number, RankingEntry[]>()
  await Promise.all(
    years.map(async (year) => {
      try {
        const data = await getDebateDataCached("hspolicy", extinctionSeasonCode(year))
        byYear.set(year, extinctionEntries(data))
      } catch {
        // A missing past season file is fine; the page still shows TOC/NDCA.
      }
    }),
  )
  return collectPastTeamHsSeasons(byYear, debaters)
}
