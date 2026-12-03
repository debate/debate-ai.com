/// <reference path="./raw.d.ts" />
/**
 * @fileoverview Lazily loads past-season Aff/Neg/Elim win rates from
 * `data/season-side-win-rates/<format>/<season>.json` (written by
 * `bun run sync-side-win-rates`). Each season is its own chunk under Vite;
 * Bun / plain Node fall back to a filesystem read (dynamic `node:*` imports
 * only — never at module top level, or the desktop/webview client crashes
 * with `fileURLToPath is not a function` when Vite stubs `node:url`).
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
 * Vite rewrites a literal `import.meta.glob(...)` at transform time (aliasing
 * `import.meta.glob` breaks Vitest). Bun has no `glob`, so the call throws and
 * we fall back to a filesystem read below.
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

/**
 * Filesystem read used when Vite did not register the season (Bun CLI / tests).
 * Dynamic imports keep `node:fs` / `node:url` out of the browser module graph's
 * eager init — static `fileURLToPath(import.meta.url)` at top level is what
 * broke Debate AI desktop after this loader shipped.
 */
async function readSeasonFile(
  format: HeadToHeadFormat,
  season: number,
): Promise<SeasonSideWinRatesFile | null> {
  try {
    const [{ existsSync, readFileSync }, { dirname, join }, { fileURLToPath }] = await Promise.all([
      import("node:fs"),
      import("node:path"),
      import("node:url"),
    ])
    const dataDir = join(dirname(fileURLToPath(import.meta.url)), "../data/season-side-win-rates")
    const path = join(dataDir, format, `${season}.json`)
    if (!existsSync(path)) return null
    return JSON.parse(readFileSync(path, "utf8")) as SeasonSideWinRatesFile
  } catch {
    return null
  }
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
      : readSeasonFile(format, season)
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
