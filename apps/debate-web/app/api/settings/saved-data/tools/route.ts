import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { getUserId } from "@/lib/auth/session"
import {
  parseToolRecordSearchLimit,
  parseToolRecordSearchQuery,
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
 *
 * One collection's records are listed by the sibling `[collection]` route.
 */
export async function GET(req: NextRequest) {
  const limit = parseToolRecordSearchLimit(req.nextUrl.searchParams.get("limit"))
  if (limit === null) {
    return NextResponse.json({ error: `Limit must be a whole number from 1 to ${TOOL_RECORD_SEARCH_MAX_LIMIT}.` }, { status: 400 })
  }
  const query = parseToolRecordSearchQuery(req.nextUrl.searchParams.get("q"))
  if (query === null) {
    return NextResponse.json({ error: `Search text must be at most ${TOOL_RECORD_SEARCH_QUERY_MAX} characters.` }, { status: 400 })
  }
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Sign in to search what is saved to your account." }, { status: 401 })
  const db = await getDBFromContext()
  return NextResponse.json({ items: await searchOwnToolRecords(db, userId, query, limit) })
}
