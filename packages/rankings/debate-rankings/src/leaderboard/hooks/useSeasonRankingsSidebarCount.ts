/**
 * @fileoverview Current-season ranked-entry total for the Rankings sidebar
 * badge. Loads the four full-season Elo datasets plus the newest HS Parli
 * and College Parli team tables, then sums with {@link seasonRankedEntryTotal}.
 * Shared with profile dataset loads so a second mount does not re-fetch the CSVs.
 *
 * @module leaderboard/hooks/useSeasonRankingsSidebarCount
 */

"use client";

import { useEffect, useState } from "react";
import type { RankingDataset } from "../../index";
import type { NpdlSeasonRankings } from "../../sync/sync-npdl-rankings";
import type { CollegeParliRankingsResponse } from "../../sync/college-parli-rankings";
import {
  SIDEBAR_RANKING_DATASET_IDS,
  seasonRankedEntryTotal,
} from "../seasonRankedEntryTotal";
import { loadFullSeasonRankingDatasets } from "./fullSeasonRankingDatasets";

/** Body of `GET /api/rankings/npdl` (only the fields this hook reads). */
interface NpdlRankingsResponse {
  rankings: NpdlSeasonRankings | null;
}

/** Shared across mounts so every sidebar copy pays for one NPDL request. */
let npdlTeamsPromise: Promise<number> | null = null;
/** Shared across mounts so every sidebar copy pays for one College Parli request. */
let collegeParliTeamsPromise: Promise<number> | null = null;

function loadNpdlTeamCount(): Promise<number> {
  npdlTeamsPromise ??= fetch("/api/rankings/npdl")
    .then((res) => (res.ok ? (res.json() as Promise<NpdlRankingsResponse>) : null))
    .then((body) => body?.rankings?.teams?.length ?? 0)
    .catch(() => {
      npdlTeamsPromise = null;
      return 0;
    });
  return npdlTeamsPromise;
}

function loadCollegeParliTeamCount(): Promise<number> {
  collegeParliTeamsPromise ??= fetch("/api/rankings/college-parli")
    .then((res) => (res.ok ? (res.json() as Promise<CollegeParliRankingsResponse>) : null))
    .then((body) => body?.rankings?.teams?.length ?? 0)
    .catch(() => {
      collegeParliTeamsPromise = null;
      return 0;
    });
  return collegeParliTeamsPromise;
}

function totalFrom(datasets: RankingDataset[], parliTeams: number, collegeParliTeams: number): number {
  return seasonRankedEntryTotal(
    SIDEBAR_RANKING_DATASET_IDS.map((id) => datasets.find((d) => d.id === id)?.entries.length ?? 0),
    parliTeams,
    collegeParliTeams,
  );
}

/** Drops the NPDL cache (for tests). */
export function resetSeasonRankingsSidebarCountCacheForTests(): void {
  npdlTeamsPromise = null;
  collegeParliTeamsPromise = null;
}

/**
 * Current-season ranked-entry total for the Rankings sidebar row, or
 * `undefined` while loading / when every source failed empty.
 *
 * Prefers {@link loadFullSeasonRankingDatasets} so profile pages that already
 * pulled the CSVs do not pay again; HS Parli is `/api/rankings/npdl` and
 * College Parli is `/api/rankings/college-parli` (newest season with rows).
 */
export function useSeasonRankingsSidebarCount(): number | undefined {
  const [count, setCount] = useState<number | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadFullSeasonRankingDatasets(), loadNpdlTeamCount(), loadCollegeParliTeamCount()])
      .then(([datasets, parliTeams, collegeParliTeams]) => {
        if (cancelled) return;
        const total = totalFrom(datasets, parliTeams, collegeParliTeams);
        setCount(total > 0 ? total : undefined);
      })
      .catch(() => {
        // Leave the badge off rather than show a stale or zero count.
        if (!cancelled) setCount(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return count;
}
