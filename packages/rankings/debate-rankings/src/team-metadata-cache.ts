/**
 * @fileoverview Per-visit caches for team metadata the rankings UI looks up
 * on every row: school logo resolution, school-name normalization, and the
 * school/debaters parts of a team label. Without these, scrolling or
 * re-rendering thousands of ranking rows re-slugifies the same school names
 * and re-parses the same labels.
 * @module @debate-ai/rankings/team-metadata-cache
 */

import type { TeamDisplayParts } from "./team-display"

/** Cached {@link getSchoolLogo} / {@link findSchoolAsset} results, keyed by school string. */
const schoolLogoHits = new Map<string, unknown>()

/** Cached {@link normalizeSchool} results. */
const normalizedSchools = new Map<string, string>()

/** Cached {@link teamDisplayParts} results, keyed by `school|name|label`. */
const displayParts = new Map<string, TeamDisplayParts>()

/** Returns a previously computed logo for `school`, or `undefined` if never looked up. */
export function readCachedSchoolLogo<T>(school: string): T | null | undefined {
  if (!schoolLogoHits.has(school)) return undefined
  return schoolLogoHits.get(school) as T | null
}

/** Remembers the logo lookup for `school` (including a `null` miss). */
export function writeCachedSchoolLogo(school: string, logo: unknown): void {
  schoolLogoHits.set(school, logo)
}

/** Returns a previously normalized school name, or `undefined` if never looked up. */
export function readCachedNormalizedSchool(school: string): string | undefined {
  return normalizedSchools.get(school)
}

/** Remembers the normalized form of `school`. */
export function writeCachedNormalizedSchool(school: string, normalized: string): void {
  normalizedSchools.set(school, normalized)
}

/** Cache key for {@link teamDisplayParts}. */
export function teamDisplayPartsCacheKey(input: {
  label?: string | null
  school?: string | null
  name?: string | null
}): string {
  return `${input.school ?? ""}|${input.name ?? ""}|${input.label ?? ""}`
}

/** Returns previously computed display parts, or `undefined` if never looked up. */
export function readCachedTeamDisplayParts(key: string): TeamDisplayParts | undefined {
  return displayParts.get(key)
}

/** Remembers display parts for `key`. */
export function writeCachedTeamDisplayParts(key: string, parts: TeamDisplayParts): void {
  displayParts.set(key, parts)
}

/** Clears every team-metadata cache (for tests). */
export function clearTeamMetadataCache(): void {
  schoolLogoHits.clear()
  normalizedSchools.clear()
  displayParts.clear()
}
