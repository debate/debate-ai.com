import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"
import { listRecentSavedWork, parseRecentWorkLimit, parseRecentWorkQuery, RECENT_WORK_MAX_LIMIT, RECENT_WORK_QUERY_MAX } from "@/lib/saved-data/saved-recent-work"

/**
 * GET — the signed-in user's newest documents, flows, rounds and practice
 *       debates in one newest-first list (`{ items: [{ kind, id, title,
 *       updatedAt, href }] }`), titles and open links only, never content.
 *     ?limit=<1–25> — how many rows (default 8).
 *     ?q=<text>     — only rows whose title contains every word of the text (up to 100
 *                     characters; used by the Ctrl/Cmd-K palette's search).
 *                     A search also reaches word-count rounds, drill sets,
 *                     judge decisions and sent speeches
 *                     (`SAVED_WORK_SEARCH_KINDS`).
 *
 * A static segment, so it wins over the sibling `[kind]` route; `recent` is
 * not an item kind.
 */
export const GET = withRouteErrors("GET /api/settings/saved-data/recent", async (req: NextRequest) => {
  const limit = parseRecentWorkLimit(req.nextUrl.searchParams.get("limit"))
  if (limit === null) {
    return NextResponse.json({ error: `Limit must be a whole number from 1 to ${RECENT_WORK_MAX_LIMIT}.` }, { status: 400 })
  }
  const query = parseRecentWorkQuery(req.nextUrl.searchParams.get("q"))
  if (query === null) {
    return NextResponse.json({ error: `Search text must be at most ${RECENT_WORK_QUERY_MAX} characters.` }, { status: 400 })
  }
  const userId = await getUserIdOrUnavailable()
  if (!userId) return NextResponse.json({ error: "Sign in to see your recent work." }, { status: 401 })
  const db = await getDBFromContext()
  return NextResponse.json({ items: await listRecentSavedWork(db, userId, limit, query) })
})
