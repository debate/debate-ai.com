/**
 * @fileoverview Browser copy of each processed {@link RankingDataset} in
 * IndexedDB, so `/rank` can paint team rows without re-fetching Extinction.GG
 * JSON or re-running partner / side-rate merges. Complements the in-memory
 * cache inside `loadRankingDataset` (same visit) and the Schools snapshot
 * cache (`schoolRankingsCache.ts`).
 *
 * Current-season copies are treated as fresh for a day; finished seasons for
 * a week. Stale copies still paint immediately; the hook revalidates behind them.
 * @module leaderboard/rankingDatasetCache
 */

import { currentRankingSeasonYear, type RankingDataset, type RankingDatasetId } from "../index"

const DB_NAME = "debate-ai-ranking-datasets"
const STORE = "datasets"

/** How long a current-season copy is used without reloading. */
export const CURRENT_SEASON_MAX_AGE_MS = 24 * 60 * 60 * 1000
/** Finished seasons only change when the formula or side-rate files do. */
export const PAST_SEASON_MAX_AGE_MS = 7 * CURRENT_SEASON_MAX_AGE_MS

/** One stored dataset. */
export interface StoredRankingDataset {
  dataset: RankingDataset
  /** When the copy was last written, epoch ms. */
  checkedAt: number
}

/** `hspf|2027` — dataset id plus the season year it covers. */
export function rankingDatasetCacheKey(id: RankingDatasetId, seasonYear: number): string {
  return `${id}|${seasonYear}`
}

/** Whether a stored body looks like a {@link RankingDataset}. */
export function isRankingDataset(value: unknown): value is RankingDataset {
  if (!value || typeof value !== "object") return false
  const d = value as RankingDataset
  return typeof d.id === "string" && Array.isArray(d.entries)
}

// ---------------------------------------------------------------------------
// IndexedDB (every call tolerates a missing or broken store)
// ---------------------------------------------------------------------------

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null)
      const request = indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

/** The stored copy of `id` for `seasonYear`, or `null`. */
export async function readStoredRankingDataset(
  id: RankingDatasetId,
  seasonYear: number,
): Promise<StoredRankingDataset | null> {
  const db = await openDb()
  if (!db) return null
  const key = rankingDatasetCacheKey(id, seasonYear)
  return new Promise((resolve) => {
    try {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).get(key)
      request.onsuccess = () => {
        const value = request.result as StoredRankingDataset | undefined
        resolve(value && isRankingDataset(value.dataset) && typeof value.checkedAt === "number" ? value : null)
      }
      request.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

/** Saves `stored` under its dataset id and season; failures are ignored. */
export async function writeStoredRankingDataset(stored: StoredRankingDataset): Promise<void> {
  const db = await openDb()
  if (!db) return
  const year = stored.dataset.seasonYear ?? currentRankingSeasonYear()
  const key = rankingDatasetCacheKey(stored.dataset.id, year)
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite")
      tx.objectStore(STORE).put(stored, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
}

/** Forgets the open connection (for tests). */
export function resetRankingDatasetCacheForTests(): void {
  dbPromise = null
}

/** Whether a copy checked at `checkedAt` should be revalidated now. */
export function isRankingDatasetStale(seasonYear: number, checkedAt: number, now = Date.now()): boolean {
  const maxAge = seasonYear === currentRankingSeasonYear() ? CURRENT_SEASON_MAX_AGE_MS : PAST_SEASON_MAX_AGE_MS
  return now - checkedAt >= maxAge
}
