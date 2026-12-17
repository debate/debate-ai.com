/**
 * @fileoverview The published champions the "Will <team> win <major>?" markets
 * settle from: debate-champions rows (seeded into D1 from
 * `@debate-ai/rankings` JSON), which list each season's NDT champion and the
 * Tournament of Champions winner in Policy, Lincoln-Douglas and Public Forum,
 * keyed by the year the season ends in.
 *
 * Only those two championships have a champion feed. Every other major
 * (Glenbrooks, NDCA, NSDA, …) is settled by a moderator.
 *
 * @module lib/predictions/champions
 */

/** One published champion of one major in one division. */
export interface ChampionResult {
  /** The tournament's slug in `MAJOR_TOURNAMENTS`. */
  tournament: string;
  /** The `debate-rankings-sync-data` dataset id of the division. */
  dataset: string;
  /** The year the tournament is held in. */
  year: number;
  /** The champion as published: school and debaters. */
  champion: string;
}

type ChampionKey = "ndt_champion" | "policy_champion" | "ld_champion" | "pf_champion";

/** Which champion field settles which major in which division. */
const CHAMPIONSHIPS: readonly { tournament: string; dataset: string; key: ChampionKey }[] = [
  { tournament: "ndt", dataset: "cpd", key: "ndt_champion" },
  { tournament: "toc", dataset: "hscx", key: "policy_champion" },
  { tournament: "toc", dataset: "hsld", key: "ld_champion" },
  { tournament: "toc", dataset: "hspf", key: "pf_champion" },
];

type ChampionYearRow = { year: number } & Partial<Record<ChampionKey, string>>;

/** Every champion in `rows`, for all seasons they record. */
export function championsFromRows(rows: readonly ChampionYearRow[]): ChampionResult[] {
  const results: ChampionResult[] = [];
  for (const season of rows) {
    for (const { tournament, dataset, key } of CHAMPIONSHIPS) {
      const champion = season[key]?.trim();
      if (champion) results.push({ tournament, dataset, year: season.year, champion });
    }
  }
  return results;
}

/**
 * @deprecated Prefer {@link championsFromRows} with D1-loaded rows. Kept for
 * tests that still pass the seed JSON shape `{ data: [...] }`.
 */
export function loadChampionResults(data?: { data: readonly ChampionYearRow[] }): ChampionResult[] {
  if (!data) {
    throw new Error("loadChampionResults requires champion rows; load them from D1 via /api/rankings/topics");
  }
  return championsFromRows(data.data);
}

/** The published champion of `tournament` in `dataset` in `year`, if any. */
export function findChampion(
  results: readonly ChampionResult[],
  tournament: string,
  dataset: string,
  year: number,
): string | null {
  return results.find((r) => r.tournament === tournament && r.dataset === dataset && r.year === year)?.champion ?? null;
}
