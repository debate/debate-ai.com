/**
 * @fileoverview The saved ranking positions the +/− (places moved) column
 * compares against. Once a month the server saves each rankings list's
 * positions (`rank_baselines` in D1, see the app's
 * `lib/rankings/rank-baseline-store.ts`); the column shows how far a team or
 * school moved since the previous month's save, or since the most recent
 * earlier save when that month has none. With no earlier save the column is
 * not shown, and a team or school missing from the save has a blank cell.
 * @module leaderboard/rankBaseline
 */

import type { RankingDatasetId } from "../types"
import { eloSnapshotMonth } from "./eloHistory"
import type { Division } from "./leaderboardTypes"

/** Where the browser reads a baseline. */
export const RANK_BASELINE_PATH = "/api/rankings/rank-baseline"

/** One saved list: a team dataset (`team:hspf`) or a Schools-tab division (`school:VCX`). */
export type RankBaselineScope = `team:${RankingDatasetId}` | `school:${Division}`

/** One row of a saved list. Teams carry their names, so re-paired debaters still match. */
export interface RankBaselineRow {
  rank: number
  school: string
  name?: string
}

/** A saved list, as the route serves it. */
export interface RankBaseline {
  scope: RankBaselineScope
  /** Unix seconds of the save. */
  capturedAt: number
  rows: RankBaselineRow[]
}

/** Whether a string names a baseline scope. */
export function isRankBaselineScope(value: string): value is RankBaselineScope {
  return /^(team:(hspf|hsld|hsld_sepoct|hscx|cpd)|school:[A-Za-z]+)$/.test(value)
}

/** Whether the list still needs its save for the current (UTC) month: none yet, or the newest is from an earlier month. */
export function rankBaselineDue(capturedAt: number | null, nowSeconds: number): boolean {
  return capturedAt === null || eloSnapshotMonth(capturedAt) < eloSnapshotMonth(nowSeconds)
}

/**
 * Unix seconds of the start of the current (UTC) month. Only a save before
 * this is a baseline: this month's own save would show every team at "0".
 */
export function rankBaselineCutoff(nowSeconds: number): number {
  const now = new Date(nowSeconds * 1000)
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1000
}

/** Whether a save is from the calendar month before `nowSeconds`' month. */
export function isLastMonthBaseline(capturedAt: number, nowSeconds: number): boolean {
  const cutoff = new Date(rankBaselineCutoff(nowSeconds) * 1000)
  const previous = new Date(Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() - 1, 1))
  return eloSnapshotMonth(capturedAt) === previous.toISOString().slice(0, 7)
}

/** Text for the column header's tooltip, naming the save in use. */
export function rankBaselineTooltip(capturedAt: number, team: boolean, nowSeconds: number = Date.now() / 1000): string {
  const date = new Date(capturedAt * 1000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  })
  const since = isLastMonthBaseline(capturedAt, nowSeconds)
    ? `last month's rankings (saved ${date})`
    : `the last available rankings (saved ${date}; last month's were not available)`
  return (
    `Places moved since ${since}: +8 moved up eight places, -4 dropped four.` +
    (team
      ? " A team with a new partner is compared with the average of its debaters' best ranks then (matched by last name and school)."
      : "") +
    " Blank means not ranked then."
  )
}

const cache = new Map<RankBaselineScope, Promise<RankBaseline | null>>()

/**
 * The saved baseline for `scope`, or `null` when there is no earlier save
 * (or the request fails: the column is extra and stays hidden).
 * One request per scope per page load.
 */
export function fetchRankBaseline(scope: RankBaselineScope): Promise<RankBaseline | null> {
  let pending = cache.get(scope)
  if (!pending) {
    pending = fetch(`${RANK_BASELINE_PATH}?scope=${encodeURIComponent(scope)}`)
      .then(async (res) => {
        if (!res.ok) return null
        const body = (await res.json()) as Partial<RankBaseline> | null
        return body && Array.isArray(body.rows) && typeof body.capturedAt === "number" ? (body as RankBaseline) : null
      })
      .catch(() => null)
    cache.set(scope, pending)
  }
  return pending
}

/** Drops the per-page-load cache (tests). */
export function clearRankBaselineCache(): void {
  cache.clear()
}
