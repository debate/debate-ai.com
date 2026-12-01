import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { withRouteErrors } from "@/lib/api/route-errors"
import { getForumAccess } from "@/lib/forums/access"
import { ensureForumTables } from "@/lib/forums/ensure-tables"
import { countUnreadByCategory, markChannelRead } from "@/lib/forums/queries"
import { parseFeedCategory } from "@debate-ai/comments/forums/validation"

/**
 * POST { category? } — "Mark as read": every thread in one channel, or in
 * every channel when `category` is absent or `all`. Answers with the unread
 * counts afterwards, for the sidebar badges. Account-only.
 */
export const POST = withRouteErrors(
  "POST /api/forums/read",
  async (req: NextRequest) => {
    const { userId } = await getForumAccess()
    if (!userId) {
      return NextResponse.json({ error: "Sign in to track what you have read." }, { status: 401 })
    }

    let payload: unknown = {}
    try {
      payload = await req.json()
    } catch {
      // An empty body means every channel.
    }
    const category = parseFeedCategory(((payload ?? {}) as Record<string, unknown>).category)
    if (!category.ok) {
      return NextResponse.json({ error: category.error }, { status: 400 })
    }

    const db = await getDBFromContext()
    await ensureForumTables(db)
    await markChannelRead(db, { userId, category: category.value })
    return NextResponse.json({ unreadByCategory: await countUnreadByCategory(db, userId) })
  },
)
