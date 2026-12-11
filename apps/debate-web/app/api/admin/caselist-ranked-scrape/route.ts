/**
 * @fileoverview Admin endpoint behind "Scrape caselists by rank".
 *
 * `GET` answers the remaining queue: every rankings team, current season
 * only, highest rank first, minus teams already saved for that season. The
 * panel then syncs each one through `/api/admin/caselist-team-sync`
 * (`maxSeasons: 1`), which reconstructs the rounds and lists the `.docx`
 * files still to download. It also answers the hourly cron's schedule and
 * last-run status (`hourly`; see `lib/caselist/hourly-ranked-scrape.ts`).
 *
 * `POST { paused: boolean }` pauses or resumes that hourly cron.
 *
 * @module app/api/admin/caselist-ranked-scrape/route
 */
import { NextRequest, NextResponse } from "next/server"
import { authorizeCardImport } from "@/lib/admin/debate-card-import"
import { openCaselistClient } from "@/lib/caselist/team-caselist"
import { teamLookupKey } from "@/lib/caselist/team-caselist-sync"
import { getRankedScrapeStatus, coolingTeamKeys, setRankedScrapePaused } from "@/lib/caselist/hourly-ranked-scrape"
import { loadRankedScrapeQueue } from "@/lib/caselist/ranked-scrape-queue"
import { getCorpusDBFromContext } from "@/lib/database/context"

export async function GET(request: NextRequest) {
  const access = await authorizeCardImport(request)
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const db = await getCorpusDBFromContext()
  const plan = await loadRankedScrapeQueue(db)
  const status = await getRankedScrapeStatus(db)
  const cooling = await coolingTeamKeys(db, Math.floor(Date.now() / 1000))
  const hourlyLeft = plan.teams.filter((team) => !cooling.has(teamLookupKey(team.dataset, team.school, team.team))).length
  return NextResponse.json({
    configured: Boolean(await openCaselistClient()),
    season: plan.season,
    remaining: plan.teams.length,
    skipped: plan.skipped,
    teams: plan.teams,
    hourly: { ...status, remaining: hourlyLeft + (status.inFlight ? 1 : 0) },
  })
}

export async function POST(request: NextRequest) {
  const access = await authorizeCardImport(request)
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  let body: { paused?: unknown } = {}
  try {
    body = (await request.json()) as { paused?: unknown }
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 })
  }
  if (typeof body.paused !== "boolean") {
    return NextResponse.json({ error: "Send { paused: true | false }." }, { status: 400 })
  }
  const db = await getCorpusDBFromContext()
  await setRankedScrapePaused(db, body.paused)
  return NextResponse.json({ paused: body.paused })
}
