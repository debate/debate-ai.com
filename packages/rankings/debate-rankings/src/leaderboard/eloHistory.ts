/**
 * @fileoverview Weekly Elo snapshots: every team's rating and rank, saved
 * once per ISO week and kept for good, so a team page can chart how a
 * team moved week to week.
 *
 * The server's daily rankings cron saves the snapshot on its first run of a
 * new ISO week (`elo_monthly_snapshots` in D1, see the app's
 * `lib/rankings/elo-snapshot-store.ts`). A history request also saves the
 * current week when that cron has not run yet. A week already saved is never
 * written again. Older rows keyed by `YYYY-MM` still read. The browser asks
 * for the history of just the teams on the page, and the sparkline shows
 * nothing until a team has at least one saved week.
 * @module leaderboard/eloHistory
 */

import type { RankingDatasetId, RankingEntry } from "../types"
import { teamSlug } from "./profile/rankingProfileHelpers"

/** Where the browser reads team histories. */
export const ELO_HISTORY_PATH = "/api/rankings/elo-history"

/** Most teams one history request may ask for. */
export const ELO_HISTORY_MAX_TEAMS = 100

/** Every dataset that gets a weekly snapshot. */
export const ELO_HISTORY_DATASETS: readonly RankingDatasetId[] = ["hspf", "hsld", "hsld_sepoct", "hscx", "cpd"]

/** Whether a string names a dataset with weekly snapshots. */
export function isEloHistoryDataset(value: string): value is RankingDatasetId {
  return (ELO_HISTORY_DATASETS as readonly string[]).includes(value)
}

/** The `YYYY-MM` (UTC) month a snapshot taken at `unixSeconds` belongs to. Rank baselines still use this. */
export function eloSnapshotMonth(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 7)
}

const WEEK = /^\d{4}-W\d{2}$/
const MONTH = /^\d{4}-\d{2}$/

/**
 * The ISO week (`YYYY-Www`, UTC) a snapshot taken at `unixSeconds` belongs to.
 * The week starts Monday; the Thursday of that week decides the ISO year.
 */
export function eloSnapshotWeek(unixSeconds: number): string {
  const date = new Date(unixSeconds * 1000)
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const day = utc.getUTCDay() || 7
  utc.setUTCDate(utc.getUTCDate() + 4 - day)
  const yearStart = Date.UTC(utc.getUTCFullYear(), 0, 1)
  const week = Math.ceil(((utc.getTime() - yearStart) / 86_400_000 + 1) / 7)
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, "0")}`
}

/** Monday (UTC) of an ISO week key, or null when the key is not `YYYY-Www`. */
export function eloWeekStart(week: string): Date | null {
  const match = /^(\d{4})-W(\d{2})$/.exec(week)
  if (!match) return null
  const year = Number(match[1])
  const weekNo = Number(match[2])
  if (weekNo < 1 || weekNo > 53) return null
  const jan4 = new Date(Date.UTC(year, 0, 4))
  const day = jan4.getUTCDay() || 7
  const monday = new Date(jan4)
  monday.setUTCDate(jan4.getUTCDate() - day + 1 + (weekNo - 1) * 7)
  return monday
}

/** Sort key for a saved period: week keys and legacy month keys both order by their start. */
export function eloPeriodOrder(period: string): string {
  if (WEEK.test(period)) {
    const start = eloWeekStart(period)
    return start ? start.toISOString().slice(0, 10) : period
  }
  if (MONTH.test(period)) return `${period}-01`
  return period
}

/** Whether a history key is a weekly save (`YYYY-Www`) or a legacy month (`YYYY-MM`). */
export function isEloHistoryPeriod(period: string): boolean {
  return WEEK.test(period) || MONTH.test(period)
}

/**
 * Chart and hover label for a saved period.
 * `2026-W51` → `Week of Dec 14, 2026`; `2026-11` → `Nov 2026`.
 */
export function eloPeriodLabel(period: string): string {
  if (WEEK.test(period)) {
    const start = eloWeekStart(period)
    if (!start) return period
    return `Week of ${start.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    })}`
  }
  if (MONTH.test(period)) {
    const [year, m] = period.split("-").map(Number)
    return new Date(Date.UTC(year!, (m ?? 1) - 1, 1)).toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    })
  }
  return period
}

/**
 * The key a team is saved under: its school-plus-names slug. Unlike
 * `entry.hash`, it does not change with the season, so a team's line keeps
 * going across the August rollover.
 */
export function eloTeamKey(entry: Pick<RankingEntry, "school" | "name">): string {
  return teamSlug(entry)
}

/** One team in a saved period: `[site-scale rating, rank]`. */
export type EloSnapshotPoint = [rating: number, rank: number]

/** One dataset's saved period, as stored: team key → point. */
export type EloSnapshotTeams = Record<string, EloSnapshotPoint>

/**
 * Builds a dataset's snapshot from its ranked entries. Ratings are kept to
 * two decimals (the site shows one) to keep the row small; a team listed
 * twice keeps its better rank.
 */
export function buildEloSnapshot(entries: readonly RankingEntry[]): EloSnapshotTeams {
  const teams: EloSnapshotTeams = {}
  for (const entry of entries) {
    if (!entry.school || !entry.name || !Number.isFinite(entry.adjustedRating) || !Number.isFinite(entry.rank)) continue
    const key = eloTeamKey(entry)
    const existing = teams[key]
    if (existing && existing[1] <= entry.rank) continue
    teams[key] = [Math.round(entry.adjustedRating * 100) / 100, entry.rank]
  }
  return teams
}

/** One saved period on a team's line. The field stays `month` for the existing history API. */
export interface EloHistoryPoint {
  /** `YYYY-Www` for a weekly save, or legacy `YYYY-MM`. */
  month: string
  rating: number
  rank: number
}

/** Team key → its saved periods, oldest first. Teams with no saved period are left out. */
export type EloHistory = Record<string, EloHistoryPoint[]>

/**
 * Picks `keys` out of saved periods (`months` oldest first), giving each team
 * the periods it was ranked in.
 */
export function eloHistoryFor(
  months: readonly { month: string; teams: EloSnapshotTeams }[],
  keys: readonly string[],
): EloHistory {
  const ordered = [...months].sort((a, b) => eloPeriodOrder(a.month).localeCompare(eloPeriodOrder(b.month)))
  const history: EloHistory = {}
  for (const key of keys) {
    const points: EloHistoryPoint[] = []
    for (const { month, teams } of ordered) {
      const point = teams[key]
      if (point) points.push({ month, rating: point[0], rank: point[1] })
    }
    if (points.length > 0) history[key] = points
  }
  return history
}

const cache = new Map<string, Promise<EloHistory>>()

/**
 * The saved periods of `keys` in `dataset`, or `{}` when the request fails
 * (the chart is extra, so a failure just hides it). One request per dataset
 * and key list per page load.
 */
export function fetchEloHistory(dataset: RankingDatasetId, keys: readonly string[]): Promise<EloHistory> {
  const teams = [...new Set(keys)].sort().slice(0, ELO_HISTORY_MAX_TEAMS)
  if (teams.length === 0) return Promise.resolve({})
  const url = `${ELO_HISTORY_PATH}?dataset=${encodeURIComponent(dataset)}&teams=${encodeURIComponent(teams.join(","))}`
  let pending = cache.get(url)
  if (!pending) {
    pending = fetch(url)
      .then(async (res) => {
        if (!res.ok) return {}
        const body = (await res.json()) as { teams?: EloHistory } | null
        return body && body.teams && typeof body.teams === "object" ? body.teams : {}
      })
      .catch(() => ({}))
    cache.set(url, pending)
  }
  return pending
}

/** Drops cached histories (tests). */
export function clearEloHistoryCache(): void {
  cache.clear()
}
