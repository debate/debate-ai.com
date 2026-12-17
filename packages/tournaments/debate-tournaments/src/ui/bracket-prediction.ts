/**
 * Tournament-bracket win chances and finishing order from the live elim
 * bracket plus optional site-scale team ratings. Posted decisions stay locked;
 * undecided matchups are simulated with a logistic on the rating gap (equal
 * odds when neither side is rated). Pure — no I/O — so the UI and tests share
 * one path.
 *
 * Known gaps: see `dev-docs/packages/debate-tournaments.mdx` (Elo logistic
 * without Glicko deviations / side effects; place ties broken by rating).
 */

import type { BracketColumn, BracketEntry, BracketMatchup } from "./bracket";

/** Elo points per site-scale rating point below the knee (matches rankings). */
const SITE_TO_ELO = 8.2 / 1.2;

/** Classic Elo scale: 400 points → 10× odds. */
const ELO_SCALE = 400;

/** Default Monte Carlo runs for a stable percent. */
export const BRACKET_PREDICTION_SIMS = 2000;

/** How many teams the panel lists under "chance to win" and finishing order. */
export const BRACKET_PREDICTION_TOP = 8;

/** One team still in (or already through) the bracket, with an optional rating. */
export interface BracketPredictionTeam {
  id: number;
  code: string;
  name: string | null;
  school: string | null;
  /** Site-scale rating (0–100), or `null` when unmatched. */
  rating: number | null;
}

/** One row of the prediction: champion chance and expected place. */
export interface BracketPredictionRow {
  team: BracketPredictionTeam;
  /** Probability of winning the tournament, 0–1. */
  championChance: number;
  /** Mean finishing place across simulations (1 = champion). */
  expectedPlace: number;
}

export interface BracketPrediction {
  /** Teams sorted by champion chance (desc), then expected place. */
  championOdds: BracketPredictionRow[];
  /** Teams sorted by expected place (asc) — the predicted finishing order. */
  finishingOrder: BracketPredictionRow[];
  /** How many of the field matched a ranking. */
  ratedCount: number;
  fieldCount: number;
  simulations: number;
}

/**
 * Probability that `a` beats `b` from site-scale ratings. Missing ratings play
 * as equal (0.5). One rated side is a mild favorite (65%).
 */
export function ratingWinProbability(ratingA: number | null | undefined, ratingB: number | null | undefined): number {
  if (ratingA == null && ratingB == null) return 0.5;
  if (ratingA == null) return 0.35;
  if (ratingB == null) return 0.65;
  const gap = (ratingA - ratingB) * SITE_TO_ELO;
  return 1 / (1 + 10 ** (-gap / ELO_SCALE));
}

/** Every distinct entry still named on the bracket (earliest appearance wins). */
export function collectBracketTeams(
  columns: readonly BracketColumn[],
  ratings: ReadonlyMap<number, number> = new Map(),
): BracketPredictionTeam[] {
  const byId = new Map<number, BracketPredictionTeam>();
  for (const column of columns) {
    for (const slot of column.slots) {
      if (!slot) continue;
      for (const entry of slot.entries) {
        if (byId.has(entry.id)) continue;
        byId.set(entry.id, {
          id: entry.id,
          code: entry.code,
          name: entry.name,
          school: entry.school,
          rating: ratings.get(entry.id) ?? null,
        });
      }
    }
  }
  return [...byId.values()];
}

/** Flatten entries the UI needs to look up. */
export function bracketEntriesForLookup(columns: readonly BracketColumn[]): BracketEntry[] {
  const seen = new Set<number>();
  const out: BracketEntry[] = [];
  for (const column of columns) {
    for (const slot of column.slots) {
      if (!slot) continue;
      for (const entry of slot.entries) {
        if (seen.has(entry.id)) continue;
        seen.add(entry.id);
        out.push(entry);
      }
    }
  }
  return out;
}

/** Whole-percent display for a 0–1 chance (`0.284` → `28%`). */
export function formatChampionPercent(chance: number): string {
  return `${Math.round(chance * 100)}%`;
}

function sampleMatchup(a: number, b: number, ratings: ReadonlyMap<number, number>, random: () => number): number {
  const pA = ratingWinProbability(ratings.get(a) ?? null, ratings.get(b) ?? null);
  return random() < pA ? a : b;
}

/**
 * Winner of one posted matchup: locked decision, bye, single entry, or a draw
 * between the two sides.
 */
export function resolveMatchup(matchup: BracketMatchup, ratings: ReadonlyMap<number, number>, random: () => number): number | null {
  if (matchup.winnerId != null) return matchup.winnerId;
  const [a, b] = matchup.entries;
  if (!a) return null;
  if (!b || matchup.bye) return a.id;
  return sampleMatchup(a.id, b.id, ratings, random);
}

/**
 * One full tournament: for each round, fill every slot from its posted
 * matchup when possible, else from the two feeder winners. Returns finishing
 * place by entry id (1 = champion).
 */
export function simulateBracketPlaces(
  columns: readonly BracketColumn[],
  ratings: ReadonlyMap<number, number>,
  field: readonly BracketPredictionTeam[],
  random: () => number = Math.random,
): Map<number, number> {
  const places = new Map<number, number>();
  if (columns.length === 0 || field.length === 0) return places;

  const winners: Array<Array<number | null>> = columns.map((column) => column.slots.map(() => null));

  for (let round = 0; round < columns.length; round++) {
    const column = columns[round];
    for (let i = 0; i < column.slots.length; i++) {
      const slot = column.slots[i];
      if (slot) {
        const decided = resolveMatchup(slot, ratings, random);
        if (decided != null) {
          winners[round][i] = decided;
          continue;
        }
      }
      if (round === 0) continue;
      const a = winners[round - 1][i * 2] ?? null;
      const b = winners[round - 1][i * 2 + 1] ?? null;
      if (a != null && b != null) winners[round][i] = sampleMatchup(a, b, ratings, random);
      else winners[round][i] = a ?? b;
    }
  }

  // Furthest round each team reached as a slot winner (−1 = never advanced).
  const furthest = new Map<number, number>();
  for (const team of field) furthest.set(team.id, -1);
  for (let round = 0; round < winners.length; round++) {
    for (const id of winners[round]) {
      if (id != null) furthest.set(id, round);
    }
  }

  // Champion reached the last round as winner; bump them past it so they sort first.
  const lastWinners = winners[winners.length - 1] ?? [];
  const champion = lastWinners.find((id) => id != null) ?? null;
  if (champion != null) furthest.set(champion, columns.length);

  const byFurthest = new Map<number, BracketPredictionTeam[]>();
  for (const team of field) {
    const depth = furthest.get(team.id) ?? -1;
    const list = byFurthest.get(depth) ?? [];
    list.push(team);
    byFurthest.set(depth, list);
  }

  const depths = [...byFurthest.keys()].sort((a, b) => b - a);
  let nextPlace = 1;
  for (const depth of depths) {
    const band = byFurthest.get(depth)!;
    band.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || a.code.localeCompare(b.code));
    for (const team of band) places.set(team.id, nextPlace++);
  }
  return places;
}

/**
 * Monte Carlo prediction over `columns`. `ratings` maps entry id → site rating;
 * unmatched teams get equal-odds treatment via {@link ratingWinProbability}.
 */
export function predictBracket(
  columns: readonly BracketColumn[],
  ratings: ReadonlyMap<number, number> = new Map(),
  options: { simulations?: number; random?: () => number; topN?: number } = {},
): BracketPrediction {
  const simulations = Math.max(1, Math.floor(options.simulations ?? BRACKET_PREDICTION_SIMS));
  const random = options.random ?? Math.random;
  const topN = Math.max(1, Math.floor(options.topN ?? BRACKET_PREDICTION_TOP));
  const field = collectBracketTeams(columns, ratings);
  const champHits = new Map<number, number>();
  const placeSum = new Map<number, number>();
  for (const team of field) {
    champHits.set(team.id, 0);
    placeSum.set(team.id, 0);
  }

  for (let i = 0; i < simulations; i++) {
    const places = simulateBracketPlaces(columns, ratings, field, random);
    for (const team of field) {
      const place = places.get(team.id) ?? field.length;
      placeSum.set(team.id, (placeSum.get(team.id) ?? 0) + place);
      if (place === 1) champHits.set(team.id, (champHits.get(team.id) ?? 0) + 1);
    }
  }

  const rows: BracketPredictionRow[] = field.map((team) => ({
    team,
    championChance: (champHits.get(team.id) ?? 0) / simulations,
    expectedPlace: (placeSum.get(team.id) ?? 0) / simulations,
  }));

  const byChance = [...rows].sort(
    (a, b) => b.championChance - a.championChance || a.expectedPlace - b.expectedPlace || a.team.code.localeCompare(b.team.code),
  );
  const byPlace = [...rows].sort(
    (a, b) => a.expectedPlace - b.expectedPlace || b.championChance - a.championChance || a.team.code.localeCompare(b.team.code),
  );

  return {
    championOdds: byChance.slice(0, topN),
    finishingOrder: byPlace.slice(0, topN),
    ratedCount: field.filter((t) => t.rating != null).length,
    fieldCount: field.length,
    simulations,
  };
}
