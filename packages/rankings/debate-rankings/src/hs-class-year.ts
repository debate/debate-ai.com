/**
 * @fileoverview Infer a HS or college debater's class year (Freshman /
 * Sophomore / Junior / Senior; F / P / J / S abbrevs kept for storage) from
 * prior-season rankings appearances and, when known, a Tabroom graduation year.
 *
 * Season years are the year a season ends in (2026-27 → 2027), matching
 * {@link currentRankingSeasonYear}. A debater whose first ranked season is the
 * current one is treated as a Freshman; four or more seasons as a Senior. The
 * same Fr / So / Jr / Sr mapping applies to college policy careers.
 *
 * Known gaps: see `dev-docs/packages/debate-rankings.mdx` (Tabroom `grad_year`
 * not auto-loaded; surname-only Extinction rows; Extinction starts 2015-16).
 * @module @debate-ai/rankings/hs-class-year
 */

/** Compact storage abbrev. Sophomore is `P` (not `So`). */
export type HsClassAbbrev = "F" | "P" | "J" | "S";

/** Full class-year label (Fr / So / Jr / Sr in prose). */
export type HsClassYear = "Freshman" | "Sophomore" | "Junior" | "Senior";

/** Where the guess came from. */
export type HsClassYearSource = "tabroom-grad-year" | "extinction-seasons" | "mixed";

/** How sure the guess is. */
export type HsClassYearConfidence = "high" | "medium" | "low";

/** One inferred class year for a named debater at a school. */
export interface HsClassYearGuess {
  debater: string;
  school: string;
  classYear: HsClassYear | null;
  abbrev: HsClassAbbrev | null;
  /** Tabroom `grad_year` when used. */
  gradYear: number | null;
  /** Season end years the debater appeared in rankings (sorted ascending). */
  seasons: number[];
  firstYear: number | null;
  lastYear: number | null;
  source: HsClassYearSource;
  confidence: HsClassYearConfidence;
}

export const HS_CLASS_ABBREV: Record<HsClassYear, HsClassAbbrev> = {
  Freshman: "F",
  Sophomore: "P",
  Junior: "J",
  Senior: "S",
};

export const HS_CLASS_YEAR_FROM_ABBREV: Record<HsClassAbbrev, HsClassYear> = {
  F: "Freshman",
  P: "Sophomore",
  J: "Junior",
  S: "Senior",
};

/**
 * Years of high school debate from the first ranked season through `current`
 * (inclusive). Returns `null` when the first year is after the current season.
 */
export function careerYearsFromFirst(firstSeasonYear: number, currentSeasonYear: number): number | null {
  if (!Number.isInteger(firstSeasonYear) || !Number.isInteger(currentSeasonYear)) return null;
  if (firstSeasonYear > currentSeasonYear) return null;
  return currentSeasonYear - firstSeasonYear + 1;
}

/**
 * Map 1–4+ career years onto F / P / J / S. Caps at Senior; never invents a
 * fifth class year from season span alone.
 */
export function classYearFromCareerYears(years: number): HsClassYear | null {
  if (!Number.isFinite(years) || years < 1) return null;
  if (years <= 1) return "Freshman";
  if (years === 2) return "Sophomore";
  if (years === 3) return "Junior";
  return "Senior";
}

/**
 * Class year from Tabroom's calendar `grad_year` relative to the current
 * season end year: graduating this spring → Senior, next year → Junior, etc.
 * Returns `null` when the student already graduated before this season.
 */
export function classYearFromGradYear(gradYear: number, currentSeasonYear: number): HsClassYear | null {
  if (!Number.isInteger(gradYear) || !Number.isInteger(currentSeasonYear)) return null;
  const yearsLeft = gradYear - currentSeasonYear;
  if (yearsLeft < 0) return null;
  if (yearsLeft === 0) return "Senior";
  if (yearsLeft === 1) return "Junior";
  if (yearsLeft === 2) return "Sophomore";
  return "Freshman";
}

/** Distinct sorted season end years. */
export function uniqueSortedSeasons(years: readonly number[]): number[] {
  return [...new Set(years.filter((y) => Number.isInteger(y)))].sort((a, b) => a - b);
}

export interface InferHsClassYearInput {
  debater: string;
  school: string;
  /** Season end years with a rankings appearance. */
  seasons?: readonly number[];
  /** Tabroom graduation calendar year, when known. */
  gradYear?: number | null;
  /** Season end year to evaluate against (defaults to caller-supplied current). */
  currentSeasonYear: number;
  /**
   * Whether season matches used full names (`sameHsDebater`) rather than
   * surname-only codes. Surname-only matches get lower confidence.
   */
  fullNameMatch?: boolean;
}

/**
 * Prefer Tabroom `grad_year` when present; otherwise map the span from the
 * earliest rankings season through the current season onto F / P / J / S.
 */
export function inferHsClassYear(input: InferHsClassYearInput): HsClassYearGuess {
  const seasons = uniqueSortedSeasons(input.seasons ?? []);
  const firstYear = seasons[0] ?? null;
  const lastYear = seasons.length ? seasons[seasons.length - 1]! : null;
  const gradYear = input.gradYear ?? null;

  let classYear: HsClassYear | null = null;
  let source: HsClassYearSource = "extinction-seasons";
  let confidence: HsClassYearConfidence = "low";

  if (gradYear != null) {
    classYear = classYearFromGradYear(gradYear, input.currentSeasonYear);
    if (classYear) {
      source = seasons.length > 0 ? "mixed" : "tabroom-grad-year";
      confidence = "high";
    }
  }

  if (!classYear && firstYear != null) {
    const years = careerYearsFromFirst(firstYear, input.currentSeasonYear);
    classYear = years == null ? null : classYearFromCareerYears(years);
    source = "extinction-seasons";
    if (input.fullNameMatch === false) confidence = "low";
    else if (seasons.length >= 2 || (years != null && years >= 2)) confidence = "medium";
    else confidence = "medium";
  }

  return {
    debater: input.debater,
    school: input.school,
    classYear,
    abbrev: classYear ? HS_CLASS_ABBREV[classYear] : null,
    gradYear,
    seasons,
    firstYear,
    lastYear,
    source,
    confidence,
  };
}

/** One debater display token paired with its inferred class year, if any. */
export interface DebaterClassYearPart {
  name: string;
  classYear: HsClassYear | null;
}

/**
 * Splits a `"Last & Last"` (or single LD) display string into per-debater
 * parts and attaches each matching guess's full class year. Unmatched names
 * keep `classYear: null`. Used by the team profile to render grades under
 * names (no F/P/J/S letter codes).
 */
export function debaterClassYearParts(
  displayNames: string,
  guesses: readonly Pick<HsClassYearGuess, "debater" | "classYear">[],
): DebaterClassYearPart[] {
  const parts = displayNames
    .split(/\s*(?:&|\/| and )\s*/i)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return [{ name: displayNames, classYear: null }];

  const byLast = new Map<string, HsClassYear>();
  for (const guess of guesses) {
    if (!guess.classYear) continue;
    const last = (guess.debater.trim().split(/\s+/).at(-1) ?? "").toLowerCase();
    if (last) byLast.set(last, guess.classYear);
  }

  return parts.map((part) => {
    const last = (part.split(/\s+/).at(-1) ?? "").toLowerCase();
    return { name: part, classYear: byLast.get(last) ?? null };
  });
}
