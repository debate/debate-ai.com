/**
 * @fileoverview Lazily loads one past season of the "Who debated whom" graph
 * from D1 via `/api/rankings/head-to-head`. The season index is fetched once;
 * each season file is fetched only when that season is picked.
 * @module @debate-ai/rankings/leaderboard/network/loadHeadToHeadSeason
 */

import type { HeadToHeadFormat, HeadToHeadSeasonFile, HeadToHeadSeasonIndex } from "./headToHeadSeasons"

/** Same-origin route that serves head-to-head seasons from D1. */
export const HEAD_TO_HEAD_PATH = "/api/rankings/head-to-head"

let indexPromise: Promise<HeadToHeadSeasonIndex> | null = null
let keysPromise: Promise<Set<string>> | null = null

async function fetchIndex(): Promise<{ index: HeadToHeadSeasonIndex; keys: Set<string> }> {
  if (typeof fetch !== "function") {
    throw new Error("Head-to-head seasons require fetch to /api/rankings/head-to-head")
  }
  const response = await fetch(HEAD_TO_HEAD_PATH)
  if (!response.ok) {
    throw new Error(`Head-to-head index unavailable (${response.status})`)
  }
  const body = (await response.json()) as { index?: HeadToHeadSeasonIndex; keys?: string[] }
  return {
    index: body.index ?? {},
    keys: new Set(body.keys ?? []),
  }
}

function loadIndex(): Promise<HeadToHeadSeasonIndex> {
  indexPromise ??= fetchIndex()
    .then(({ index, keys }) => {
      keysPromise = Promise.resolve(keys)
      return index
    })
    .catch((error) => {
      indexPromise = null
      keysPromise = null
      throw error
    })
  return indexPromise
}

function loadKeys(): Promise<Set<string>> {
  keysPromise ??= loadIndex().then(() => keysPromise ?? Promise.resolve(new Set()))
  return keysPromise
}

/** Season years whose synced file has at least one pairing. */
export async function headToHeadSeasonsWithData(format: HeadToHeadFormat): Promise<Set<number>> {
  const [index, keys] = await Promise.all([loadIndex(), loadKeys()])
  const out = new Set<number>()
  for (const [year, summary] of Object.entries(index[format] ?? {})) {
    if (summary.pairings > 0 && keys.has(`${format}/${year}`)) out.add(Number(year))
  }
  return out
}

/**
 * Sync helper for callers that already have an index (tests). Prefer
 * {@link headToHeadSeasonsWithData} at runtime.
 */
export function headToHeadSeasonsWithDataFromIndex(
  format: HeadToHeadFormat,
  index: HeadToHeadSeasonIndex,
  keys?: ReadonlySet<string>,
): Set<number> {
  const out = new Set<number>()
  for (const [year, summary] of Object.entries(index[format] ?? {})) {
    if (summary.pairings > 0 && (!keys || keys.has(`${format}/${year}`))) out.add(Number(year))
  }
  return out
}

const cache = new Map<string, Promise<HeadToHeadSeasonFile | null>>()

/** A format's synced season, or `null` when none was synced for it. */
export function loadHeadToHeadSeason(format: HeadToHeadFormat, season: number): Promise<HeadToHeadSeasonFile | null> {
  const key = `${format}/${season}`
  let hit = cache.get(key)
  if (!hit) {
    hit = (async () => {
      if (typeof fetch !== "function") return null
      const response = await fetch(`${HEAD_TO_HEAD_PATH}?format=${encodeURIComponent(format)}&season=${season}`)
      if (!response.ok) return null
      const body = (await response.json()) as { file?: HeadToHeadSeasonFile | null }
      return body.file ?? null
    })()
    hit.catch(() => cache.delete(key))
    cache.set(key, hit)
  }
  return hit
}

/** Loads a season: the API by default, a stub in tests. */
export type LoadHeadToHeadSeason = typeof loadHeadToHeadSeason

/** Drops cached seasons / index (for tests). */
export function resetHeadToHeadSeasonCacheForTests(): void {
  cache.clear()
  indexPromise = null
  keysPromise = null
}
