/**
 * @fileoverview Lazily loads past-season Aff/Neg/Elim win rates from D1 via
 * `/api/rankings/season-side-win-rates`. Browser / desktop webview only —
 * nothing Node-specific here. Bun/CLI filesystem reads live in
 * `./season-side-win-rates-data.node.ts` (seed/sync tooling only).
 * @module @debate-ai/rankings/season-side-win-rates-data
 */

import type { HeadToHeadFormat } from "./leaderboard/network/headToHeadSeasons"
import type { RankingDatasetId } from "./types"
import {
  sideWinRateFormatForDataset,
  type SeasonSideWinRatesFile,
} from "./sync/season-side-win-rates"

/** Same-origin route that serves season side-win-rates from D1. */
export const SEASON_SIDE_WIN_RATES_PATH = "/api/rankings/season-side-win-rates"

const cache = new Map<string, Promise<SeasonSideWinRatesFile | null>>()

/** A format's synced season side-win-rates file, or `null` when none was synced. */
export function loadSeasonSideWinRatesFile(
  format: HeadToHeadFormat,
  season: number,
): Promise<SeasonSideWinRatesFile | null> {
  const key = `${format}/${season}`
  let hit = cache.get(key)
  if (!hit) {
    hit = (async () => {
      if (typeof fetch !== "function") return null
      const response = await fetch(
        `${SEASON_SIDE_WIN_RATES_PATH}?format=${encodeURIComponent(format)}&season=${season}`,
      )
      if (!response.ok) return null
      const body = (await response.json()) as { file?: SeasonSideWinRatesFile | null }
      return body.file ?? null
    })()
    hit.catch(() => cache.delete(key))
    cache.set(key, hit)
  }
  return hit
}

/** Past-season side win rates for a rankings dataset, when a sync file exists. */
export async function loadSeasonSideWinRatesForDataset(
  id: RankingDatasetId,
  seasonYear: number,
): Promise<SeasonSideWinRatesFile | null> {
  const format = sideWinRateFormatForDataset(id)
  if (!format) return null
  return loadSeasonSideWinRatesFile(format, seasonYear)
}

/** Drops cached season files (for tests). */
export function clearSeasonSideWinRatesCache(): void {
  cache.clear()
}
