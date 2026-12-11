/**
 * @fileoverview Admin endpoint behind the panel's "Sync team from openCaselist"
 * card (lib/caselist/team-caselist-sync.ts).
 *
 * - `GET` → `{ configured, pages }`: the team pages synced so far.
 * - `POST { action: "pages", dataset, school, team }` or
 *   `POST { action: "pages", url }` → finds the team in every season of its
 *   format, saves its pages, rounds and cites, and answers
 *   `{ pages, pendingFiles }`. `maxSeasons` (a positive integer) limits how
 *   many seasons are searched; the ranked scrape sends `1` so only the
 *   current season is reconstructed.
 * - `POST { action: "opponent-coverage" }` → `{ caselists }`: every synced
 *   caselist with its page and round counts. With `caselist` (a slug) it
 *   re-runs the pairing over that caselist and answers its coverage: rounds
 *   paired with their other side, rounds that are not, and examples. Needs no
 *   openCaselist session.
 * - `POST { action: "opponents-plan", pageIds }` or
 *   `POST { action: "opponents-plan", caselist }` → `{ roundIds }`: the rounds
 *   on those pages (or in that caselist) whose opponent's speech docs are not
 *   saved yet.
 * - `POST { action: "opponents", roundIds, dataset? }` → finds each round's
 *   opponent on openCaselist (school fuzzy-matched against the caselist's
 *   schools and the rankings' `dataset`), saves their page, and answers
 *   `{ results, pendingFiles }`. The panel sends a few rounds at a time.
 * - `POST { action: "file", path }` → downloads one open-source file and
 *   stores it (R2 for the HTML and bytes, D1 for the metadata). The panel
 *   paces these calls under openCaselist's ten-downloads-a-minute limit; a
 *   429 from openCaselist is passed through so it can wait and retry.
 * - `POST { action: "full-debates", caselist }` → `{ caselist, debates }`:
 *   open full debates (both Aff and Neg have speech docs) for that caselist,
 *   newest first. Pass `requireSpeechDocs: false` to include paired rounds
 *   that still lack opensource. Needs no openCaselist session.
 * - `POST { action: "full-debates", openAll: true }` → `{ debates,
 *   scannedCaselists }`: find open full debates across every synced caselist.
 * - `POST { action: "import-cards", documentIds }` → parses stored team
 *   documents and upserts their cards into `debate_cards` / card search.
 *
 * openCaselist needs a session: the openCaselist login saved under Admin →
 * Service logins, else `OPENCASELIST_API_KEY`, or `CASELIST_USERNAME` +
 * `CASELIST_PASSWORD`, as Worker secrets.
 *
 * @module app/api/admin/caselist-team-sync/route
 */
import { NextRequest, NextResponse } from "next/server"
import { CaselistApiError } from "@debate-ai/research-evidence/src/caselist/caselist-api"
import { authorizeCardImport } from "@/lib/admin/debate-card-import"
import { listAllOpenFullDebates, listFullDebates } from "@/lib/caselist/full-debates"
import { IMPORT_DOCUMENT_BATCH, importCardsFromCaselistDocuments } from "@/lib/caselist/import-debate-cards"
import { caselistOpponentCoverage, listCoverageCaselists, planCaselistOpponentSync } from "@/lib/caselist/opponent-coverage"
import { MAX_OPPONENT_BATCH, planOpponentSync, syncOpponentRounds } from "@/lib/caselist/opponent-sync"
import { rankedSchoolNames } from "@/lib/caselist/ranked-scrape-queue"
import { openCaselistClient } from "@/lib/caselist/team-caselist"
import {
  type CaselistFileBucket,
  listSyncedPages,
  MAX_SYNC_SEASONS,
  syncTeamFile,
  syncTeamPages,
  type TeamSyncQuery,
} from "@/lib/caselist/team-caselist-sync"
import { getCorpusDBFromContext } from "@/lib/database/context"
import { getCardTextBucket } from "@/lib/search/card-text-store"

const NOT_CONFIGURED =
  "openCaselist is not configured: save an openCaselist login under Admin → Service logins, or set the OPENCASELIST_API_KEY secret to your Tabroom login as username:password (or a caselist_token cookie)."

function upstreamError(error: unknown) {
  if (error instanceof CaselistApiError) {
    const message =
      error.status === 401
        ? "openCaselist refused the login. Check the openCaselist login under Admin → Service logins (or OPENCASELIST_API_KEY: your Tabroom login as username:password)."
        : error.status === 429
          ? "openCaselist download limit reached; wait a minute."
          : error.message
    return NextResponse.json({ error: message, status: error.status }, { status: error.status === 429 ? 429 : 502 })
  }
  return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 })
}

export async function GET(request: NextRequest) {
  const access = await authorizeCardImport(request)
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  const db = await getCorpusDBFromContext()
  return NextResponse.json({
    configured: Boolean(await openCaselistClient()),
    bucket: Boolean(getCardTextBucket()),
    pages: await listSyncedPages(db, { limit: 50 }),
  })
}

export async function POST(request: NextRequest) {
  const access = await authorizeCardImport(request)
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  let body: Record<string, unknown> = {}
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 })
  }
  const text = (key: string) => (typeof body[key] === "string" ? (body[key] as string).trim() : "")
  const db = await getCorpusDBFromContext()

  if (body.action === "opponent-coverage") {
    if (!text("caselist")) return NextResponse.json({ caselists: await listCoverageCaselists(db) })
    const coverage = await caselistOpponentCoverage(db, text("caselist"))
    return coverage
      ? NextResponse.json({ coverage })
      : NextResponse.json({ error: "No synced pages for that caselist." }, { status: 404 })
  }
  if (body.action === "full-debates") {
    if (body.openAll === true) {
      return NextResponse.json(await listAllOpenFullDebates(db))
    }
    if (!text("caselist")) return NextResponse.json({ caselists: await listCoverageCaselists(db) })
    const listed = await listFullDebates(db, text("caselist"), {
      requireSpeechDocs: body.requireSpeechDocs !== false,
    })
    return listed
      ? NextResponse.json(listed)
      : NextResponse.json({ error: "No synced pages for that caselist." }, { status: 404 })
  }
  if (body.action === "import-cards") {
    const documentIds = Array.isArray(body.documentIds)
      ? body.documentIds.filter((id): id is number => Number.isInteger(id)).slice(0, IMPORT_DOCUMENT_BATCH)
      : []
    if (documentIds.length === 0) {
      return NextResponse.json({ error: "Give documentIds from a full debate's stored speech docs." }, { status: 400 })
    }
    try {
      return NextResponse.json(
        await importCardsFromCaselistDocuments(db, getCardTextBucket(), documentIds, access.actor),
      )
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 })
    }
  }
  if (body.action === "opponents-plan" && text("caselist")) {
    return NextResponse.json({ roundIds: await planCaselistOpponentSync(db, text("caselist")) })
  }

  const client = await openCaselistClient()
  if (!client) return NextResponse.json({ error: NOT_CONFIGURED }, { status: 503 })

  if (body.action === "file") {
    const bucket = getCardTextBucket() as unknown as CaselistFileBucket | null
    if (!bucket) {
      return NextResponse.json({ error: "Storing files needs the CARD_TEXT R2 bucket (see wrangler.jsonc)." }, { status: 503 })
    }
    try {
      return NextResponse.json(await syncTeamFile(db, bucket, client, text("path")))
    } catch (error) {
      return upstreamError(error)
    }
  }

  if (body.action === "pages") {
    const url = text("url")
    const query: TeamSyncQuery | null = url
      ? { url }
      : text("dataset") && text("school") && text("team")
        ? { dataset: text("dataset"), school: text("school"), team: text("team") }
        : null
    if (!query) {
      return NextResponse.json({ error: "Give an openCaselist page URL, or a format, school and team." }, { status: 400 })
    }
    const requested = body.maxSeasons
    const maxSeasons =
      typeof requested === "number" && Number.isInteger(requested) && requested >= 1 && requested <= MAX_SYNC_SEASONS
        ? requested
        : undefined
    try {
      return NextResponse.json(await syncTeamPages(db, client, query, access.actor, maxSeasons ? { maxSeasons } : {}))
    } catch (error) {
      return upstreamError(error)
    }
  }

  if (body.action === "opponents-plan") {
    const pageIds = Array.isArray(body.pageIds) ? body.pageIds.filter((id): id is string => typeof id === "string") : []
    return NextResponse.json({ roundIds: await planOpponentSync(db, pageIds) })
  }

  if (body.action === "opponents") {
    const roundIds = Array.isArray(body.roundIds)
      ? body.roundIds.filter((id): id is number => Number.isInteger(id)).slice(0, MAX_OPPONENT_BATCH)
      : []
    try {
      const rankedSchools = text("dataset") ? await rankedSchoolNames(text("dataset")) : []
      return NextResponse.json(await syncOpponentRounds(db, client, roundIds, access.actor, { rankedSchools }))
    } catch (error) {
      return upstreamError(error)
    }
  }

  return NextResponse.json(
    {
      error:
        'action must be "pages", "opponent-coverage", "full-debates", "import-cards", "opponents-plan", "opponents" or "file"',
    },
    { status: 400 },
  )
}
