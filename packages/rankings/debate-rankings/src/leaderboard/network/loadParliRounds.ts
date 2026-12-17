/**
 * @fileoverview Lazily loads a Parli Tabroom rounds season from D1 via
 * `/api/rankings/parli-rounds` so the Parli tab's "Who debated whom" card
 * fetches only when shown.
 * @module @debate-ai/rankings/leaderboard/network/loadParliRounds
 */

import type { ParliRoundsSeason } from "../../sync/parli-tabroom-rounds"

/** Same-origin route that serves Parli rounds from D1. */
export const PARLI_ROUNDS_PATH = "/api/rankings/parli-rounds"

const cache = new Map<string, Promise<ParliRoundsSeason | null>>()

/** A season's synced Tabroom rounds, or `null` when none were synced for it. */
export async function loadParliRounds(season: string): Promise<ParliRoundsSeason | null> {
  let hit = cache.get(season)
  if (!hit) {
    hit = (async () => {
      if (typeof fetch !== "function") return null
      const response = await fetch(`${PARLI_ROUNDS_PATH}?season=${encodeURIComponent(season)}`)
      if (!response.ok) return null
      const body = (await response.json()) as { season?: ParliRoundsSeason | null }
      return body.season ?? null
    })()
    hit.catch(() => cache.delete(season))
    cache.set(season, hit)
  }
  return hit
}

/** Drops cached seasons (for tests). */
export function resetParliRoundsCacheForTests(): void {
  cache.clear()
}
