/**
 * @fileoverview The ranked-scrape queue, read from the database and the
 * rankings: every ranked team that has no page saved for the current season,
 * in the order {@link planRankedCaselistScrape} gives (highest rank first,
 * across every circuit).
 *
 * Shared by the admin panel's queue endpoint and the hourly scrape cron
 * (`lib/caselist/hourly-ranked-scrape.ts`), so both walk the same queue.
 *
 * @module lib/caselist/ranked-scrape-queue
 */

import { eq } from "drizzle-orm"
import { CURRENT_SEASON } from "@debate-ai/research-evidence/src/caselist/caselist-config"
import { loadRankingDataset, type RankingDatasetId } from "@debate-ai/rankings"
import type { getDBFromContext, getCorpusDBFromContext } from "@/lib/database/context"
import { caselistTeamPages } from "@/lib/database/schema"
import { planRankedCaselistScrape, RANKED_SCRAPE_DATASETS, type RankedScrapePlan } from "./ranked-caselist-scrape"
import { ensureCaselistTeamTables } from "./team-caselist-sync"

type Database = Awaited<ReturnType<typeof getDBFromContext>>

/** The current openCaselist season's starting year (2026 for 2026–27). */
export function rankedScrapeSeason(): number {
  return 2000 + CURRENT_SEASON
}

/** The schools in a rankings dataset, to match the wiki's spelling of an opponent's school by. */
export async function rankedSchoolNames(dataset: string): Promise<string[]> {
  try {
    const loaded = await loadRankingDataset(dataset as RankingDatasetId)
    return [...new Set(loaded.entries.map((entry) => entry.school))]
  } catch {
    return []
  }
}

/**
 * The ranked teams still to scrape for the current season.
 *
 * @param extraSkip - More `teamLookupKey`s to leave out (the hourly job's teams on cooldown).
 */
export async function loadRankedScrapeQueue(
  db: Database,
  extraSkip: ReadonlySet<string> = new Set(),
): Promise<RankedScrapePlan & { season: number }> {
  await ensureCaselistTeamTables(db)
  const season = rankedScrapeSeason()
  const saved = (await db
    .select({ lookupKey: caselistTeamPages.lookupKey })
    .from(caselistTeamPages)
    .where(eq(caselistTeamPages.year, season))) as { lookupKey: string }[]
  const synced = new Set(saved.map((row) => row.lookupKey).filter(Boolean))
  for (const key of extraSkip) synced.add(key)

  const groups = []
  for (const dataset of RANKED_SCRAPE_DATASETS) {
    const loaded = await loadRankingDataset(dataset as RankingDatasetId)
    groups.push({
      dataset,
      entries: loaded.entries.map((entry) => ({ rank: entry.rank, school: entry.school, name: entry.name })),
    })
  }
  return { ...planRankedCaselistScrape(groups, synced), season }
}
