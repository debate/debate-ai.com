/**
 * @fileoverview Shifts the Bradley-Terry ratings `debate-rankings-sync-data` computes onto
 * the scale this site shows. The upstream CSVs report ratings on the Elo scale
 * (1500 = field average). The site subtracts {@link RATING_OFFSET} and maps the
 * result through a two-piece line to [{@link RATING_MIN}, {@link RATING_MAX}]
 * (0–100, printed as 0.0–10.0):
 *
 * - up to {@link RATING_KNEE} (90, shown 9.0) every {@link RATING_DIVISOR} Elo
 *   points is one rating point, exactly as before;
 * - above the knee the climb is {@link RATING_TOP_DIVISOR} Elo points per rating
 *   point, so the 10 at the top takes twice the Elo above the knee that the old
 *   9.9 cap took (see {@link RATING_TOP_HARDNESS}).
 *
 * The shift and scale preserve order; the clamp only ties teams past either
 * end (and simulations treat a clamped team as sitting at the bound).
 *
 * 10.0 needs more than the Elo: only a *balanced* team ({@link isBalanced}) can
 * be rated above {@link UNBALANCED_RATING_MAX} (9.9), so a lopsided team that
 * is past the 10.0 Elo still prints 9.9.
 * @module @debate-ai/rankings/rating-offset
 */

import { loadRankingDataset as loadUpstreamDataset } from "./upstream";
import { isBalanced } from "./rating-balance";
import type { FieldStatistics, RankingDataset, RankingDatasetId, RankingEntry } from "./upstream";

/** Points subtracted from every rating before it reaches the UI. */
export const RATING_OFFSET = 1000;

/**
 * Elo points per rating point below {@link RATING_KNEE}: 8.2 shrunk so every
 * rating reads 20% higher (8.2 / 1.2 ≈ 6.83).
 */
export const RATING_DIVISOR = 8.2 / 1.2;

/** Lowest rating the UI shows; anything weaker is floored here. */
export const RATING_MIN = 0;

/** Highest rating the UI shows (printed `10.0`); anything stronger is capped here. */
export const RATING_MAX = 100;

/** The old cap: before the rescale the best teams were clamped to 99 (9.9). */
export const LEGACY_RATING_MAX = 99;

/**
 * Highest rating a team that is not balanced ({@link isBalanced}) can have: the
 * old 99 (9.9) cap. Only a balanced team past {@link RATING_MAX}'s Elo gets 10.0.
 */
export const UNBALANCED_RATING_MAX = LEGACY_RATING_MAX;

/** Where the scale bends: 90 (shown 9.0). Ratings below it are unchanged by the rescale. */
export const RATING_KNEE = 90;

/**
 * How much harder the top is than it was: reaching {@link RATING_MAX} takes this
 * many times the Elo above {@link RATING_KNEE} that reaching
 * {@link LEGACY_RATING_MAX} did.
 */
export const RATING_TOP_HARDNESS = 2;

/**
 * Elo points per rating point above {@link RATING_KNEE}: the old climb from the
 * knee to 99 took `9 × RATING_DIVISOR` Elo, the new climb to 100 takes
 * {@link RATING_TOP_HARDNESS} times that over 10 points, so 12.3.
 */
export const RATING_TOP_DIVISOR =
  (RATING_TOP_HARDNESS * (LEGACY_RATING_MAX - RATING_KNEE) * RATING_DIVISOR) / (RATING_MAX - RATING_KNEE);

/** Elo-scale rating (1500 = field average) at the knee: 1615. */
export const RATING_KNEE_ELO = RATING_OFFSET + RATING_KNEE * RATING_DIVISOR;

/**
 * What a site rating is divided by when it is printed, so the 0–{@link RATING_MAX}
 * scale reads 0–10 (a 96 shows as `10` after rounding, clamped to `9` unless
 * at the cap). Display only: stored ratings, sorting, tiers and simulations
 * all stay on the 0–{@link RATING_MAX} scale.
 */
export const RATING_DISPLAY_DIVISOR = 10;

/** The highest whole-number value a rating short of the cap can print: 9. */
export const RATING_DISPLAY_BELOW_MAX = (RATING_MAX - RATING_DISPLAY_DIVISOR) / RATING_DISPLAY_DIVISOR;

/**
 * A site rating as shown to users: divided by {@link RATING_DISPLAY_DIVISOR}
 * and rounded to a whole number (`92` → `"9"`), floored at 0. Only a rating at
 * the cap ({@link RATING_MAX}) prints `10`; anything under it that would round
 * up to 10 (`95` → 9.5) prints `9`, so 10 always means a team that really
 * reached the top.
 */
export function formatSiteRating(rating: number): string {
  if (rating >= RATING_MAX) return String(RATING_MAX / RATING_DISPLAY_DIVISOR);
  const shown = Math.min(
    RATING_DISPLAY_BELOW_MAX,
    Math.max(0, Math.round(rating / RATING_DISPLAY_DIVISOR)),
  );
  return String(shown);
}

/** The site-scale rating of an Elo-scale rating before the 0–100 clamp. */
export function siteRatingUnclamped(rating: number): number {
  if (rating <= RATING_KNEE_ELO) return (rating - RATING_OFFSET) / RATING_DIVISOR;
  return RATING_KNEE + (rating - RATING_KNEE_ELO) / RATING_TOP_DIVISOR;
}

/** An upstream rating on the site's scale: shifted, scaled, then clamped. */
export function toSiteRating(rating: number): number {
  return Math.min(RATING_MAX, Math.max(RATING_MIN, siteRatingUnclamped(rating)));
}

/** Inverse of {@link siteRatingUnclamped}: the Elo-scale rating behind a site rating. */
export function eloFromSiteRating(site: number): number {
  if (site <= RATING_KNEE) return site * RATING_DIVISOR + RATING_OFFSET;
  return RATING_KNEE_ELO + (site - RATING_KNEE) * RATING_TOP_DIVISOR;
}

/**
 * An upstream rating on the site's scale like {@link toSiteRating}, except that a
 * team that is not `balanced` stops at {@link UNBALANCED_RATING_MAX} (9.9).
 */
export function toBalancedSiteRating(rating: number, balanced: boolean): number {
  const site = toSiteRating(rating);
  return balanced ? site : Math.min(site, UNBALANCED_RATING_MAX);
}

/**
 * `entry` with its rating and adjusted rating moved onto the site's scale
 * ({@link toBalancedSiteRating}): 10.0 only if the entry is balanced
 * ({@link isBalanced}, from its aff/neg win rates and `partnerRatings`).
 */
export function offsetEntryRatings(entry: RankingEntry): RankingEntry {
  /** The pre-clamp site-scale rating, so teams clamped to the cap (10.0) still rank by their true Elo. */
  const originalRating = siteRatingUnclamped(entry.rating);
  const balanced = isBalanced({
    affWinRate: entry.affWinRate,
    negWinRate: entry.negWinRate,
    partnerRatings: entry.partnerRatings?.map(siteRatingUnclamped),
  });
  return {
    ...entry,
    originalRating,
    balanced,
    rating: toBalancedSiteRating(entry.rating, balanced),
    adjustedRating: toBalancedSiteRating(entry.adjustedRating, balanced),
  };
}

/**
 * Puts `entries` in descending order of their printed rating and numbers `rank`
 * 1..n to match. The upstream rank follows the raw Elo, but a team that is not
 * balanced is held at {@link UNBALANCED_RATING_MAX} (9.9) while a balanced team
 * below it can print 10.0; ranking on the shown rating keeps a 9.9 from sitting
 * above a 10. Rows with the same rating (teams held at a cap) keep their
 * upstream, Elo-based order.
 *
 * @param entries - Entries already moved onto the site scale ({@link offsetEntryRatings}).
 */
export function rankBySiteRating(entries: readonly RankingEntry[]): RankingEntry[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort(
      (a, b) =>
        b.entry.adjustedRating - a.entry.adjustedRating || a.entry.rank - b.entry.rank || a.index - b.index,
    )
    .map(({ entry }, i) => (entry.rank === i + 1 ? entry : { ...entry, rank: i + 1 }));
}

/**
 * `field` with its aff rating advantage scaled by {@link RATING_DIVISOR}. It is
 * a difference between two ratings, so the offset cancels out; it is expressed
 * in rating points below {@link RATING_KNEE}, where almost every match is played.
 */
export function offsetFieldStatistics(field: FieldStatistics): FieldStatistics {
  return {
    ...field,
    affRatingAdvantage:
      field.affRatingAdvantage === null ? null : field.affRatingAdvantage / RATING_DIVISOR,
  };
}

/**
 * Loads a bundled CSV dataset like the upstream loader, with every entry's
 * ratings moved onto the site's scale ({@link toSiteRating}). The official
 * loader is `loadRankingDataset` in `extinction.ts`, which uses this for the
 * current season's aff/neg win rates.
 */
export async function loadCsvRankingDataset(id: RankingDatasetId): Promise<RankingDataset> {
  const dataset = await loadUpstreamDataset(id);
  return {
    ...dataset,
    source: "csv",
    entries: rankBySiteRating(dataset.entries.map(offsetEntryRatings)),
    field: dataset.field && offsetFieldStatistics(dataset.field),
  };
}
