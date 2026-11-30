/**
 * @fileoverview LEGEND STATUS: the badge tier a team's rating earns. React-free so
 * the Worker and the tests can share it with the badge component.
 *
 * The tier is read off the rating as it is *printed* ({@link formatSiteRating}:
 * one decimal, and only a team at the cap prints 10.0), never off the raw number,
 * so the tier and the digits on screen cannot disagree:
 *
 * - printed 10.0 (a team that reached the cap): **gold**;
 * - printed 8.0 through 9.9: **silver**;
 * - anything lower: no badge.
 *
 * "Above 8" is read as 8.0 and up, inclusive. A raw 79.96 prints 8.0 and is
 * silver; a raw 99.6 prints 9.9 (not 10.0) and is silver.
 * @module @debate-ai/rankings/rating-tier
 */

import { formatSiteRating } from "./rating-offset";

/** The two LEGEND STATUS tiers. */
export type LegendTier = "gold" | "silver";

/** Text on both badges; only the gold or silver styling tells them apart. */
export const LEGEND_STATUS_LABEL = "LEGEND STATUS";

/** Lowest printed rating that earns silver LEGEND STATUS (inclusive). */
export const LEGEND_SILVER_MIN = 8;

/** Printed rating that earns gold LEGEND STATUS: the 10.0 cap. */
export const LEGEND_GOLD_MIN = 10;

/** The rating as printed, as a number (`99.6` → `9.9`, `79.96` → `8`). */
export function displayedRating(siteRating: number): number {
  return Number(formatSiteRating(siteRating));
}

/**
 * The LEGEND STATUS tier of a site-scale (0–100) rating, or `null` for no badge
 * (below a printed 8.0, or not a number).
 */
export function legendTier(siteRating: number | null | undefined): LegendTier | null {
  if (typeof siteRating !== "number" || Number.isNaN(siteRating)) return null;
  const shown = displayedRating(siteRating);
  if (shown >= LEGEND_GOLD_MIN) return "gold";
  if (shown >= LEGEND_SILVER_MIN) return "silver";
  return null;
}
