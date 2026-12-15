/**
 * @fileoverview Shared loader for every full-season Elo rankings dataset.
 * Profile pages and the Rankings sidebar badge both need the same four
 * datasets (College Policy, HS Policy, Forum, Individual); one in-flight
 * promise means a second mount never re-parses the CSVs.
 *
 * @module leaderboard/hooks/fullSeasonRankingDatasets
 */

import { RANKING_DATASETS, loadRankingDataset, type RankingDataset } from "../../index";

/**
 * Full-season datasets only: a scoped slice (LD's Sep–Oct topic) re-ranks the
 * same entries and would list every one of them twice on a profile or in the
 * sidebar total.
 */
const FULL_SEASON_DATASET_IDS = RANKING_DATASETS.filter((d) => !d.scope).map((d) => d.id);

/** Shared across mounts so moving between profiles / sidebars never reloads. */
let cached: Promise<RankingDataset[]> | null = null;

/** Loads (once) every full-season rankings dataset for the current season. */
export function loadFullSeasonRankingDatasets(): Promise<RankingDataset[]> {
  cached ??= Promise.all(FULL_SEASON_DATASET_IDS.map((id) => loadRankingDataset(id))).catch(
    (err) => {
      cached = null;
      throw err;
    },
  );
  return cached;
}

/** Drops the shared cache (for tests). */
export function resetFullSeasonRankingDatasetsCacheForTests(): void {
  cached = null;
}
