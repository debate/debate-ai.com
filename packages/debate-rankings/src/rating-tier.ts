/**
 * @fileoverview Rating badge tiers: the badge a team's rating earns. React-free so
 * the Worker and the tests can share it with the badge component.
 *
 * The tier is read off the rating as it is *printed* ({@link formatSiteRating}:
 * one decimal, and only a team at the cap prints 10.0), never off the raw number,
 * so the tier and the digits on screen cannot disagree:
 *
 * - printed 10.0 (a team that reached the cap): **diamond**, "Perfect 10";
 * - printed 9.0 through 9.9: **gold**, "Legend";
 * - printed 7.5 through 8.9: **silver**, "Elite";
 * - printed 6.0 through 7.4: **bronze**, "Master" (plain small text, no fill);
 * - anything lower: no badge.
 *
 * Each lower bound is inclusive. A raw 59.96 prints 6.0 and is bronze; a raw
 * 74.96 prints 7.5 and is silver; a raw
 * 89.96 prints 9.0 and is gold; a raw 99.6 prints 9.9 (not 10.0) and is gold.
 * @module @debate-ai/rankings/rating-tier
 */

import { formatSiteRating } from "./rating-offset";

/** The badge tiers, lowest to highest. */
export type RatingBadgeTier = "bronze" | "silver" | "gold" | "diamond";

/** The word on each tier's badge. */
export const RATING_BADGE_LABEL: Record<RatingBadgeTier, string> = {
  bronze: "Master",
  silver: "Elite",
  gold: "Legend",
  diamond: "Perfect 10",
};

/** Lowest printed rating that earns the plain-text "Master" badge (inclusive). */
export const MASTER_BRONZE_MIN = 6;

/** Lowest printed rating that earns the silver "Elite" badge (inclusive). */
export const ELITE_SILVER_MIN = 7.5;

/** Lowest printed rating that earns the gold "Legend" badge (inclusive). */
export const LEGEND_GOLD_MIN = 9;

/** Printed rating that earns the diamond "Perfect 10" badge: the 10.0 cap. */
export const PERFECT_DIAMOND_MIN = 10;

/** The rating as printed, as a number (`99.6` → `9.9`, `74.96` → `7.5`). */
export function displayedRating(siteRating: number): number {
  return Number(formatSiteRating(siteRating));
}

/**
 * The badge tier of a site-scale (0–100) rating, or `null` for no badge
 * (below a printed 6.0, or not a number).
 */
export function ratingBadgeTier(siteRating: number | null | undefined): RatingBadgeTier | null {
  if (typeof siteRating !== "number" || Number.isNaN(siteRating)) return null;
  const shown = displayedRating(siteRating);
  if (shown >= PERFECT_DIAMOND_MIN) return "diamond";
  if (shown >= LEGEND_GOLD_MIN) return "gold";
  if (shown >= ELITE_SILVER_MIN) return "silver";
  if (shown >= MASTER_BRONZE_MIN) return "bronze";
  return null;
}
