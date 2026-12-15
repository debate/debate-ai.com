/**
 * @fileoverview Loads every full-season `debate-rankings-sync-data` dataset, for the team
 * and school profile pages that search across all divisions at once.
 * @module leaderboard/hooks/useAllRankingDatasets
 */

"use client"

import { useEffect, useState } from "react"
import type { RankingDataset } from "../../index"
import { loadFullSeasonRankingDatasets } from "./fullSeasonRankingDatasets"

/** Return value of {@link useAllRankingDatasets}. */
export interface AllRankingDatasets {
  datasets: RankingDataset[]
  loading: boolean
  error: string | null
}

/**
 * Loads (once per page) every full-season rankings dataset.
 *
 * @param enabled - `false` skips the load until it turns `true`, for a caller
 *   that only sometimes needs the rankings (a video listing with no
 *   current-season rounds in it has nothing to look up).
 */
export function useAllRankingDatasets(enabled = true): AllRankingDatasets {
  const [datasets, setDatasets] = useState<RankingDataset[]>([])
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    setLoading(true)
    loadFullSeasonRankingDatasets()
      .then((loaded) => {
        if (!cancelled) setDatasets(loaded)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load rankings")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [enabled])

  return { datasets, loading, error }
}
