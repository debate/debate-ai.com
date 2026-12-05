import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { getUserId } from "@/lib/auth/session"
import { listOwnRecentItems, RECENT_DEFAULT_LIMIT, RECENT_MAX_LIMIT } from "@/lib/saved-data/saved-data-items"

/**
 * GET — the signed-in user's most recently updated docs, flows, rounds and
 *       practice debates in one list, newest first (titles and links only,
 *       no content). Feeds the homepage's "Continue where you left off" strip.
 *       ?limit=<n> — 1..24, default 8.
 *       401 when signed out, so the strip stays hidden.
 */
export async function GET(req: NextRequest) {
  const rawLimit = req.nextUrl.searchParams.get("limit")
  const limit = rawLimit === null ? RECENT_DEFAULT_LIMIT : Number(rawLimit)
  if (!Number.isInteger(limit) || limit < 1 || limit > RECENT_MAX_LIMIT) {
    return NextResponse.json({ error: `limit must be 1 to ${RECENT_MAX_LIMIT}.` }, { status: 400 })
  }
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Sign in to see your recent work." }, { status: 401 })
  const db = await getDBFromContext()
  return NextResponse.json({ items: await listOwnRecentItems(db, userId, limit) })
}
