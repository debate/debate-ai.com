import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { getUserId } from "@/lib/auth/session"
import { listRecentSavedWork, parseRecentWorkLimit, RECENT_WORK_MAX_LIMIT } from "@/lib/saved-data/saved-recent-work"

/**
 * GET — the signed-in user's newest documents, flows, rounds and practice
 *       debates in one newest-first list (`{ items: [{ kind, id, title,
 *       updatedAt, href }] }`), titles and open links only, never content.
 *     ?limit=<1–25> — how many rows (default 8).
 *
 * A static segment, so it wins over the sibling `[kind]` route; `recent` is
 * not an item kind.
 */
export async function GET(req: NextRequest) {
  const limit = parseRecentWorkLimit(req.nextUrl.searchParams.get("limit"))
  if (limit === null) {
    return NextResponse.json({ error: `Limit must be a whole number from 1 to ${RECENT_WORK_MAX_LIMIT}.` }, { status: 400 })
  }
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Sign in to see your recent work." }, { status: 401 })
  const db = await getDBFromContext()
  return NextResponse.json({ items: await listRecentSavedWork(db, userId, limit) })
}
