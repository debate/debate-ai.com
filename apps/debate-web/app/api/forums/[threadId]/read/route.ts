import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { withRouteErrors } from "@/lib/api/route-errors"
import { getForumAccess } from "@/lib/forums/access"
import { ensureForumTables } from "@/lib/forums/ensure-tables"
import { getForumThread, markThreadRead } from "@/lib/forums/queries"
import { parseThreadId } from "@debate-ai/comments/forums/validation"

/**
 * POST — records that the signed-in member has seen this thread, which clears
 * its unread dot and its share of the channel's badge. Sent by the thread
 * page once it has loaded. A signed-out visit has nothing to record (204).
 */
export const POST = withRouteErrors(
  "POST /api/forums/[threadId]/read",
  async (_req: NextRequest, { params }: { params: Promise<{ threadId: string }> }) => {
    const { userId } = await getForumAccess()
    if (!userId) return new NextResponse(null, { status: 204 })

    const { threadId } = await params
    const parsed = parseThreadId(threadId)
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 })
    }

    const db = await getDBFromContext()
    await ensureForumTables(db)
    if (!(await getForumThread(db, { threadId: parsed.value }))) {
      return NextResponse.json({ error: "That thread no longer exists." }, { status: 404 })
    }
    await markThreadRead(db, { userId, threadId: parsed.value })
    return NextResponse.json({ read: true })
  },
)
