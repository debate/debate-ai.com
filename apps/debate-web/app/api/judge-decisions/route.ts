import { NextRequest, NextResponse } from "next/server"
import { parseSavedRows } from "@/lib/api/saved-rows"
import { asc, eq } from "drizzle-orm"
import { getDBFromContext } from "@/lib/database/context"
import { savedJudgeDecisions } from "@/lib/database/schema"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"

/**
 * Account-linked judge-decision-history sync — TODO.md idea #5 ("AI Judge
 * Decision Modes"), "(b) a decision history log per round instead of only
 * the latest result" follow-up. One `saved_judge_decisions` row per
 * generated decision (many rows can share a `roundId`), keyed by the
 * caller-generated `JudgeDecisionRecord.id`. Same account-only shape as
 * `/api/word-count-rounds` — no anonymous/signed-out mode, 401 without a
 * session — since a synced decision only exists once explicitly generated.
 *
 * GET — every one of the current user's synced judge decisions, in full
 *   (`JudgeDecisionRecord[]`), across every round. Like
 *   `/api/word-count-rounds`, this returns full records rather than
 *   label-only summaries — a judge decision's payload is small enough that
 *   `useJudgeDecisions`'s merge and `JudgeDecisionPanel`'s history log can
 *   both use this one call directly without a per-decision follow-up fetch.
 *
 *   The `X-Account-Id` header names the account the list belongs to, so the
 *   merge can keep its record of what the account held per account. It is left
 *   out when a stored row couldn't be read: the merge would take the missing
 *   decision for one deleted on another device and drop its good local copy.
 */

export const GET = withRouteErrors(
  "GET /api/judge-decisions",
  async (req: NextRequest) => {
    const userId = await getUserIdOrUnavailable()
    if (!userId) {
      return NextResponse.json({ error: "Sign in to view your synced judge decisions." }, { status: 401 })
    }

    const db = await getDBFromContext()
    const rows = await db
      .select({ data: savedJudgeDecisions.data })
      .from(savedJudgeDecisions)
      .where(eq(savedJudgeDecisions.userId, userId))
      .orderBy(asc(savedJudgeDecisions.createdAt))

    const decisions = parseSavedRows(rows)
    return NextResponse.json(decisions, {
      headers: decisions.length === rows.length ? { "X-Account-Id": userId } : undefined,
    })
  },
)
