/**
 * @fileoverview Bun / plain Node filesystem loader for past-season side win
 * rates. CLI and non-Vite tooling only — never import this from
 * `debate-webview`, the Tauri offline bundle, or any other browser entry.
 * The UI uses `./season-side-win-rates-data.ts` (`import.meta.glob` only).
 * @module @debate-ai/rankings/season-side-win-rates-data.node
 */

import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import type { HeadToHeadFormat } from "./leaderboard/network/headToHeadSeasons"
import type { SeasonSideWinRatesFile } from "./sync/season-side-win-rates"

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "../data/season-side-win-rates")

/** Read `data/season-side-win-rates/<format>/<season>.json` from disk, or `null`. */
export function readSeasonSideWinRatesFile(
  format: HeadToHeadFormat,
  season: number,
): SeasonSideWinRatesFile | null {
  const path = join(DATA_DIR, format, `${season}.json`)
  if (!existsSync(path)) return null
  try {
    return JSON.parse(readFileSync(path, "utf8")) as SeasonSideWinRatesFile
  } catch {
    return null
  }
}
