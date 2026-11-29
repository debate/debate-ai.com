/// <reference path="../../raw.d.ts" />
/**
 * @fileoverview Lazily loads one past season of the "Who debated whom" graph
 * from `data/head-to-head/<format>/<season>.json` (written by
 * `bun run sync-h2h-history`). Every file is its own chunk, fetched only when
 * that season is picked.
 * @module @debate-ai/rankings/leaderboard/network/loadHeadToHeadSeason
 */

import seasonIndex from "../../../data/head-to-head/index.json"
import type { HeadToHeadFormat, HeadToHeadSeasonFile, HeadToHeadSeasonIndex } from "./headToHeadSeasons"

type Loaders = Record<string, () => Promise<unknown>>

const FILES = import.meta.glob("../../../data/head-to-head/*/*.json", { import: "default" }) as Loaders

/** `../../../data/head-to-head/pf/2026.json` → `["pf", 2026]`. */
function fileKey(path: string): [string, number] | null {
  const m = path.match(/head-to-head\/([a-z]+)\/(\d{4})\.json$/)
  return m ? [m[1], Number(m[2])] : null
}

const BY_KEY = new Map<string, () => Promise<unknown>>()
for (const [path, load] of Object.entries(FILES)) {
  const key = fileKey(path)
  if (key) BY_KEY.set(`${key[0]}/${key[1]}`, load)
}

/** Season years whose synced file has at least one pairing, from the small eager `index.json`. */
export function headToHeadSeasonsWithData(format: HeadToHeadFormat, index: HeadToHeadSeasonIndex = seasonIndex as HeadToHeadSeasonIndex): Set<number> {
  const out = new Set<number>()
  for (const [year, summary] of Object.entries(index[format] ?? {})) {
    if (summary.pairings > 0 && BY_KEY.has(`${format}/${year}`)) out.add(Number(year))
  }
  return out
}

const cache = new Map<string, Promise<HeadToHeadSeasonFile | null>>()

/** A format's synced season, or `null` when none was synced for it. */
export function loadHeadToHeadSeason(format: HeadToHeadFormat, season: number): Promise<HeadToHeadSeasonFile | null> {
  const key = `${format}/${season}`
  let hit = cache.get(key)
  if (!hit) {
    const load = BY_KEY.get(key)
    hit = load ? load().then((mod) => ((mod as { default?: HeadToHeadSeasonFile }).default ?? mod) as HeadToHeadSeasonFile) : Promise.resolve(null)
    hit.catch(() => cache.delete(key))
    cache.set(key, hit)
  }
  return hit
}

/** Loads a season: the bundled files by default, a stub in tests. */
export type LoadHeadToHeadSeason = typeof loadHeadToHeadSeason
