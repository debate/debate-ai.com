/// <reference path="./raw.d.ts" />
/**
 * @fileoverview Lazily loads past-season Aff/Neg/Elim win rates from
 * `data/season-side-win-rates/<format>/<season>.json` (written by
 * `bun run sync-side-win-rates`). Each season is its own chunk under Vite.
 *
 * Browser / desktop webview only: same pattern as `loadHeadToHeadSeason` —
 * `import.meta.glob` and nothing else. Do not import Node builtins here
 * (static or dynamic); Vite still pulls them into the client graph and the
 * empty stubs crash at init. Bun/CLI filesystem reads live in
 * `./season-side-win-rates-data.node.ts` and must never be imported from UI.
 * @module @debate-ai/rankings/season-side-win-rates-data
 */

import type { HeadToHeadFormat } from "./leaderboard/network/headToHeadSeasons"
import type { RankingDatasetId } from "./types"
import {
  sideWinRateFormatForDataset,
  type SeasonSideWinRatesFile,
} from "./sync/season-side-win-rates"

type Loaders = Record<string, () => Promise<unknown>>

/**
 * Vite rewrites a literal `import.meta.glob(...)` at transform time. Bun has
 * no `glob`, so the call throws and we treat that as "no bundled seasons"
 * (same as a missing file) — never fall back to Node from this module.
 */
function viteLoaders(): Loaders {
  try {
    return import.meta.glob("../data/season-side-win-rates/*/*.json", { import: "default" }) as Loaders
  } catch {
    return {}
  }
}

const FILES = viteLoaders()

/** `../data/season-side-win-rates/college/2026.json` → `["college", 2026]`. */
function fileKey(path: string): [string, number] | null {
  const m = path.match(/season-side-win-rates\/([a-z]+)\/(\d{4})\.json$/)
  return m ? [m[1], Number(m[2])] : null
}

const BY_KEY = new Map<string, () => Promise<unknown>>()
for (const [path, load] of Object.entries(FILES)) {
  const key = fileKey(path)
  if (key) BY_KEY.set(`${key[0]}/${key[1]}`, load)
}

const cache = new Map<string, Promise<SeasonSideWinRatesFile | null>>()

/** A format's synced season side-win-rates file, or `null` when none was synced. */
export function loadSeasonSideWinRatesFile(
  format: HeadToHeadFormat,
  season: number,
): Promise<SeasonSideWinRatesFile | null> {
  const key = `${format}/${season}`
  let hit = cache.get(key)
  if (!hit) {
    const load = BY_KEY.get(key)
    hit = load
      ? load().then((mod) => ((mod as { default?: SeasonSideWinRatesFile }).default ?? mod) as SeasonSideWinRatesFile)
      : Promise.resolve(null)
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
