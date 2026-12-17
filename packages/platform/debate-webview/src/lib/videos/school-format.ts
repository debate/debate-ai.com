/**
 * @fileoverview Infers a debate video style from school names on a pairing.
 *
 * The rankings school lists behind `GET /api/schools` (`byFormat`) say which
 * formats a school competes in. A team label's school (`"Harker AB"` →
 * `"Harker"`) is matched against those lists; when both sides (or the one
 * side we have) land on a single shared format that maps to a video style,
 * that style is returned. Ambiguous or empty matches leave the style unset.
 *
 * @module lib/videos/school-format
 */

import {
  teamsNDT,
  teamsVLD,
  teamsNFA,
  teamsVPF,
  teamsVCX,
} from "@debate-ai/rankings/data/debate-school-names";
// Deep import: the package barrel pulls the rankings submodule CSVs.
import {
  normalizeSchool,
  parseTeamLabel,
  schoolMatchScore,
} from "@debate-ai/rankings/src/team-lookup";

/** Format keys as `/api/schools` exposes them under `byFormat`. */
export type SchoolFormatKey = "ndt" | "vld" | "nfa" | "vpf" | "vcx";

/** Video style ints for formats that the library files as rounds. NFA has none. */
export const STYLE_FOR_SCHOOL_FORMAT: Partial<Record<SchoolFormatKey, number>> = {
  vcx: 1,
  vpf: 2,
  vld: 3,
  ndt: 4,
};

const FORMAT_KEYS: SchoolFormatKey[] = ["ndt", "vld", "nfa", "vpf", "vcx"];

function parseSchoolList(raw: string): string[] {
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Per-format school names from the rankings lists (state suffix kept for matching). */
const SCHOOLS_BY_FORMAT: Record<SchoolFormatKey, string[]> = {
  ndt: parseSchoolList(teamsNDT),
  vld: parseSchoolList(teamsVLD),
  nfa: parseSchoolList(teamsNFA),
  vpf: parseSchoolList(teamsVPF),
  vcx: parseSchoolList(teamsVCX),
};

/** One school found on a team label, and the formats its name appears in. */
export interface SchoolFormatHit {
  /** School text taken from the team label (no entry code). */
  name: string;
  /** Rankings format keys that list this school. */
  formats: SchoolFormatKey[];
  /** Video styles those formats map to (NFA omitted). */
  styles: number[];
}

export interface SchoolFormatInference {
  /** The style both sides (or the one side) uniquely imply, else `null`. */
  style: number | null;
  /** `"unique"` when `style` is set; `"ambiguous"` when several remain; else `"none"`. */
  confidence: "unique" | "ambiguous" | "none";
  /** Per-team school readings. */
  schools: SchoolFormatHit[];
  /** Format keys still in play after intersecting the schools. */
  formats: SchoolFormatKey[];
}

/**
 * The school a team label names. Prefers a trailing entry code
 * (`"Michigan BS"` → `"Michigan"`); otherwise the whole label after seeds.
 */
export function schoolFromTeamLabel(team: string | null | undefined): string | null {
  const trimmed = (team ?? "").trim().replace(/#\s*\d+/g, " ").replace(/\s+/g, " ").trim();
  if (!trimmed) return null;
  const parsed = parseTeamLabel(trimmed);
  if (parsed?.school) return parsed.school;
  // Long names ("Michigan Barrett & Song"): keep words before the first
  // lowercase-looking surname run by taking the leading capitalized phrase.
  const beforeDebaters = trimmed.split(/\s+(?:&|\/| and )\s+/i)[0]?.trim();
  if (beforeDebaters && beforeDebaters !== trimmed) {
    // "Michigan Barrett" → drop a trailing capitalized surname token when
    // there is still a school word ahead of it.
    const words = beforeDebaters.split(" ");
    if (words.length >= 2 && /^[A-Z][a-z]+$/.test(words[words.length - 1]!)) {
      return words.slice(0, -1).join(" ");
    }
    return beforeDebaters;
  }
  return trimmed;
}

/**
 * Formats a school name appears in, by best {@link schoolMatchScore} hit in
 * each list (score ≥ 1). Empty when nothing matches.
 */
export function formatsForSchool(school: string): SchoolFormatKey[] {
  const name = school.trim();
  if (name.length < 2) return [];
  const hits: SchoolFormatKey[] = [];
  for (const key of FORMAT_KEYS) {
    let best = 0;
    for (const listed of SCHOOLS_BY_FORMAT[key]) {
      const score = schoolMatchScore(name, listed.replace(/\s*\([^)]*\)\s*$/, ""));
      if (score > best) best = score;
      if (best >= 3) break;
    }
    if (best >= 1) hits.push(key);
  }
  return hits;
}

function stylesForFormats(formats: SchoolFormatKey[]): number[] {
  return [
    ...new Set(
      formats
        .map((key) => STYLE_FOR_SCHOOL_FORMAT[key])
        .filter((style): style is number => style !== undefined),
    ),
  ];
}

/**
 * Infers a video style from one or two team labels by looking their schools
 * up in the rankings format lists.
 */
export function inferStyleFromSchools(
  affTeam?: string | null,
  negTeam?: string | null,
): SchoolFormatInference {
  const labels = [affTeam, negTeam].filter((t): t is string => !!t?.trim());
  const schools: SchoolFormatHit[] = [];
  for (const label of labels) {
    const name = schoolFromTeamLabel(label);
    if (!name) continue;
    const formats = formatsForSchool(name);
    schools.push({ name, formats, styles: stylesForFormats(formats) });
  }

  if (schools.length === 0) {
    return { style: null, confidence: "none", schools, formats: [] };
  }

  // Intersection of format keys across every school we could read.
  let formats = schools[0]!.formats.slice();
  for (const school of schools.slice(1)) {
    const set = new Set(school.formats);
    formats = formats.filter((key) => set.has(key));
  }

  const styles = stylesForFormats(formats);
  if (styles.length === 1) {
    return { style: styles[0]!, confidence: "unique", schools, formats };
  }
  if (styles.length > 1 || formats.length > 0) {
    return { style: null, confidence: "ambiguous", schools, formats };
  }
  return { style: null, confidence: "none", schools, formats };
}

/** Test helper: whether a normalized school token is in a format list. */
export function schoolListedInFormat(school: string, format: SchoolFormatKey): boolean {
  const needle = normalizeSchool(school);
  return SCHOOLS_BY_FORMAT[format].some(
    (listed) => normalizeSchool(listed.replace(/\s*\([^)]*\)\s*$/, "")) === needle,
  );
}
