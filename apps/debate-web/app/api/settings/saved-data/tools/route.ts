import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import {
  listRecentOwnToolRecords,
  parseToolRecordSearchLimit,
  parseToolRecordSearchQuery,
  RECENT_TOOL_RECORDS_DEFAULT_LIMIT,
  searchOwnToolRecords,
  TOOL_RECORD_SEARCH_MAX_LIMIT,
  TOOL_RECORD_SEARCH_QUERY_MAX,
} from "@/lib/saved-data/saved-tool-record-search"

/**
 * GET — search the signed-in user's synced tool records (every listable
 *       `saved_tool_records` collection) by title, for the Ctrl/Cmd-K
 *       palette's **Tool data** group: `{ items: [{ collection, label, id,
 *       title, updatedAt, href }] }`, newest first, titles and links only.
 *     ?q=<text>     — every word must be in the title or the tool's label
 *                     (up to 100 characters); blank answers `{ items: [] }`.
 *     ?limit=<1–25> — how many rows (default 8).
 *     ?recent=1     — instead of searching, the most recently saved records
 *                     (the palette's empty-box list, default 4 rows); can't
 *                     be combined with a non-blank `q`.
 *
 * One collection's records are listed by the sibling `[collection]` route.
 */
export const GET = withRouteErrors("GET /api/settings/saved-data/tools", async (req: NextRequest) => {
  const limit = parseToolRecordSearchLimit(req.nextUrl.searchParams.get("limit"))
  if (limit === null) {
    return NextResponse.json({ error: `Limit must be a whole number from 1 to ${TOOL_RECORD_SEARCH_MAX_LIMIT}.` }, { status: 400 })
  }
  const query = parseToolRecordSearchQuery(req.nextUrl.searchParams.get("q"))
  if (query === null) {
    return NextResponse.json({ error: `Search text must be at most ${TOOL_RECORD_SEARCH_QUERY_MAX} characters.` }, { status: 400 })
  }
  const recent = req.nextUrl.searchParams.get("recent")
  if (recent !== null && recent !== "1") {
    return NextResponse.json({ error: "Recent must be 1 when given." }, { status: 400 })
  }
  if (recent && query) {
    return NextResponse.json({ error: "Ask for recent records or a search, not both." }, { status: 400 })
  }
  const userId = await getUserIdOrUnavailable()
  if (!userId) return NextResponse.json({ error: "Sign in to search what is saved to your account." }, { status: 401 })
  const db = await getDBFromContext()
  if (recent) {
    const recentLimit = (req.nextUrl.searchParams.get("limit") ?? "").trim() === "" ? RECENT_TOOL_RECORDS_DEFAULT_LIMIT : limit
    return NextResponse.json({ items: await listRecentOwnToolRecords(db, userId, recentLimit) })
  }
  return NextResponse.json({ items: await searchOwnToolRecords(db, userId, query, limit) })
})
