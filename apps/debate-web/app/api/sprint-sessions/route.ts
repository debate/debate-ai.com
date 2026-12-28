import { NextRequest, NextResponse } from "next/server"
import { parseSavedRows } from "@/lib/api/saved-rows"
import { asc, eq } from "drizzle-orm"
import { getDBFromContext } from "@/lib/database/context"
import { savedSprintSessions } from "@/lib/database/schema"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"

/**
 * Account-linked scheduled-sprint-session sync — the "🤝 Team Collaboration
 * Mode" bullet's "Scheduled sessions ... are ... local-only (no account
 * sync yet)" Known gap in TODO.md. One `saved_sprint_sessions` row per
 * scheduled session (many rows can share a `topic`), keyed by the
 * caller-generated `SprintSession.id`. Same account-only shape as
 * `/api/daily-best-card-comments` — no anonymous/signed-out mode, 401
 * without a session — since a synced session only exists once explicitly
 * scheduled.
 *
 * GET — every one of the current user's synced sessions, in full
 *   (`SprintSession[]`), across every topic. Like
 *   `/api/daily-best-card-comments`, this returns full records rather than
 *   label-only summaries — a session's payload is small enough that
 *   `useSprintSessionsSync`'s merge and `TopicSprintPanel`'s session list
 *   can both use this one call directly without a per-session follow-up
 *   fetch.
 *   The `X-Account-Id` header names the account the list belongs to, so the
 *   merge can keep its record of what the account held per account (a browser
 *   can change accounts between page loads).
 */

export const GET = withRouteErrors("GET /api/sprint-sessions", async (_req: NextRequest) => {
  const userId = await getUserIdOrUnavailable()
  if (!userId) {
    return NextResponse.json({ error: "Sign in to view your synced sprint sessions." }, { status: 401 })
  }

  const db = await getDBFromContext()
  const rows = await db
    .select({ data: savedSprintSessions.data })
    .from(savedSprintSessions)
    .where(eq(savedSprintSessions.userId, userId))
    .orderBy(asc(savedSprintSessions.createdAt))

  return NextResponse.json(parseSavedRows(rows), { headers: { "X-Account-Id": userId } })
})
