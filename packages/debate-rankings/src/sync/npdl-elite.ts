/**
 * @fileoverview The Parli "Top 20": the twenty high schools with the most
 * parliamentary program points over the last {@link NPDL_ELITE_RANK_SEASONS}
 * seasons the National Parliamentary Debate League has published, ordered by
 * those points so #1 leads that window, and where each ranked among every
 * league school season by season, so the Schools tab can draw the same bump
 * chart the high school events use ({@link module:school-elite}).
 *
 * Scored exactly like the Parli all-time Schools list
 * ({@link module:sync/npdl-all-time}) and the high school events' program
 * points: each season a school's {@link SCHOOL_SEASON_TEAMS_PER_EVENT} best
 * teams in the league's top 100 earn {@link schoolRankingPoints}
 * (`(101 - rank) / 20`, so #1 is 5 points and #100 is 0.05). A season's chart
 * rank is by the points over a trailing window of {@link NPDL_ELITE_WINDOW}
 * seasons (one high school career). The league publishes its ranks only from
 * 2017-18 on and has no national finishes in the app, so the window is
 * whichever of the last ten finished seasons exist (nine, 2017-18 to 2025-26,
 * as of 2026).
 * @module sync/npdl-elite
 */

import type { EliteAccomplishment, EliteSchool, EliteSchoolsChart, EliteSeason } from "../leaderboard/profile/ndtEliteSchools";
import {
  SCHOOL_SEASON_TEAMS_PER_EVENT,
  rankAllSchoolStrengths,
  schoolRankingPoints,
  schoolSeasonKey,
} from "../school-seasons";
import { npdlSeasonEndYear, type NpdlRankingRow, type NpdlSeasonRankings } from "./sync-npdl-rankings";

/** How many top programs the chart follows. */
export const NPDL_ELITE_COUNT = 20;

/** Seasons back from the latest, at most, whose points pick and order the top programs: the last ten years. */
export const NPDL_ELITE_RANK_SEASONS = 10;

/** Seasons in each season's trailing points window: a four-year high school career. */
export const NPDL_ELITE_WINDOW = 4;

/** Same-origin route serving the chart. */
export const NPDL_ELITE_PATH = "/api/rankings/npdl/top-20";

/** Body of {@link NPDL_ELITE_PATH}. */
export interface NpdlEliteResponse extends EliteSchoolsChart {
  /** Seasons the chart covers, newest first (`"2025-26"`). */
  seasons: string[];
  /** `"database"` when every season came from D1, `"snapshot"` when any came from the bundled file. */
  source: "database" | "snapshot";
}

const round1 = (value: number) => Math.round(value * 10) / 10;

const pairNames = (row: Pick<NpdlRankingRow, "debater1" | "debater2">): string =>
  [row.debater1, row.debater2]
    .map((name) => name?.trim())
    .filter(Boolean)
    .join(" & ");

interface SchoolBuilding {
  school: string;
  newestYear: number;
  /** The best entries per season year, best first. */
  entries: Map<number, NpdlRankingRow[]>;
}

/**
 * The Parli Top 20 chart over the given seasons.
 *
 * @param seasons - Season rankings by season (`"2024-25"`); seasons with no team rows are skipped.
 * @param options.lastYear - Last season year (the year a season ends in) to count; later seasons are unfinished and left out.
 * @param options.count - Schools charted ({@link NPDL_ELITE_COUNT}).
 * @param options.rankSeasons - Seasons back from the latest whose points pick and order the schools ({@link NPDL_ELITE_RANK_SEASONS}).
 * @param options.window - Seasons in each season's trailing points window ({@link NPDL_ELITE_WINDOW}).
 */
export function buildNpdlEliteSchools(
  seasons: Readonly<Record<string, NpdlSeasonRankings | null | undefined>>,
  {
    lastYear = Infinity,
    count = NPDL_ELITE_COUNT,
    rankSeasons = NPDL_ELITE_RANK_SEASONS,
    window = NPDL_ELITE_WINDOW,
  }: { lastYear?: number; count?: number; rankSeasons?: number; window?: number } = {},
): Pick<NpdlEliteResponse, "seasons"> & EliteSchoolsChart {
  const counted = Object.keys(seasons)
    .filter((season) => (seasons[season]?.teams.length ?? 0) > 0 && Number(npdlSeasonEndYear(season)) <= lastYear)
    .sort((a, b) => Number(npdlSeasonEndYear(b)) - Number(npdlSeasonEndYear(a)))
    .slice(0, rankSeasons);
  if (!counted.length) return { seasons: [], firstYear: 0, lastYear: 0, schools: [] };

  const years = counted.map((season) => Number(npdlSeasonEndYear(season)));
  const newest = Math.max(...years);
  const firstYear = Math.min(...years);

  const schools = new Map<string, SchoolBuilding>();
  for (const season of counted) {
    const year = Number(npdlSeasonEndYear(season));
    for (const row of [...seasons[season]!.teams].sort((a, b) => a.rank - b.rank)) {
      const key = schoolSeasonKey(row.school);
      if (!key) continue;
      const building = schools.get(key) ?? { school: row.school.trim(), newestYear: year, entries: new Map() };
      if (year > building.newestYear) {
        building.newestYear = year;
        building.school = row.school.trim();
      }
      const kept = building.entries.get(year) ?? [];
      if (kept.length < SCHOOL_SEASON_TEAMS_PER_EVENT) {
        kept.push(row);
        building.entries.set(year, kept);
      }
      schools.set(key, building);
    }
  }

  const table = new Map<string, Map<number, number>>();
  for (const [key, building] of schools) {
    const points = new Map<number, number>();
    for (const [year, entries] of building.entries) {
      const sum = entries.reduce((total, entry) => total + schoolRankingPoints(entry.rank), 0);
      if (sum) points.set(year, sum);
    }
    if (points.size) table.set(key, points);
  }

  const windowPoints = (points: Map<number, number>, year: number) => {
    let sum = 0;
    for (let y = year - window + 1; y <= year; y++) sum += points.get(y) ?? 0;
    return round1(sum);
  };

  const ranksByYear = new Map<number, Map<string, number>>();
  for (let year = firstYear; year <= newest; year++) {
    const scored = [...table]
      .map(([key, points]) => ({ key, points: windowPoints(points, year) }))
      .filter((row) => row.points > 0)
      .sort((a, b) => b.points - a.points);
    const ranks = new Map<string, number>();
    scored.forEach((row, index) => {
      const prev = scored[index - 1];
      ranks.set(row.key, prev && prev.points === row.points ? ranks.get(prev.key)! : index + 1);
    });
    ranksByYear.set(year, ranks);
  }

  const allTime = rankAllSchoolStrengths(table, -Infinity, newest);
  const top = [...rankAllSchoolStrengths(table, newest - rankSeasons + 1, newest)]
    .sort(
      (a, b) =>
        a[1].rank - b[1].rank ||
        (allTime.get(a[0])?.rank ?? Infinity) - (allTime.get(b[0])?.rank ?? Infinity) ||
        a[0].localeCompare(b[0]),
    )
    .slice(0, count);

  const chartSchools = top.map(([key, total], index): EliteSchool => {
    const points = table.get(key)!;
    const building = schools.get(key)!;
    const list: EliteSeason[] = [];
    for (let year = firstYear; year <= newest; year++) {
      const ranks = ranksByYear.get(year)!;
      const accomplishments: EliteAccomplishment[] = (building.entries.get(year) ?? [])
        .filter((entry) => entry.rank <= 100)
        .map((entry) => ({
          kind: entry.rank === 1 ? "title" : "entry",
          label: `#${entry.rank} nationally: ${pairNames(entry) || "team unnamed"}`,
        }));
      list.push({
        year,
        rank: ranks.get(key) ?? ranks.size + 1,
        windowPoints: windowPoints(points, year),
        seasonPoints: round1(points.get(year) ?? 0),
        accomplishments,
      });
    }
    return { school: building.school, decadeRank: index + 1, total: total.score, seasons: list };
  });

  return {
    seasons: counted,
    firstYear,
    lastYear: newest,
    rankFromYear: Math.max(firstYear, newest - rankSeasons + 1),
    schools: chartSchools,
  };
}
