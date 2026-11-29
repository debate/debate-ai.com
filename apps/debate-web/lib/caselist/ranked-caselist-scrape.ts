/**
 * @fileoverview The order for the admin "scrape caselists by rank" job.
 *
 * The job reconstructs every ranked team's current-season rounds (and then
 * downloads that season's open-source `.docx` files) by calling the existing
 * one-team sync. This module only decides the order: the current season is
 * the sync's `maxSeasons: 1`, and within that season the highest-ranked teams
 * go first, across every circuit. A team already saved for this season is
 * left out, so a stopped run resumes where it left off.
 *
 * @module lib/caselist/ranked-caselist-scrape
 */

import { teamLookupKey } from "./team-caselist-sync"

/**
 * Rankings datasets that disclose on openCaselist. `hsld_sepoct` is the same
 * debaters as `hsld` on an earlier topic, so it is not scraped on its own.
 */
export const RANKED_SCRAPE_DATASETS = ["hspf", "hsld", "hscx", "cpd"] as const

export type RankedScrapeDataset = (typeof RANKED_SCRAPE_DATASETS)[number]

/** One rankings row the planner needs. */
export interface RankedScrapeEntry {
  rank: number
  school: string
  name: string
}

/** One team the scrape should sync next. */
export interface RankedScrapeTeam {
  dataset: RankedScrapeDataset
  school: string
  team: string
  rank: number
}

export interface RankedScrapePlan {
  /** Highest rank first. Rank 1 of every circuit precedes rank 2 of any. */
  teams: RankedScrapeTeam[]
  /** Ranked teams left out because this season is already saved for them. */
  skipped: number
}

/**
 * Orders ranked teams for the current-season scrape.
 *
 * @param groups - Entries per dataset, in whatever order the rankings return.
 * @param syncedLookupKeys - `teamLookupKey` values already stored for the current season.
 */
export function planRankedCaselistScrape(
  groups: readonly { dataset: string; entries: readonly RankedScrapeEntry[] }[],
  syncedLookupKeys: ReadonlySet<string>,
): RankedScrapePlan {
  const allowed = new Set<string>(RANKED_SCRAPE_DATASETS)
  const teams: RankedScrapeTeam[] = []
  let skipped = 0
  for (const group of groups) {
    if (!allowed.has(group.dataset)) continue
    const dataset = group.dataset as RankedScrapeDataset
    for (const entry of group.entries) {
      const school = entry.school.trim()
      const team = entry.name.trim()
      if (!school || !team || !Number.isFinite(entry.rank)) continue
      if (syncedLookupKeys.has(teamLookupKey(dataset, school, team))) {
        skipped += 1
        continue
      }
      teams.push({ dataset, school, team, rank: entry.rank })
    }
  }
  teams.sort(
    (a, b) => a.rank - b.rank || a.dataset.localeCompare(b.dataset) || a.school.localeCompare(b.school) || a.team.localeCompare(b.team),
  )
  return { teams, skipped }
}
