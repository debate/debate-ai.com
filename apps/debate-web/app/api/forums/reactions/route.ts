import { NextRequest, NextResponse } from "next/server"
import { getDBFromContext } from "@/lib/database/context"
import { withRouteErrors } from "@/lib/api/route-errors"
import { getForumAccess } from "@/lib/forums/access"
import { ensureForumTables } from "@/lib/forums/ensure-tables"
import { toggleForumReaction } from "@/lib/forums/reactions"
import { parseReactionEmoji, parseReactionTarget } from "@debate-ai/comments/forums/validation"

/**
 * POST { targetType: "thread" | "reply", targetId, emoji } — adds the
 * signed-in member's emoji to a post, or takes it back if it was there, and
 * answers with the post's reactions afterwards. Only the fixed palette in
 * `FORUM_REACTIONS` is accepted. Account-only.
 */
export const POST = withRouteErrors(
  "POST /api/forums/reactions",
  async (req: NextRequest) => {
    const { userId } = await getForumAccess()
    if (!userId) {
      return NextResponse.json({ error: "Sign in to react." }, { status: 401 })
    }

    let payload: unknown
    try {
      payload = await req.json()
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
    }
    const raw = (payload ?? {}) as Record<string, unknown>

    const targetType = parseReactionTarget(raw.targetType)
    if (!targetType.ok) {
      return NextResponse.json({ error: targetType.error }, { status: 400 })
    }
    if (typeof raw.targetId !== "string" || raw.targetId.length === 0 || raw.targetId.length > 64) {
      return NextResponse.json({ error: "Say which post to react to." }, { status: 400 })
    }
    const emoji = parseReactionEmoji(raw.emoji)
    if (!emoji.ok) {
      return NextResponse.json({ error: emoji.error }, { status: 400 })
    }

    const db = await getDBFromContext()
    await ensureForumTables(db)
    const result = await toggleForumReaction(db, {
      targetType: targetType.value,
      targetId: raw.targetId,
      emoji: emoji.value,
      userId,
    })
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 404 })
    }
    return NextResponse.json(result.value)
  },
)
