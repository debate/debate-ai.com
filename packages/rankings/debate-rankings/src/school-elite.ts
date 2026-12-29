/**
 * @fileoverview The high school "Top 20" per event (Policy, Lincoln-Douglas,
 * Public Forum): the twenty programs with the most program-strength points in
 * that event over the last {@link HS_ELITE_RANK_SEASONS} seasons (twenty years),
 * ordered by those points so #1 leads that window
 * ({@link schoolStrengthTable}: TOC finishes back to 1972 and NDCA, Cal and
 * Glenbrooks and NSDA finishes, plus top-100
 * entries and TOC qualifiers from 2015-16 on), and where each ranked among
 * every program in the event season by season, so the Schools tab can draw
 * the same bump chart it draws for the NDT. The chart covers the last
 * {@link HS_ELITE_SEASONS} seasons (twenty years) of available data. A
 * season's rank is by the points over a trailing window of
 * {@link HS_ELITE_WINDOW} seasons (one high school career). Each season also
 * lists what the school did that year (TOC finishes, its best ranked entries)
 * for the tooltip.
 *
 * The app's server builds this from the stored season rows
 * (`/api/rankings/school-elite`), since the ranked entries live in D1.
 * @module @debate-ai/rankings/school-elite
 */

import type {
  EliteAccomplishment,
  EliteSchool,
  EliteSchoolsChart,
  EliteSeason,
} from "./leaderboard/profile/ndtEliteSchools";
import {
  rankAllSchoolStrengths,
  schoolStrengthTable,
  type SchoolSeason,
  type SchoolSeasonEvent,
  type SchoolSeasonPoints,
  type SchoolStrengthEventRanks,
  type SchoolStrengthRank,
} from "./school-seasons";
import { latestProgramMomentum, type ProgramMomentum } from "./program-momentum";
import { bundledHsProgramRecords } from "./sync/hs-program-records";
import { tocSchoolMatcher, type TocSchoolRecord } from "./sync/toc-champions";

/** How many top programs each event's chart follows. */
export const HS_ELITE_COUNT = 20;

/** How many seasons back the chart goes at most, the latest included: the last twenty years. */
export const HS_ELITE_SEASONS = 20;

/** Seasons, the latest included, whose points pick and order the top programs: the last twenty years. */
export const HS_ELITE_RANK_SEASONS = 20;

/** Seasons in each season's trailing points window: a four-year high school career. */
export const HS_ELITE_WINDOW = 4;

/** Same-origin route serving one event's chart. */
export const SCHOOL_ELITE_PATH = "/api/rankings/school-elite";

/** Body of {@link SCHOOL_ELITE_PATH}. */
export interface SchoolEliteResponse extends EliteSchoolsChart {
  event: SchoolSeasonEvent;
  /** Finished seasons of ranked entries the server has not built yet; the chart covers the rest. */
  pending: number;
  /** The event's top programs of all time ({@link buildHsAllTimeSchools}), for the rankings page's All time Schools view. */
  allTime?: HsAllTimeSchool[];
  /**
   * The event's top programs over the school-page "last decade" window
   * ({@link buildHsDecadeSchools}), same span as each school page's decade tile.
   */
  decade?: HsAllTimeSchool[];
  /** First season year of {@link decade}; omitted when `decade` is absent. */
  decadeFrom?: number;
  /**
   * The event's top programs over the last three seasons
   * ({@link buildHsLast3Schools}), same span as each school page's last-3 tile.
   */
  last3?: HsAllTimeSchool[];
  /** First season year of {@link last3}; omitted when `last3` is absent. */
  last3From?: number;
}

/**
 * Soft default when a caller asks to limit a span list. Span builders return
 * every program that scored in the window unless `count` is passed — school
 * pages and the Greatest lists need the full field (Policy/LD/PF each have
 * hundreds of programs), not a top-100 cut that left LD/PF tiles saying
 * "no results" for schools past the cap.
 */
export const HS_ALL_TIME_SCHOOLS = Number.POSITIVE_INFINITY;

/** One program in an event's all-time Schools list. */
export interface HsAllTimeSchool {
  /** 1-based; equal scores share a rank. */
  rank: number;
  school: string;
  /** The school's `@handle`, absent for a TOC-only program. */
  handle?: string;
  /** All-time program points in the event (the same score as a school page's "All time" rank). */
  score: number;
  /** TOC titles in the event. */
  titles: number;
  /**
   * Program momentum (−9..+9) from the full yearly strength series
   * ({@link module:program-momentum}); omitted when history is too short.
   */
  momentum?: ProgramMomentum;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/** `"harker"` / `"toc:The Harker School (CA)"`: the name to show. */
function displayName(key: string, record: TocSchoolRecord | null): string {
  if (record) return record.school;
  if (key.startsWith("toc:")) return key.slice(4);
  return key
    .split("-")
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * The TOC record behind each table key, matched exactly as
 * {@link schoolStrengthTable} matches them.
 */
function recordsByKey(
  table: Map<string, Map<number, number>>,
  records: TocSchoolRecord[],
): Map<string, TocSchoolRecord> {
  const match = tocSchoolMatcher(records);
  const byKey = new Map<string, TocSchoolRecord>();
  const matched = new Set<TocSchoolRecord>();
  for (const key of table.keys()) {
    if (key.startsWith("toc:")) continue;
    const record = match(key.replace(/-/g, " "));
    if (!record || matched.has(record)) continue;
    matched.add(record);
    byKey.set(key, record);
  }
  for (const record of records) if (!matched.has(record)) byKey.set(`toc:${record.school}`, record);
  return byKey;
}

/**
 * The table's top programs by points over the ranking window ending `lastYear`, #1
 * first; equal points fall back to all-time points, then the key.
 */
function topByDecade(
  table: Map<string, Map<number, number>>,
  lastYear: number,
  count: number,
  rankSeasons: number,
): [string, SchoolStrengthRank][] {
  const allTime = rankAllSchoolStrengths(table, -Infinity, lastYear);
  return [...rankAllSchoolStrengths(table, lastYear - rankSeasons + 1, lastYear)]
    .sort(
      (a, b) =>
        a[1].rank - b[1].rank ||
        (allTime.get(a[0])?.rank ?? Infinity) - (allTime.get(b[0])?.rank ?? Infinity) ||
        a[0].localeCompare(b[0]),
    )
    .slice(0, count);
}

/**
 * The event's top programs by points over the ranking window up to `lastYear`:
 * the keys the server then loads ranked entries for.
 */
export function hsEliteKeys(
  rows: readonly SchoolSeasonPoints[],
  event: SchoolSeasonEvent,
  lastYear: number,
  count = HS_ELITE_COUNT,
  records: TocSchoolRecord[] = bundledHsProgramRecords(),
  rankSeasons = HS_ELITE_RANK_SEASONS,
): string[] {
  const table = schoolStrengthTable(rows, records, event);
  return topByDecade(table, lastYear, count, rankSeasons).map(([key]) => key);
}

/** What a high school did in one event and season, biggest first. */
export function hsEliteAccomplishments(
  event: SchoolSeasonEvent,
  year: number,
  record: TocSchoolRecord | null,
  seasons: readonly SchoolSeason[],
): EliteAccomplishment[] {
  const out: EliteAccomplishment[] = [];
  const toc = (record?.results ?? []).filter((r) => r.event === event && r.year === year);
  // Program-strength records tag NDCA, Cal, Harvard, Glenbrooks and NSDA rows with their tournament.
  const name = (r: (typeof toc)[number]) => (r as { tournament?: string }).tournament ?? "TOC";
  for (const r of toc.filter((r) => r.place === "Champion" || r.place === "Co-champion")) {
    out.push({ kind: "title", label: `${name(r)} ${r.place === "Co-champion" ? "co-champion" : "champion"}: ${r.competitors}` });
  }
  for (const r of toc.filter((r) => r.place === "Runner-up")) {
    out.push({ kind: "elim", label: `${name(r)} ${name(r) === "TOC" ? "runner-up" : "finalist"}: ${r.competitors}` });
  }
  for (const r of toc.filter((r) => r.place === "Top speaker")) out.push({ kind: "speaker", label: `${name(r)} top speaker: ${r.competitors}` });
  const teams = seasons.find((s) => s.year === year && s.event === event)?.teams ?? [];
  for (const team of [...teams].sort((a, b) => a.rank - b.rank)) {
    if (team.rank > 100) continue;
    const bids = team.bids ? ` · ${team.bids} TOC bid${team.bids === 1 ? "" : "s"}` : "";
    out.push({ kind: "entry", label: `#${team.rank} nationally: ${team.name}${bids}` });
  }
  return out;
}

/**
 * Builds one event's Top 20 chart.
 *
 * @param rows - Ranked-entry points per school, season and event (as the server sums them).
 * @param event - The event to chart.
 * @param lastYear - The last finished season.
 * @param teams - The top schools' best entries per season, by key, for the tooltips.
 * @param options.seasons - Seasons back from `lastYear` the chart draws ({@link HS_ELITE_SEASONS}).
 * @param options.rankSeasons - Seasons back from `lastYear` whose points pick and order the programs ({@link HS_ELITE_RANK_SEASONS}).
 * @param options.records - Program-strength records ({@link bundledHsProgramRecords}).
 */
export function buildHsEliteSchools(
  rows: readonly SchoolSeasonPoints[],
  event: SchoolSeasonEvent,
  lastYear: number,
  teams: ReadonlyMap<string, readonly SchoolSeason[]> = new Map(),
  {
    count = HS_ELITE_COUNT,
    seasons = HS_ELITE_SEASONS,
    rankSeasons = HS_ELITE_RANK_SEASONS,
    window = HS_ELITE_WINDOW,
    records = bundledHsProgramRecords(),
  }: { count?: number; seasons?: number; rankSeasons?: number; window?: number; records?: TocSchoolRecord[] } = {},
): EliteSchoolsChart {
  const table = schoolStrengthTable(rows, records, event);
  let earliest = Infinity;
  for (const points of table.values()) for (const year of points.keys()) if (year <= lastYear) earliest = Math.min(earliest, year);
  if (!Number.isFinite(earliest)) return { firstYear: 0, lastYear: 0, schools: [] };
  const firstYear = Math.max(earliest, lastYear - seasons + 1);
  const rankFromYear = lastYear - rankSeasons + 1;

  const windowPoints = (points: Map<number, number>, year: number) => {
    let sum = 0;
    for (let y = year - window + 1; y <= year; y++) sum += points.get(y) ?? 0;
    return round2(sum);
  };

  const ranksByYear = new Map<number, Map<string, number>>();
  for (let year = firstYear; year <= lastYear; year++) {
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

  const byKey = recordsByKey(table, records);
  const top = topByDecade(table, lastYear, count, rankSeasons);
  const schools = top.map(([key, total], index): EliteSchool => {
    const points = table.get(key)!;
    const record = byKey.get(key) ?? null;
    const own = teams.get(key) ?? [];
    const list: EliteSeason[] = [];
    for (let year = firstYear; year <= lastYear; year++) {
      const ranks = ranksByYear.get(year)!;
      list.push({
        year,
        rank: ranks.get(key) ?? ranks.size + 1,
        windowPoints: windowPoints(points, year),
        seasonPoints: round2(points.get(year) ?? 0),
        accomplishments: hsEliteAccomplishments(event, year, record, own),
      });
    }
    return {
      school: displayName(key, record),
      handle: key.startsWith("toc:") ? undefined : key,
      decadeRank: index + 1,
      total: total.score,
      seasons: list,
    };
  });
  return { firstYear, lastYear, rankFromYear, schools };
}

/** {@link hsProgramStrength}'s table and every program's ranks. */
export interface HsProgramStrength {
  /** Program points per school key and season ({@link schoolStrengthTable}). */
  table: Map<string, Map<number, number>>;
  /** Each program that scored by `lastYear`, by key; `toc:<name>` for a TOC-only program. */
  ranks: Map<string, SchoolStrengthEventRanks>;
}

/**
 * Every high school program's rank in one event by the greatest-of-all-time
 * program points: TOC finishes back to 1972 and NDCA, Cal, Harvard, Glenbrooks and NSDA
 * finishes ({@link bundledHsProgramRecords}), plus each season's best
 * top-100 entries and TOC qualifiers from 2015-16 on, with programs that
 * never had a ranked entry ranked too. All time runs through `lastYear`; the
 * decade is the same points from `decadeFrom` through `lastYear`; last-3 is
 * `last3From` through `lastYear`. The all-time Schools list and each school
 * page's "Program strength by season" ranks both come from here, so a
 * school's page shows its rank, points and field on the list.
 */
export function hsProgramStrength(
  rows: readonly SchoolSeasonPoints[],
  event: SchoolSeasonEvent,
  lastYear: number,
  {
    decadeFrom,
    last3From,
    records = bundledHsProgramRecords(),
  }: { decadeFrom?: number; last3From?: number; records?: TocSchoolRecord[] } = {},
): HsProgramStrength {
  const table = schoolStrengthTable(rows, records, event);
  const allTime = rankAllSchoolStrengths(table, -Infinity, lastYear);
  const decade = decadeFrom === undefined ? null : rankAllSchoolStrengths(table, decadeFrom, lastYear);
  const last3 = last3From === undefined ? null : rankAllSchoolStrengths(table, last3From, lastYear);
  const ranks = new Map<string, SchoolStrengthEventRanks>();
  for (const [key, rank] of allTime) {
    ranks.set(key, {
      allTime: rank,
      decade: decade?.get(key) ?? null,
      last3: last3?.get(key) ?? null,
    });
  }
  return { table, ranks };
}

type HsSchoolSpan = "allTime" | "decade" | "last3";

/**
 * Top programs in one event over a span, by {@link hsProgramStrength} (the
 * same rank and points as each school page's tiles), #1 first. Momentum uses
 * the full yearly series even when the list is a shorter span.
 */
function buildHsSpanSchools(
  rows: readonly SchoolSeasonPoints[],
  event: SchoolSeasonEvent,
  lastYear: number,
  span: HsSchoolSpan,
  {
    count,
    decadeFrom,
    last3From,
    records = bundledHsProgramRecords(),
  }: { count?: number; decadeFrom?: number; last3From?: number; records?: TocSchoolRecord[] } = {},
): HsAllTimeSchool[] {
  const { table, ranks } = hsProgramStrength(rows, event, lastYear, {
    decadeFrom: span === "decade" ? decadeFrom : undefined,
    last3From: span === "last3" ? last3From : undefined,
    records,
  });
  const momentumByKey = latestProgramMomentum(table);
  const byKey = recordsByKey(table, records);
  const titleFrom =
    span === "decade" && decadeFrom !== undefined
      ? decadeFrom
      : span === "last3" && last3From !== undefined
        ? last3From
        : -Infinity;
  const ranked = [...ranks]
    .flatMap(([key, own]) => {
      const rank = span === "decade" ? own.decade : span === "last3" ? own.last3 : own.allTime;
      return rank ? ([[key, rank]] as const) : [];
    })
    .sort((a, b) => a[1].rank - b[1].rank || a[0].localeCompare(b[0]));
  const limited = count === undefined ? ranked : ranked.slice(0, count);
  return limited.map(([key, rank]) => {
    const record = byKey.get(key) ?? null;
    const momentum = momentumByKey.get(key);
    return {
      rank: rank.rank,
      school: displayName(key, record),
      handle: key.startsWith("toc:") ? undefined : key,
      score: rank.score,
      titles: (record?.results ?? []).filter(
        (r) =>
          r.event === event &&
          r.year >= titleFrom &&
          r.year <= lastYear &&
          (r.place === "Champion" || r.place === "Co-champion"),
      ).length,
      ...(momentum ? { momentum } : {}),
    };
  });
}

/**
 * The event's top programs of all time up to `lastYear`, by
 * {@link hsProgramStrength} (the same rank and points as each school page),
 * #1 first.
 */
export function buildHsAllTimeSchools(
  rows: readonly SchoolSeasonPoints[],
  event: SchoolSeasonEvent,
  lastYear: number,
  { count, records = bundledHsProgramRecords() }: { count?: number; records?: TocSchoolRecord[] } = {},
): HsAllTimeSchool[] {
  return buildHsSpanSchools(rows, event, lastYear, "allTime", { count, records });
}

/**
 * The event's top programs over the school-page "last decade" window
 * (`decadeFrom` through `lastYear`), by {@link hsProgramStrength} — the same
 * rank and points as each school page's decade tile — #1 first.
 */
export function buildHsDecadeSchools(
  rows: readonly SchoolSeasonPoints[],
  event: SchoolSeasonEvent,
  lastYear: number,
  decadeFrom: number,
  { count, records = bundledHsProgramRecords() }: { count?: number; records?: TocSchoolRecord[] } = {},
): HsAllTimeSchool[] {
  return buildHsSpanSchools(rows, event, lastYear, "decade", { count, decadeFrom, records });
}

/**
 * The event's top programs over the last three seasons (`last3From` through
 * `lastYear`), by {@link hsProgramStrength} — the same rank and points as each
 * school page's last-3 tile — #1 first.
 */
export function buildHsLast3Schools(
  rows: readonly SchoolSeasonPoints[],
  event: SchoolSeasonEvent,
  lastYear: number,
  last3From: number,
  { count, records = bundledHsProgramRecords() }: { count?: number; records?: TocSchoolRecord[] } = {},
): HsAllTimeSchool[] {
  return buildHsSpanSchools(rows, event, lastYear, "last3", { count, last3From, records });
}

const loads = new Map<SchoolSeasonEvent, Promise<SchoolEliteResponse>>();

/**
 * The URL of one event's chart. The count and seasons ride along as query
 * parameters (the route ignores them) so browser and CDN copies cached from
 * when the chart followed fewer schools or seasons are never served again.
 */
export function schoolEliteUrl(event: SchoolSeasonEvent): string {
  // `list=all` busts CDN copies cached when allTime/decade/last3 were top-100 only.
  return `${SCHOOL_ELITE_PATH}?event=${encodeURIComponent(event)}&top=${HS_ELITE_COUNT}&years=${HS_ELITE_RANK_SEASONS}&list=all`;
}

/** One event's chart from {@link SCHOOL_ELITE_PATH}, loaded once per page. */
export function fetchSchoolElite(event: SchoolSeasonEvent): Promise<SchoolEliteResponse> {
  let pending = loads.get(event);
  if (!pending) {
    pending = fetch(schoolEliteUrl(event)).then(async (res) => {
      if (!res.ok) throw new Error(`School Top 20 failed: ${res.status}`);
      return (await res.json()) as SchoolEliteResponse;
    });
    loads.set(event, pending);
    pending.catch(() => loads.delete(event));
  }
  return pending;
}
