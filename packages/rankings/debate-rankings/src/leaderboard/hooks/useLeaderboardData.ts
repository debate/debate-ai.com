/**
 * @fileoverview Hook that loads a rankings dataset (live Elo ratings, see `extinction.ts`) and historical
 * champion data for the rankings panel. Separates data loading from presentation.
 *
 * Paints from the browser's IndexedDB copy of the processed dataset when one
 * exists, then revalidates via {@link loadRankingDataset} (which itself shares
 * an in-memory promise per dataset/season for the rest of the visit).
 * @module leaderboard/hooks/useLeaderboardData
 */

"use client"

import { useState, useEffect } from "react"
import grab from "grab-url"
import {
  currentRankingSeasonYear,
  loadRankingDataset,
  type RankingDataset,
  type RankingDatasetId,
} from "../../index"
import type { DebateHistory } from "../leaderboardTypes"
import {
  isRankingDatasetStale,
  readStoredRankingDataset,
  writeStoredRankingDataset,
} from "../rankingDatasetCache"

/**
 * Return value from {@link useLeaderboardData}.
 */
export interface LeaderboardDataResult {
  /** The loaded dataset (rows + field statistics), or `null` while loading / on error. */
  dataset: RankingDataset | null
  /** `true` while the dataset's CSVs are being loaded. */
  loading: boolean
  /** Error message if the last load failed, or `null`. */
  error: string | null
  /** Merged history data (prop or fetched). */
  debateHistory: DebateHistory | null
  /** `true` while champion history is being fetched. */
  championsLoading: boolean
}

/** Datasets already shown this visit, so switching tabs never blanks the table. */
const memory = new Map<string, RankingDataset>()

/** Clears the in-memory copies (for tests). */
export function clearLeaderboardDatasetMemory(): void {
  memory.clear()
}

/**
 * Loads the `debate-rankings-sync-data` dataset `datasetId` and optionally fetches
 * historical champion data when the `history` prop is not provided.
 *
 * - Pass `null` for `datasetId` to skip loading rows (e.g. a season before
 *   2015-16, which the Elo source does not cover).
 * - A stale load is discarded when `datasetId` or `seasonYear` changes before it settles.
 * - A stored IndexedDB copy paints immediately; a fresh network/parse result
 *   replaces it and is written back for the next visit.
 *
 * @param datasetId - Dataset to load, or `null` for none.
 * @param history - Pre-loaded history data; skips the `/history` fetch when provided.
 * @param seasonYear - A past season to load (the year it ends in); omit for the current season.
 */
export function useLeaderboardData(
  datasetId: RankingDatasetId | null,
  history?: DebateHistory | null,
  seasonYear?: number,
): LeaderboardDataResult {
  const year = seasonYear ?? currentRankingSeasonYear()
  const cacheKey = datasetId ? `${datasetId}|${year}` : null
  const [dataset, setDataset] = useState<RankingDataset | null>(() =>
    cacheKey ? (memory.get(cacheKey) ?? null) : null,
  )
  const [loading, setLoading] = useState(datasetId !== null && !(cacheKey && memory.has(cacheKey)))
  const [error, setError] = useState<string | null>(null)

  const [internalDebateHistory, setInternalDebateHistory] =
    useState<DebateHistory | null>(null)
  const [championsLoading, setChampionsLoading] = useState(true)
  const debateHistory = history ?? internalDebateHistory

  /** Fetches champion/topic history when not provided via props. */
  useEffect(() => {
    if (history) {
      setChampionsLoading(false)
      return
    }
    const fetchHistory = async () => {
      const result = await grab<DebateHistory>("history", { cache: true, baseURL: "/api/" })
      if (result && !result.error && result.data) {
        setInternalDebateHistory(result.data as DebateHistory)
      }
      setChampionsLoading(false)
    }
    fetchHistory()
  }, [history])

  /** Loads the rankings for the selected dataset, preferring IndexedDB then the shared loader. */
  useEffect(() => {
    if (datasetId === null || !cacheKey) {
      setDataset(null)
      setError(null)
      setLoading(false)
      return
    }

    let cancelled = false
    const show = (loaded: RankingDataset) => {
      memory.set(cacheKey, loaded)
      if (!cancelled) {
        setDataset(loaded)
        setError(null)
        setLoading(false)
      }
    }

    const inMemory = memory.get(cacheKey)
    if (inMemory) {
      setDataset(inMemory)
      setError(null)
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)
    ;(async () => {
      const stored = await readStoredRankingDataset(datasetId, year)
      if (cancelled) return
      if (stored) {
        show(stored.dataset)
        if (!isRankingDatasetStale(year, stored.checkedAt)) return
      }
      try {
        const loaded =
          seasonYear === undefined ? await loadRankingDataset(datasetId) : await loadRankingDataset(datasetId, seasonYear)
        if (cancelled) return
        show(loaded)
        void writeStoredRankingDataset({ dataset: loaded, checkedAt: Date.now() })
      } catch (err: unknown) {
        if (cancelled || stored) return
        setDataset(null)
        setError(err instanceof Error ? err.message : "Failed to load rankings")
        setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [datasetId, seasonYear, year, cacheKey])

  return { dataset, loading, error, debateHistory, championsLoading }
}
