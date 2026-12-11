/**
 * @fileoverview Admin endpoint behind "Cache caselist as CardMirror + index
 * cites" (`lib/caselist/cmir-cache-index.ts`).
 *
 * `GET` — walk progress (cursor, remaining `.docx` docs, cached/indexed
 * counts) and whether the `CARD_TEXT` bucket is bound.
 *
 * `POST { action: "batch", force?: boolean }` — convert the next stored
 * caselist `.docx` to `.cmir` in R2 and index its cards into cites search.
 * The admin panel loops this until done or Stop.
 *
 * `POST { action: "pause" | "resume" }` — pause or resume the walk.
 *
 * `POST { action: "reset", clear?: boolean }` — move the cursor back to the
 * start; with `clear: true`, drop per-document result rows.
 *
 * @module app/api/admin/caselist-cmir-index/route
 */

import { NextRequest, NextResponse } from "next/server"
import { authorizeCardImport } from "@/lib/admin/debate-card-import"
import { withRouteErrors } from "@/lib/api/route-errors"
import {
  getCmirIndexStatus,
  resetCmirIndex,
  runCmirIndexBatch,
  setCmirIndexPaused,
} from "@/lib/caselist/cmir-cache-index"
import { getCorpusDBFromContext } from "@/lib/database/context"
import { getCardTextBucket } from "@/lib/search/card-text-store"

export const GET = withRouteErrors("GET /api/admin/caselist-cmir-index", async (request: NextRequest) => {
  const access = await authorizeCardImport(request)
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  return NextResponse.json(await getCmirIndexStatus(await getCorpusDBFromContext()))
})

export const POST = withRouteErrors("POST /api/admin/caselist-cmir-index", async (request: NextRequest) => {
  const access = await authorizeCardImport(request)
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const body = (await request.json().catch(() => null)) as {
    action?: unknown
    clear?: unknown
    force?: unknown
  } | null
  const action = body?.action
  const db = await getCorpusDBFromContext()

  if (action === "batch") {
    const bucket = getCardTextBucket()
    if (!bucket) {
      return NextResponse.json(
        { error: "Caching .cmir needs the CARD_TEXT R2 bucket (see wrangler.jsonc)." },
        { status: 503 },
      )
    }
    return NextResponse.json(
      await runCmirIndexBatch(db, bucket, access.actor, { force: body?.force === true }),
    )
  }
  if (action === "pause") {
    await setCmirIndexPaused(db, true)
    return NextResponse.json({ paused: true })
  }
  if (action === "resume") {
    await setCmirIndexPaused(db, false)
    return NextResponse.json({ paused: false })
  }
  if (action === "reset") {
    return NextResponse.json(await resetCmirIndex(db, { clearResults: body?.clear === true }))
  }
  return NextResponse.json(
    { error: 'Provide { action: "batch" | "pause" | "resume" | "reset" }.' },
    { status: 400 },
  )
})
