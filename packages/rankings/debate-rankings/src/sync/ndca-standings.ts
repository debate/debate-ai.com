/**
 * Tournament-points standings for high school and college results.
 *
 * Default scoring is Entries × DTM × PWM × ESM (`tournament-points.ts`).
 * The older illustrative `QualificationPointsTable` stays available when a
 * caller passes one explicitly; the standings page no longer uses it.
 * Unpublished DTM and PWM tiers leave a result unscored instead of guessing.
 */

import {
  scoreTournamentPoints,
  type TournamentLevel,
  type TournamentPointsScore,
} from "./tournament-points";

/** Furthest elimination round reached at a single tournament. */
export type OutroundFinish =
  | "champion"
  | "finalist"
  | "semifinalist"
  | "quarterfinalist"
  | "octofinalist"
  | "doubleOctofinalist"
  | "tripleOctofinalist"
  | "cleared"
  | "prelims";

/** Best-to-worst ordering of every outround finish, for comparison. */
const FINISH_RANK: Record<OutroundFinish, number> = {
  champion: 9,
  finalist: 8,
  semifinalist: 7,
  quarterfinalist: 6,
  octofinalist: 5,
  doubleOctofinalist: 4,
  tripleOctofinalist: 3,
  cleared: 2,
  prelims: 1,
};

/** A single team's result at a single tournament. */
export interface TournamentResult {
  teamId: string;
  tournamentName: string;
  date: string;
  division: string;
  /** Kept so older saved results still load. Default scoring does not use it. */
  bidLevel: number;
  finish: OutroundFinish;
  prelimWins: number;
  prelimLosses: number;
  /** School credited with this performance's points. */
  school?: string;
  /** High school or college. Scoring uses the same confirmed multipliers. */
  level?: TournamentLevel;
  /** Entries in the division. */
  entries?: number;
  /** Distinct schools attending. */
  schoolCount?: number;
}

/** Configurable point weights used to score a `TournamentResult`. */
export interface QualificationPointsTable {
  outroundPoints: Record<OutroundFinish, number>;
  pointsPerPrelimWin: number;
  /** Fractional bonus applied per `bidLevel`, e.g. 0.1 = +10% per level. */
  bidLevelBonusRate: number;
}

/**
 * Illustrative default point table modeled loosely on public bid-tournament
 * point structures. Not an authoritative NDCA table — override with a
 * circuit-specific table for real qualification decisions.
 */
export const DEFAULT_QUALIFICATION_POINTS_TABLE: QualificationPointsTable = {
  outroundPoints: {
    champion: 30,
    finalist: 25,
    semifinalist: 20,
    quarterfinalist: 16,
    octofinalist: 12,
    doubleOctofinalist: 8,
    tripleOctofinalist: 4,
    cleared: 0,
    prelims: 0,
  },
  pointsPerPrelimWin: 1,
  bidLevelBonusRate: 0.1,
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Returns the best-to-worst rank of a finish (higher = further in outrounds). */
export function getFinishRank(finish: OutroundFinish): number {
  return FINISH_RANK[finish];
}

/** Compares two finishes: positive if `a` is further than `b`, negative if not, 0 if tied. */
export function compareFinishes(a: OutroundFinish, b: OutroundFinish): number {
  return getFinishRank(a) - getFinishRank(b);
}

/**
 * Scores a single tournament result.
 *
 * With no table, uses the tournament-points formula and returns `null` when
 * the result cannot be scored from confirmed multipliers. Passing a table
 * keeps the older illustrative outround + prelim + bid-level calculation.
 */
export function computeTournamentPoints(
  result: Pick<
    TournamentResult,
    "finish" | "prelimWins" | "bidLevel" | "division" | "entries" | "schoolCount" | "level"
  >,
  table?: QualificationPointsTable,
): number | null {
  if (table) {
    const basePoints = table.outroundPoints[result.finish] ?? 0;
    const prelimPoints = Math.max(0, result.prelimWins) * table.pointsPerPrelimWin;
    const bidMultiplier = 1 + Math.max(0, result.bidLevel) * table.bidLevelBonusRate;
    return round2((basePoints + prelimPoints) * bidMultiplier);
  }
  return scoreTournamentPoints({
    division: result.division ?? "",
    finish: result.finish,
    prelimWins: result.prelimWins,
    entries: result.entries,
    schoolCount: result.schoolCount,
    level: result.level,
  }).points;
}

/** Full formula breakdown for one result, including unpublished reasons. */
export function explainTournamentPoints(
  result: Pick<
    TournamentResult,
    "finish" | "prelimWins" | "division" | "entries" | "schoolCount" | "level"
  >,
): TournamentPointsScore {
  return scoreTournamentPoints({
    division: result.division,
    finish: result.finish,
    prelimWins: result.prelimWins,
    entries: result.entries,
    schoolCount: result.schoolCount,
    level: result.level,
  });
}

export interface ScoredTournamentResult extends TournamentResult {
  /** Rounded tournament points, or `null` when the result is unscored. */
  points: number | null;
  score: TournamentPointsScore;
}

export interface TeamStanding {
  teamId: string;
  totalPoints: number;
  tournamentsAttended: number;
  tournamentsCounted: number;
  /** Results left out of the total because a multiplier is unpublished or inputs are missing. */
  tournamentsUnscored: number;
  record: { wins: number; losses: number };
  bestFinish: OutroundFinish;
  results: ScoredTournamentResult[];
  school?: string;
  level?: TournamentLevel;
}

export interface SchoolStanding {
  school: string;
  level?: TournamentLevel;
  totalPoints: number;
  teams: string[];
  tournamentsCounted: number;
  tournamentsUnscored: number;
}

/**
 * One tournament occurrence ranked from the team performances logged there.
 * The source scores a team's performance, not the tournament itself, so the
 * tournament total is the sum of those scored formula results.
 */
export interface TournamentStanding {
  tournamentName: string;
  date: string;
  division: string;
  level?: TournamentLevel;
  totalPoints: number;
  /** Capped entries × DTM, when every scored result shares one confirmed weight. */
  weight: number | null;
  teams: string[];
  resultsCounted: number;
  resultsUnscored: number;
}

export interface BuildStandingsOptions {
  /** Only the best N tournaments (by points) count toward `totalPoints`. Omit to count all. */
  countBestN?: number;
  /** When set, score with this illustrative table instead of the tournament-points formula. */
  pointsTable?: QualificationPointsTable;
}

/**
 * Aggregates one team's tournament results into a cumulative standing:
 * total qualification points (from its best N tournaments, if capped),
 * overall prelim record across every tournament attended, and best finish.
 */
export function buildTeamStanding(
  teamId: string,
  results: TournamentResult[],
  options: BuildStandingsOptions = {},
): TeamStanding {
  const scored: ScoredTournamentResult[] = results.map((result) => {
    const score = options.pointsTable
      ? {
          points: computeTournamentPoints(result, options.pointsTable),
          cappedEntries: null,
          weight: null,
          dtm: null,
          pwm: null,
          esm: null,
          unpublished: [],
        }
      : explainTournamentPoints(result);
    return { ...result, points: score.points, score };
  });

  const scoredOnly = scored.filter((result) => result.points != null);
  const sortedByPoints = [...scoredOnly].sort((a, b) => (b.points ?? 0) - (a.points ?? 0));
  const countedResults =
    options.countBestN != null
      ? sortedByPoints.slice(0, Math.max(0, options.countBestN))
      : sortedByPoints;

  const totalPoints = round2(
    countedResults.reduce((sum, result) => sum + (result.points ?? 0), 0),
  );

  const record = results.reduce(
    (acc, result) => ({
      wins: acc.wins + Math.max(0, result.prelimWins),
      losses: acc.losses + Math.max(0, result.prelimLosses),
    }),
    { wins: 0, losses: 0 },
  );

  const bestFinish = results.reduce<OutroundFinish>(
    (best, result) =>
      getFinishRank(result.finish) > getFinishRank(best) ? result.finish : best,
    "prelims",
  );

  const school = results.find((result) => result.school)?.school;
  const level = results.find((result) => result.level)?.level;

  return {
    teamId,
    totalPoints,
    tournamentsAttended: results.length,
    tournamentsCounted: countedResults.length,
    tournamentsUnscored: scored.length - scoredOnly.length,
    record,
    bestFinish,
    results: scored,
    ...(school ? { school } : {}),
    ...(level ? { level } : {}),
  };
}

/**
 * School points: each scored team performance adds that team's tournament
 * points to the school's total. Unscored results are counted, not guessed.
 */
export function buildSchoolStandings(
  resultsByTeam: Record<string, TournamentResult[]>,
  options: BuildStandingsOptions = {},
): SchoolStanding[] {
  const bySchool = new Map<string, SchoolStanding>();
  for (const standing of buildStandings(resultsByTeam, options)) {
    const school = standing.school?.trim();
    if (!school) continue;
    const key = `${standing.level ?? ""}:${school}`;
    const current = bySchool.get(key) ?? {
      school,
      ...(standing.level ? { level: standing.level } : {}),
      totalPoints: 0,
      teams: [],
      tournamentsCounted: 0,
      tournamentsUnscored: 0,
    };
    current.totalPoints = round2(current.totalPoints + standing.totalPoints);
    if (!current.teams.includes(standing.teamId)) current.teams.push(standing.teamId);
    current.tournamentsCounted += standing.tournamentsCounted;
    current.tournamentsUnscored += standing.tournamentsUnscored;
    bySchool.set(key, current);
  }
  return [...bySchool.values()].sort((a, b) => b.totalPoints - a.totalPoints || a.school.localeCompare(b.school));
}

/**
 * Ranks tournament occurrences by the sum of scored team-performance points
 * logged at that name, date, division and level. Unscored results are counted
 * and add nothing. High school and college stay separate rows.
 */
export function buildTournamentStandings(
  resultsByTeam: Record<string, TournamentResult[]>,
  options: BuildStandingsOptions = {},
): TournamentStanding[] {
  const byTournament = new Map<string, TournamentStanding & { weights: Set<number> }>();
  for (const standing of buildStandings(resultsByTeam, options)) {
    for (const result of standing.results) {
      const key = `${result.level ?? ""}:${result.tournamentName}:${result.date}:${result.division}`;
      const current = byTournament.get(key) ?? {
        tournamentName: result.tournamentName,
        date: result.date,
        division: result.division,
        ...(result.level ? { level: result.level } : {}),
        totalPoints: 0,
        weight: null,
        teams: [],
        resultsCounted: 0,
        resultsUnscored: 0,
        weights: new Set<number>(),
      };
      if (result.points == null) {
        current.resultsUnscored += 1;
      } else {
        current.totalPoints = round2(current.totalPoints + result.points);
        current.resultsCounted += 1;
        if (result.score.weight != null) current.weights.add(result.score.weight);
      }
      if (!current.teams.includes(result.teamId)) current.teams.push(result.teamId);
      byTournament.set(key, current);
    }
  }
  return [...byTournament.values()]
    .map(({ weights, ...row }) => ({
      ...row,
      weight: weights.size === 1 ? [...weights][0]! : null,
    }))
    .sort(
      (a, b) =>
        b.totalPoints - a.totalPoints ||
        a.tournamentName.localeCompare(b.tournamentName) ||
        a.date.localeCompare(b.date),
    );
}

/** Builds a `TeamStanding` for every team keyed in `resultsByTeam`. */
export function buildStandings(
  resultsByTeam: Record<string, TournamentResult[]>,
  options: BuildStandingsOptions = {},
): TeamStanding[] {
  return Object.entries(resultsByTeam).map(([teamId, results]) =>
    buildTeamStanding(teamId, results, options),
  );
}

export interface RankedTeamStanding extends TeamStanding {
  rank: number;
}

/**
 * Ranks standings by total points (descending), tie-broken by team id for a
 * stable, deterministic order. Ties share no rank number ("dense" ranking is
 * not applied) — each row gets the next sequential rank.
 */
export function rankStandings(standings: TeamStanding[]): RankedTeamStanding[] {
  const sorted = [...standings].sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    return a.teamId.localeCompare(b.teamId);
  });
  return sorted.map((standing, index) => ({ ...standing, rank: index + 1 }));
}

export interface QualificationOptions {
  minPoints?: number;
  maxQualifiers?: number;
}

/** Filters ranked standings down to teams that meet a points threshold and/or field cap. */
export function getQualifiedTeams(
  standings: RankedTeamStanding[],
  options: QualificationOptions = {},
): RankedTeamStanding[] {
  let qualified = standings;
  if (options.minPoints != null) {
    const minPoints = options.minPoints;
    qualified = qualified.filter((standing) => standing.totalPoints >= minPoints);
  }
  if (options.maxQualifiers != null) {
    qualified = qualified.slice(0, Math.max(0, options.maxQualifiers));
  }
  return qualified;
}
