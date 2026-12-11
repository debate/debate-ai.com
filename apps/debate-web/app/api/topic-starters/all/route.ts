import { NextResponse, type NextRequest } from "next/server"
import { and, asc, eq, gt } from "drizzle-orm"
import { getCorpusDBFromContext } from "@/lib/database/context"
import { topicStarterItems } from "@/lib/database/schema"
import { ensureTopicStarterColumns } from "@/lib/topic-starters/changes"
import { withRouteErrors } from "@/lib/api/route-errors"

/**
 * Paged export of the published Topic Starter library, content included.
 *
 * Used once per device to prime the client's local topic-starter cache (the
 * IndexedDB copy that makes the sidebar and any file open instantly): the
 * browser extension, when installed, backs an unlimited quota so the ~60 MB
 * library can be kept on this device and opened offline. Without the
 * extension the client still caches the lean catalogue
 * (`GET /api/topic-starters`) so the tree renders without a round trip.
 *
 * Every row here is already public — `GET /api/topic-starters/by-path` hands
 * any single file's content to anyone — so a bulk export reveals nothing the
 * catalogue doesn't already. It is **paged** because loading every `.cmir`
 * into one Worker response OOMs the isolate (production `/all` returned 500;
 * the capped catalogue alone was ~34 MB of content). Callers walk
 * `?after=<id>&limit=<n>` until `nextAfter` is null.
 *
 * @module app/api/topic-starters/all/route
 */

/** Default / max page size. Individual `.cmir` bodies are multi-MB; keep the
 *  page small so D1 rows + JSON serialization stay under the Worker memory
 *  ceiling. */
const DEFAULT_LIMIT = 5
const MAX_LIMIT = 10

function pageLimit(raw: string | null): number {
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 1) return DEFAULT_LIMIT
  return Math.min(Math.floor(n), MAX_LIMIT)
}

function afterId(raw: string | null): number {
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.floor(n)
}

export const GET = withRouteErrors("GET /api/topic-starters/all", async (request: NextRequest) => {
  const after = afterId(request.nextUrl.searchParams.get("after"))
  const limit = pageLimit(request.nextUrl.searchParams.get("limit"))
  const db = await getCorpusDBFromContext()
  await ensureTopicStarterColumns(db)
  const items = await db
    .select()
    .from(topicStarterItems)
    .where(and(eq(topicStarterItems.published, true), gt(topicStarterItems.id, after)))
    .orderBy(asc(topicStarterItems.id))
    .limit(limit)
  const nextAfter = items.length === limit ? (items[items.length - 1]?.id ?? null) : null
  return NextResponse.json({ items, nextAfter, limit })
})
