/**
 * @fileoverview Admin endpoint behind "Scrape caselists by rank".
 *
 * `GET` answers the remaining queue: every rankings team, current season
 * only, highest rank first, minus teams already saved for that season. The
 * panel then syncs each one through `/api/admin/caselist-team-sync`
 * (`maxSeasons: 1`), which reconstructs the rounds and lists the `.docx`
 * files still to download.
 *
 * @module app/api/admin/caselist-ranked-scrape/route
 */
import { NextRequest, NextResponse } from "next/server"
import { CURRENT_SEASON } from "@debate-ai/research-evidence/src/caselist/caselist-config"
import { loadRankingDataset, type RankingDatasetId } from "@debate-ai/rankings"
import { eq } from "drizzle-orm"
import { authorizeCardImport } from "@/lib/admin/debate-card-import"
import { openCaselistClient } from "@/lib/caselist/team-caselist"
import { ensureCaselistTeamTables } from "@/lib/caselist/team-caselist-sync"
import { planRankedCaselistScrape, RANKED_SCRAPE_DATASETS } from "@/lib/caselist/ranked-caselist-scrape"
import { getDBFromContext } from "@/lib/database/context"
import { caselistTeamPages } from "@/lib/database/schema"

export async function GET(request: NextRequest) {
  const access = await authorizeCardImport(request)
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const db = await getDBFromContext()
  await ensureCaselistTeamTables(db)
  const season = 2000 + CURRENT_SEASON
  const saved = (await db
    .select({ lookupKey: caselistTeamPages.lookupKey })
    .from(caselistTeamPages)
    .where(eq(caselistTeamPages.year, season))) as { lookupKey: string }[]
  const synced = new Set(saved.map((row) => row.lookupKey).filter(Boolean))

  const groups = []
  for (const dataset of RANKED_SCRAPE_DATASETS) {
    const loaded = await loadRankingDataset(dataset as RankingDatasetId)
    groups.push({
      dataset,
      entries: loaded.entries.map((entry) => ({ rank: entry.rank, school: entry.school, name: entry.name })),
    })
  }
  const plan = planRankedCaselistScrape(groups, synced)
  return NextResponse.json({
    configured: Boolean(await openCaselistClient()),
    season,
    remaining: plan.teams.length,
    skipped: plan.skipped,
    teams: plan.teams,
  })
}
