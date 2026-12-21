/**
 * @fileoverview Season entry total for the Rankings sidebar badge.
 *
 * The Debates → Rankings row shows one abbreviated count (same `formatCount`
 * style as Lectures). That number is every ranked entry this season across
 * the leaderboard surfaces: College Policy, HS Policy, Forum,
 * Individual, HS Parli, and College Parli. The four Elo datasets are full-season only (LD's
 * Sep–Oct slice would double-count); HS Parli contributes its NPDL team-table
 * size and College Parli its counted-debate team table for the current season.
 *
 * @module leaderboard/seasonRankedEntryTotal
 */

import type { RankingDatasetId } from "../index";

/**
 * Full-season Elo dataset ids whose entry counts roll into the Rankings
 * sidebar badge, in leaderboard display order (College Policy → HS Policy →
 * Forum → Individual). HS Parli and College Parli are added separately.
 */
export const SIDEBAR_RANKING_DATASET_IDS: readonly RankingDatasetId[] = [
  "cpd",
  "hscx",
  "hspf",
  "hsld",
];

/**
 * Sum of this season's ranked entries across the five Rankings surfaces.
 *
 * @param eloEntryCounts - Entry totals for {@link SIDEBAR_RANKING_DATASET_IDS}
 *   (missing or negative values count as 0).
 * @param parliTeamCount - NPDL team rows for the current HS Parli season (schools are
 *   not counted; they are a rollup of the same teams).
 * @param collegeParliTeamCount - College Parli team rows for the current season.
 */
export function seasonRankedEntryTotal(
  eloEntryCounts: readonly number[],
  parliTeamCount: number,
  collegeParliTeamCount = 0,
): number {
  let sum = 0;
  for (const n of eloEntryCounts) {
    if (Number.isFinite(n) && n > 0) sum += n;
  }
  if (Number.isFinite(parliTeamCount) && parliTeamCount > 0) sum += parliTeamCount;
  if (Number.isFinite(collegeParliTeamCount) && collegeParliTeamCount > 0) sum += collegeParliTeamCount;
  return sum;
}
