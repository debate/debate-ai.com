import { NextRequest, NextResponse } from "next/server"
import { getCorpusDBFromContext, getDBFromContext } from "@/lib/database/context"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import { MAX_ITEMS, MAX_QUERY_LENGTH } from "@/lib/saved-data/saved-data-items"
import {
  createVideoTitleLookup,
  exportOwnToolRecordItem,
  findListableToolCollection,
  listOwnToolRecordItemsPage,
  VIDEO_TITLED_COLLECTIONS,
} from "@/lib/saved-data/saved-tool-record-items"

/**
 * GET — titles of the signed-in user's records in one synced tool collection
 *       (`saved_tool_records` under `TOOL_RECORD_COLLECTIONS`: flowKeymap,
 *       pinnedDebates, judgeProfiles…), newest first, no content. Same shape
 *       and query params as `/api/settings/saved-data/more/[key]`:
 *       `{ items, hasMore, deletable: false }`.
 *     ?offset=<n>&limit=<n> — page through them.
 *     ?q=<text> — only records whose title contains it (case-insensitive).
 *       Video Favorites and Hidden Videos are titled by the video's title,
 *       read from the corpus `videos` table.
 *     ?id=<n> — instead downloads that one record as JSON, in the shape of
 *       Export all's `toolRecords`; 404 if it isn't theirs.
 * 404 for a collection that isn't in the catalog (or is watch history). There
 * is no DELETE: records are removed in the tool that made them (see
 * `saved-tool-record-items.ts`).
 */
export const GET = withRouteErrors("GET /api/settings/saved-data/tools/[collection]", async (req: NextRequest, { params }: { params: Promise<{ collection: string }> }) => {
  const { collection } = await params
  if (!findListableToolCollection(collection)) return NextResponse.json({ error: "Unknown tool data." }, { status: 404 })
  const userId = await getUserIdOrUnavailable()
  if (!userId) return NextResponse.json({ error: "Sign in to see what is saved to your account." }, { status: 401 })
  const db = await getDBFromContext()
  const rawId = req.nextUrl.searchParams.get("id")
  if (rawId !== null) {
    const id = Number(rawId)
    if (!Number.isInteger(id)) return NextResponse.json({ error: "Invalid id." }, { status: 400 })
    const file = await exportOwnToolRecordItem(db, userId, collection, id)
    if (!file) return NextResponse.json({ error: "Saved item not found." }, { status: 404 })
    return new NextResponse(file.body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${file.filename}"` },
    })
  }
  const offset = Number(req.nextUrl.searchParams.get("offset") ?? 0)
  const limit = Number(req.nextUrl.searchParams.get("limit") ?? MAX_ITEMS)
  if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > MAX_ITEMS) {
    return NextResponse.json({ error: "Invalid offset or limit." }, { status: 400 })
  }
  const query = (req.nextUrl.searchParams.get("q") ?? "").trim()
  if (query.length > MAX_QUERY_LENGTH) {
    return NextResponse.json({ error: `Search is limited to ${MAX_QUERY_LENGTH} characters.` }, { status: 400 })
  }
  const lookupVideoTitles = VIDEO_TITLED_COLLECTIONS.has(collection) ? createVideoTitleLookup(await getCorpusDBFromContext()) : undefined
  return NextResponse.json(await listOwnToolRecordItemsPage(db, userId, collection, limit, offset, query, lookupVideoTitles))
})
