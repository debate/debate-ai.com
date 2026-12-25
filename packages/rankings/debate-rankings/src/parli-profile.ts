/**
 * @fileoverview Parliamentary ranking profiles: the `@handle` links an HS
 * Parli or College Parli row opens, and the lookups that turn a handle back
 * into that team or school across every saved season.
 *
 * Handles follow the same rules as the Elo ranking tables
 * ({@link teamHandle}, {@link schoolHandle}). A high school whose short NPDL
 * name is also a college page (`Redlands`, `Trinity`, `Liberty`, `Notre Dame`)
 * lives at `<handle>-high`, so the parliamentary high school does not open
 * the college.
 *
 * React-free, so the Worker can import it. Season rows are passed in; this
 * module does not fetch.
 * @module parli-profile
 */

import type { CollegeParliSchoolRow, CollegeParliSeasonRankings, CollegeParliTeamRow } from "./sync/college-parli-rankings";
import type { NpdlRankingRow, NpdlSeasonRankings } from "./sync/sync-npdl-rankings";
import {
  canonicalSchoolHandle,
  profileSlug,
  schoolHandle,
  teamHandle,
  teamInitialsHandle,
  teamSlug,
} from "./leaderboard/profile/rankingProfileHelpers";
import { COLLEGE_HANDLE_ALIASES, COLLEGE_SCHOOL_NAMES } from "./schools/school-alias-data";

/** Which parliamentary ranking a profile came from. */
export type ParliProfileLevel = "hs" | "college";

/** Same-origin profile lookup. */
export const PARLI_PROFILE_PATH = "/api/rankings/parli-profile";

/** One season of a parliamentary team. */
export interface ParliTeamSeason {
  season: string;
  rank: number;
  fieldSize: number;
  region: string | null;
  points: number | null;
  wins: number | null;
  losses: number | null;
  winPct: number | null;
  elimWins: number | null;
  elimLosses: number | null;
}

/** One parliamentary team across the seasons it was ranked. */
export interface ParliTeamProfile {
  level: ParliProfileLevel;
  school: string;
  debaters: string;
  handle: string;
  schoolHandle: string;
  seasons: ParliTeamSeason[];
}

/** One team on a parliamentary school page. */
export interface ParliSchoolTeam {
  debaters: string;
  handle: string;
  rank: number;
  points: number | null;
  wins: number | null;
  losses: number | null;
}

/** One season of a parliamentary school. */
export interface ParliSchoolSeason {
  season: string;
  rank: number | null;
  fieldSize: number;
  region: string | null;
  points: number | null;
  wins: number | null;
  losses: number | null;
  teams: ParliSchoolTeam[];
}

/** One parliamentary school across the seasons it appears. */
export interface ParliSchoolProfile {
  level: ParliProfileLevel;
  name: string;
  handle: string;
  seasons: ParliSchoolSeason[];
}

/** Body of {@link PARLI_PROFILE_PATH}. */
export interface ParliProfileResponse {
  team: ParliTeamProfile | null;
  school: ParliSchoolProfile | null;
}

/** Debaters of an NPDL team row, `"Chien & Suto"`. */
export function npdlTeamName(row: Pick<NpdlRankingRow, "debater1" | "debater2">): string {
  return [row.debater1, row.debater2].filter(Boolean).join(" & ");
}

const COLLEGE_HANDLES: ReadonlySet<string> = (() => {
  const handles = new Set<string>();
  for (const handle of Object.keys(COLLEGE_SCHOOL_NAMES)) handles.add(handle);
  for (const handle of Object.values(COLLEGE_HANDLE_ALIASES)) handles.add(handle);
  for (const names of Object.values(COLLEGE_SCHOOL_NAMES)) {
    for (const name of names) handles.add(schoolHandle(name));
  }
  return handles;
})();

/**
 * True when this short high school name would otherwise open a college page:
 * its handle is a college's (`Redlands`, `Trinity`).
 */
function hsParliNameOpensCollege(school: string): boolean {
  return COLLEGE_HANDLES.has(schoolHandle(school));
}

/** The `@handle` of a parliamentary school. */
export function parliSchoolHandle(school: string, level: ParliProfileLevel): string {
  const handle = schoolHandle(school);
  if (level === "hs" && hsParliNameOpensCollege(school)) {
    return handle.endsWith("-high") ? handle : `${handle}-high`;
  }
  return handle;
}

/** Path of a parliamentary school's page. */
export function parliSchoolHref(school: string, level: ParliProfileLevel): string {
  return `/@${parliSchoolHandle(school, level)}`;
}

/** The `@handle` of a parliamentary team: its school plus last names. */
export function parliTeamHandle(school: string, debaters: string, level: ParliProfileLevel): string {
  const schoolPart = parliSchoolHandle(school, level);
  const base = teamHandle({ school, name: debaters });
  const plainSchool = schoolHandle(school);
  if (schoolPart !== plainSchool && base.startsWith(`${plainSchool}-`)) {
    return `${schoolPart}${base.slice(plainSchool.length)}`;
  }
  if (schoolPart !== plainSchool && base === plainSchool) return schoolPart;
  return base;
}

/** Path of a parliamentary team's page. */
export function parliTeamHref(school: string, debaters: string, level: ParliProfileLevel): string {
  return `/@${parliTeamHandle(school, debaters, level)}`;
}

function decodeHandle(slug: string): string {
  try {
    return profileSlug(decodeURIComponent(slug ?? ""));
  } catch {
    return profileSlug(slug ?? "");
  }
}

function teamMatches(handle: string, school: string, debaters: string, level: ParliProfileLevel): boolean {
  const target = decodeHandle(handle);
  if (!target || !debaters) return false;
  const entry = { school, name: debaters };
  return (
    parliTeamHandle(school, debaters, level) === target ||
    teamHandle(entry) === target ||
    teamInitialsHandle(entry) === target ||
    teamSlug(entry) === target
  );
}

function schoolMatches(handle: string, school: string, level: ParliProfileLevel): boolean {
  const target = decodeHandle(handle);
  if (!target) return false;
  const canonical = canonicalSchoolHandle(target);
  const current = parliSchoolHandle(school, level);
  // Match the parliamentary handle only. An HS short name that is also a
  // college (`Redlands`) lives at `<handle>-high`, so `/@redlands` stays the college.
  return current === target || current === canonical;
}

function hsTeamSeason(season: string, row: NpdlRankingRow, fieldSize: number): ParliTeamSeason {
  return {
    season,
    rank: row.rank,
    fieldSize,
    region: row.region,
    points: row.points,
    wins: null,
    losses: null,
    winPct: null,
    elimWins: null,
    elimLosses: null,
  };
}

function collegeTeamSeason(season: string, row: CollegeParliTeamRow, fieldSize: number): ParliTeamSeason {
  return {
    season,
    rank: row.rank,
    fieldSize,
    region: null,
    points: null,
    wins: row.wins,
    losses: row.losses,
    winPct: row.winPct,
    elimWins: row.elimWins,
    elimLosses: row.elimLosses,
  };
}

function hsSchoolTeams(rows: readonly NpdlRankingRow[], school: string): ParliSchoolTeam[] {
  return rows
    .filter((row) => row.school === school && npdlTeamName(row))
    .map((row) => ({
      debaters: npdlTeamName(row),
      handle: parliTeamHandle(row.school, npdlTeamName(row), "hs"),
      rank: row.rank,
      points: row.points,
      wins: null,
      losses: null,
    }));
}

function collegeSchoolTeams(rows: readonly CollegeParliTeamRow[], school: string): ParliSchoolTeam[] {
  return rows
    .filter((row) => row.school === school)
    .map((row) => ({
      debaters: row.debaters,
      handle: parliTeamHandle(row.school, row.debaters, "college"),
      rank: row.rank,
      points: null,
      wins: row.wins,
      losses: row.losses,
    }));
}

/**
 * The parliamentary team `handle` names, HS first and then college.
 * Several pairs that share last names at one school are returned as the
 * first match; {@link findParliTeams} lists every one.
 */
export function findParliTeam(
  handle: string,
  hsSeasons: readonly (NpdlSeasonRankings | null | undefined)[],
  collegeSeasons: readonly (CollegeParliSeasonRankings | null | undefined)[],
): ParliTeamProfile | null {
  return findParliTeams(handle, hsSeasons, collegeSeasons)[0] ?? null;
}

/** Every parliamentary team `handle` names, newest season first within each. */
export function findParliTeams(
  handle: string,
  hsSeasons: readonly (NpdlSeasonRankings | null | undefined)[],
  collegeSeasons: readonly (CollegeParliSeasonRankings | null | undefined)[],
): ParliTeamProfile[] {
  const found = new Map<string, ParliTeamProfile>();
  const consider = (
    level: ParliProfileLevel,
    season: string,
    school: string,
    debaters: string,
    row: ParliTeamSeason,
  ) => {
    if (!teamMatches(handle, school, debaters, level)) return;
    const key = `${level}|${school}|${debaters}`;
    const current = found.get(key);
    if (current) current.seasons.push(row);
    else {
      found.set(key, {
        level,
        school,
        debaters,
        handle: parliTeamHandle(school, debaters, level),
        schoolHandle: parliSchoolHandle(school, level),
        seasons: [row],
      });
    }
  };

  for (const rankings of hsSeasons) {
    if (!rankings) continue;
    for (const row of rankings.teams) {
      const debaters = npdlTeamName(row);
      consider("hs", rankings.season, row.school, debaters, hsTeamSeason(rankings.season, row, rankings.teams.length));
    }
  }
  for (const rankings of collegeSeasons) {
    if (!rankings) continue;
    for (const row of rankings.teams) {
      consider(
        "college",
        rankings.season,
        row.school,
        row.debaters,
        collegeTeamSeason(rankings.season, row, rankings.teams.length),
      );
    }
  }
  for (const team of found.values()) team.seasons.sort((a, b) => b.season.localeCompare(a.season));
  return [...found.values()];
}

function schoolSeasonFromHs(rankings: NpdlSeasonRankings, school: string): ParliSchoolSeason | null {
  const ranked = rankings.schools.find((row) => row.school === school);
  const teams = hsSchoolTeams(rankings.teams, school);
  if (!ranked && teams.length === 0) return null;
  return {
    season: rankings.season,
    rank: ranked?.rank ?? null,
    fieldSize: rankings.schools.length,
    region: ranked?.region ?? rankings.teams.find((row) => row.school === school)?.region ?? null,
    points: ranked?.points ?? null,
    wins: null,
    losses: null,
    teams,
  };
}

function schoolSeasonFromCollege(rankings: CollegeParliSeasonRankings, school: string): ParliSchoolSeason | null {
  const ranked = rankings.schools.find((row: CollegeParliSchoolRow) => row.school === school);
  const teams = collegeSchoolTeams(rankings.teams, school);
  if (!ranked && teams.length === 0) return null;
  return {
    season: rankings.season,
    rank: ranked?.rank ?? null,
    fieldSize: rankings.schools.length,
    region: null,
    points: null,
    wins: ranked?.wins ?? null,
    losses: ranked?.losses ?? null,
    teams,
  };
}

/** The parliamentary school `handle` names, HS first and then college. */
export function findParliSchool(
  handle: string,
  hsSeasons: readonly (NpdlSeasonRankings | null | undefined)[],
  collegeSeasons: readonly (CollegeParliSeasonRankings | null | undefined)[],
): ParliSchoolProfile | null {
  const hsNames = new Set<string>();
  for (const rankings of hsSeasons) {
    if (!rankings) continue;
    for (const row of [...rankings.teams, ...rankings.schools]) {
      if (schoolMatches(handle, row.school, "hs")) hsNames.add(row.school);
    }
  }
  if (hsNames.size > 0) {
    const name = [...hsNames][0]!;
    const seasons: ParliSchoolSeason[] = [];
    for (const rankings of hsSeasons) {
      if (!rankings) continue;
      const season = schoolSeasonFromHs(rankings, name);
      if (season) seasons.push(season);
    }
    seasons.sort((a, b) => b.season.localeCompare(a.season));
    return { level: "hs", name, handle: parliSchoolHandle(name, "hs"), seasons };
  }

  const collegeNames = new Set<string>();
  for (const rankings of collegeSeasons) {
    if (!rankings) continue;
    for (const row of [...rankings.teams, ...rankings.schools]) {
      if (schoolMatches(handle, row.school, "college")) collegeNames.add(row.school);
    }
  }
  if (collegeNames.size === 0) return null;
  const name = [...collegeNames][0]!;
  const seasons: ParliSchoolSeason[] = [];
  for (const rankings of collegeSeasons) {
    if (!rankings) continue;
    const season = schoolSeasonFromCollege(rankings, name);
    if (season) seasons.push(season);
  }
  seasons.sort((a, b) => b.season.localeCompare(a.season));
  return { level: "college", name, handle: parliSchoolHandle(name, "college"), seasons };
}
