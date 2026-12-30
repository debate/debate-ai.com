/**
 * @fileoverview Reads the team and school `@handle`s that
 * `/profiles/sitemap.xml` lists.
 *
 * Every source is read on its own and a failure costs only that source's
 * pages, the same way `app/sitemap.ts` treats its sources:
 *
 * - **Current rankings** (every dataset the rankings page shows): each ranked
 *   team's `teamHref` handle and its school's `schoolHandle`.
 * - **School directory** (`school_directory`, rebuilt daily): every college and
 *   high school of the last ten seasons, ranked or not, which is what makes
 *   an unranked school such as `/@college-prep` findable.
 * - **HS tournament archive** (`hs_archive_entries`, 1982-2015): the
 *   archive-only school and team pages.
 */

import { sql } from "drizzle-orm"
import { loadRankingDataset, type RankingDatasetId } from "@debate-ai/rankings"
import { DIVISION_CONFIG } from "@debate-ai/rankings/src/leaderboard/leaderboardUtils"
import { schoolHandle, teamHandle } from "@debate-ai/rankings/src/leaderboard/profile/rankingProfileHelpers"
import type { getDBFromContext } from "@/lib/database/context"
import type { ProfileSitemapInput } from "./sitemap"

type Database = Awaited<ReturnType<typeof getDBFromContext>>

/** Runs one source; on failure logs it and gives back nothing. */
async function quietly<T>(label: string, read: () => Promise<T[]>): Promise<T[]> {
  try {
    return await read()
  } catch (error) {
    console.error(`profile sitemap: ${label} failed`, error instanceof Error ? error.message : error)
    return []
  }
}

/** The dataset ids the rankings page shows, each once. */
function rankingDatasetIds(): RankingDatasetId[] {
  return [...new Set(DIVISION_CONFIG.flatMap((division) => division.datasets))]
}

/**
 * Every school and team handle with a page, from all sources.
 *
 * @param db - The app database; `null` reads only the rankings.
 */
export async function listProfileSitemapHandles(db: Database | null): Promise<ProfileSitemapInput> {
  const ranked = await Promise.all(
    rankingDatasetIds().map((id) =>
      quietly(`rankings ${id}`, async () => (await loadRankingDataset(id)).entries),
    ),
  )
  const rankedEntries = ranked.flat().filter((entry) => entry?.school && entry?.name)

  const directory = db
    ? await quietly("school directory", async () =>
        (await db.all(sql`SELECT handle FROM school_directory ORDER BY ranked DESC, last_year DESC, handle`)) as {
          handle: string
        }[],
      )
    : []

  const archiveSchools = db
    ? await quietly("HS archive schools", async () =>
        (await db.all(sql`SELECT DISTINCT school_key AS handle FROM hs_archive_entries`)) as { handle: string }[],
      )
    : []

  const archiveTeams = db
    ? await quietly("HS archive teams", async () =>
        (await db.all(
          sql`SELECT DISTINCT handle FROM hs_archive_entries WHERE handle IS NOT NULL AND handle <> ''`,
        )) as { handle: string }[],
      )
    : []

  return {
    schools: [
      ...rankedEntries.map((entry) => schoolHandle(entry.school)),
      ...directory.map((row) => String(row.handle)),
      ...archiveSchools.map((row) => String(row.handle)),
    ],
    teams: [
      ...rankedEntries.map((entry) => teamHandle(entry)),
      ...archiveTeams.map((row) => String(row.handle)),
    ],
  }
}
