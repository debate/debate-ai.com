/**
 * @fileoverview Whether a team's strength is *balanced*, which a rating needs to
 * print 10.0. A team that is strong overall but lopsided (one partner carrying
 * the other, or a record that is all aff or all neg) tops out at 9.9.
 *
 * Balance is judged on the rating score itself and on the two things the site
 * can see alongside it:
 *
 * - **Sides**: both the aff and the neg win rates are at least
 *   {@link BALANCE_MIN_SIDE_WIN_RATE} percent and within {@link BALANCE_MAX_SIDE_GAP}
 *   points of each other.
 * - **Partners**: each partner's individual rating (their rating in their other
 *   entries, 0-100 site scale) is at least {@link BALANCE_MIN_PARTNER_RATING}, and
 *   when both are known they are within {@link BALANCE_MAX_PARTNER_GAP} points.
 *
 * A signal the data does not have (win rates exist only for the current season;
 * most partners have no other entry) is not held against a team, but one that is
 * present and lopsided is. Pure and React-free, so the Worker and tests share it.
 * @module @debate-ai/rankings/rating-balance
 */

/** An aff and neg win rate (percent) further apart than this is lopsided. */
export const BALANCE_MAX_SIDE_GAP = 15;

/** Each side's win rate (percent) must be at least this for the sides to count as balanced. */
export const BALANCE_MIN_SIDE_WIN_RATE = 60;

/** A partner's individual rating (site scale, 0-100) must be at least this: a 9.0 on their own. */
export const BALANCE_MIN_PARTNER_RATING = 90;

/** Two partners' individual ratings (site scale points) further apart than this are lopsided. */
export const BALANCE_MAX_PARTNER_GAP = 10;

/** What {@link isBalanced} reads. Every field is optional: missing data is not held against a team. */
export interface BalanceInput {
  /** Aff win rate, percent (0-100); `null` or absent when unknown. */
  affWinRate?: number | null;
  /** Neg win rate, percent (0-100); `null` or absent when unknown. */
  negWinRate?: number | null;
  /** Each known partner's individual rating on the site scale, unclamped. */
  partnerRatings?: readonly number[];
}

/** Whether the aff and neg records are both strong and close. `true` when either side's rate is unknown. */
export function sidesBalanced(affWinRate: number | null | undefined, negWinRate: number | null | undefined): boolean {
  if (typeof affWinRate !== "number" || typeof negWinRate !== "number") return true;
  if (Number.isNaN(affWinRate) || Number.isNaN(negWinRate)) return true;
  return (
    Math.min(affWinRate, negWinRate) >= BALANCE_MIN_SIDE_WIN_RATE &&
    Math.abs(affWinRate - negWinRate) <= BALANCE_MAX_SIDE_GAP
  );
}

/** Whether the partners' individual ratings are both strong and close. `true` when none is known. */
export function partnersBalanced(partnerRatings: readonly number[] | undefined): boolean {
  const known = (partnerRatings ?? []).filter((r) => Number.isFinite(r));
  if (known.length === 0) return true;
  if (Math.min(...known) < BALANCE_MIN_PARTNER_RATING) return false;
  return Math.max(...known) - Math.min(...known) <= BALANCE_MAX_PARTNER_GAP;
}

/** Whether a team is balanced enough to be rated 10.0: its sides and its partners both pass. */
export function isBalanced(input: BalanceInput): boolean {
  return sidesBalanced(input.affWinRate, input.negWinRate) && partnersBalanced(input.partnerRatings);
}
