/**
 * @fileoverview Collect Extinction.GG season appearances for HS and college
 * debaters and turn them into {@link inferHsClassYear} guesses. Reuses the
 * entry matcher ({@link hsPolicyEntryMatchesDebater}) so full-name and
 * `"Last & Last"` spellings behave the same as past-team seasons.
 * @module leaderboard/profile/hsClassYearScan
 */

import { schoolSeasonKey } from "../../school-seasons";
import type { RankingEntry } from "../../types";
import {
  inferHsClassYear,
  uniqueSortedSeasons,
  type HsClassYearGuess,
} from "../../hs-class-year";
import { sameHsDebater } from "./hsAllTimeTeams";
import { hsPolicyEntryMatchesDebater, splitPastTeamDebaters } from "./pastTeamHsSeasons";

/** One ranked appearance of a named (or surname-only) debater. */
export interface HsClassYearAppearance {
  /** Season end year. */
  year: number;
  /** School as Extinction spelled it. */
  school: string;
  /** Best spelling available that season (full name when present). */
  debater: string;
  /** Extinction format id (`hspf` / `hsld` / `hspolicy` / `collegepolicy`). */
  format: string;
  /** True when the match used a full roster name, not surname-only. */
  fullNameMatch: boolean;
}

/**
 * Debater names to scan for an entry: Extinction full names when present,
 * else the `"Last & Last"` (or LD) parts of `name`.
 */
export function entryDebaterNames(entry: Pick<RankingEntry, "name" | "debaters">): string[] {
  const roster = entry.debaters?.map((n) => n.trim()).filter(Boolean) ?? [];
  if (roster.length > 0) return roster;
  return splitPastTeamDebaters(entry.name);
}

/**
 * Whether an entry is this debater at this school (school key match when
 * `school` is set; otherwise any school).
 */
export function entryMatchesDebaterAtSchool(
  entry: Pick<RankingEntry, "name" | "debaters" | "school">,
  debater: string,
  school?: string | null,
): { matches: boolean; fullNameMatch: boolean } {
  if (school) {
    const want = schoolSeasonKey(school);
    const got = schoolSeasonKey(entry.school);
    if (want && got && want !== got) return { matches: false, fullNameMatch: false };
  }
  const roster = entry.debaters?.filter(Boolean) ?? [];
  if (roster.some((name) => sameHsDebater(name, debater))) {
    return { matches: true, fullNameMatch: true };
  }
  if (!hsPolicyEntryMatchesDebater(entry, debater)) {
    return { matches: false, fullNameMatch: false };
  }
  return { matches: true, fullNameMatch: roster.length > 0 && roster.some((n) => sameHsDebater(n, debater)) };
}

/**
 * Appearances of `debaters` across already-loaded season → entries maps.
 * Prefer school-scoped matches; when `school` is omitted, keep every hit.
 */
export function collectHsClassYearAppearances(
  byYear: ReadonlyMap<number, readonly RankingEntry[]>,
  debaters: readonly string[],
  options: { school?: string | null; format?: string } = {},
): HsClassYearAppearance[] {
  const rows: HsClassYearAppearance[] = [];
  for (const [year, entries] of byYear) {
    for (const debater of debaters) {
      for (const entry of entries) {
        const hit = entryMatchesDebaterAtSchool(entry, debater, options.school);
        if (!hit.matches) continue;
        const roster = entry.debaters?.filter(Boolean) ?? [];
        const spelling =
          roster.find((name) => sameHsDebater(name, debater)) ??
          roster.find((name) => name.toLowerCase().endsWith((debater.trim().split(/\s+/).at(-1) ?? "").toLowerCase())) ??
          debater;
        rows.push({
          year,
          school: entry.school,
          debater: spelling,
          format: options.format ?? "",
          fullNameMatch: hit.fullNameMatch,
        });
      }
    }
  }
  rows.sort((a, b) => a.year - b.year || a.debater.localeCompare(b.debater));
  return rows;
}

/**
 * Build class-year guesses for each requested debater from appearance rows.
 */
export function guessesFromAppearances(
  debaters: readonly string[],
  school: string,
  appearances: readonly HsClassYearAppearance[],
  currentSeasonYear: number,
  gradYears: ReadonlyMap<string, number> = new Map(),
): HsClassYearGuess[] {
  return debaters.map((debater) => {
    const own = appearances.filter(
      (row) => sameHsDebater(row.debater, debater) || row.debater.toLowerCase() === debater.toLowerCase(),
    );
    const seasons = uniqueSortedSeasons(own.map((row) => row.year));
    const fullNameMatch = own.some((row) => row.fullNameMatch);
    const gradKey = [...gradYears.keys()].find((key) => sameHsDebater(key, debater));
    return inferHsClassYear({
      debater,
      school,
      seasons,
      gradYear: gradKey != null ? gradYears.get(gradKey) : null,
      currentSeasonYear,
      fullNameMatch: fullNameMatch || own.length === 0,
    });
  });
}

/**
 * Stable lookup key for a stored guess: school handle + last name (+ given
 * name when present), so team pages can resolve without exact spelling.
 */
export function hsClassYearStorageKey(school: string, debater: string): string {
  const schoolKey = schoolSeasonKey(school);
  const parts = debater
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const last = parts.at(-1) ?? "";
  const given = parts.slice(0, -1).join("-");
  return given ? `${schoolKey}|${last}|${given}` : `${schoolKey}|${last}`;
}

/**
 * Index every debater on a season's entries into appearance rows (one per
 * person × entry). Used by the admin bulk scan.
 */
export function appearancesFromSeasonEntries(
  year: number,
  format: string,
  entries: readonly RankingEntry[],
): HsClassYearAppearance[] {
  const rows: HsClassYearAppearance[] = [];
  for (const entry of entries) {
    const names = entryDebaterNames(entry);
    for (const debater of names) {
      const fullNameMatch = (entry.debaters?.length ?? 0) > 0 && debater.includes(" ");
      rows.push({
        year,
        school: entry.school,
        debater,
        format,
        fullNameMatch,
      });
    }
  }
  return rows;
}
