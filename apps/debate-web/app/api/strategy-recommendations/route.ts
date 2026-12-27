import { NextRequest, NextResponse } from "next/server"
import { parseSavedRows } from "@/lib/api/saved-rows"
import { asc, eq } from "drizzle-orm"
import { getDBFromContext } from "@/lib/database/context"
import { savedStrategyRecommendations } from "@/lib/database/schema"
import { getUserIdOrUnavailable } from "@/lib/auth/session"
import { withRouteErrors } from "@/lib/api/route-errors"

/**
 * Account-linked strategy-recommendation-history sync — the "🧭
 * Scout-to-Strategy Workflow" bullet's "a history log of past strategy
 * recommendations per matchup" follow-up. One `saved_strategy_recommendations`
 * row per built recommendation (many rows can share a `matchupId`), keyed by
 * the caller-generated `StrategyRecommendationRecord.id`. Same account-only
 * shape as `/api/judge-decisions`/`/api/counsel-panel-assessments` — no
 * anonymous/signed-out mode, 401 without a session — since a synced
 * recommendation only exists once explicitly built.
 *
 * GET — every one of the current user's synced strategy recommendations, in
 *   full (`StrategyRecommendationRecord[]`), across every matchup. Like
 *   `/api/judge-decisions`, this returns full records rather than
 *   label-only summaries — a recommendation's payload is small enough that
 *   `useStrategyRecommendations`'s merge and `StrategyPanel`'s history log
 *   can both use this one call directly without a per-recommendation
 *   follow-up fetch.
 *
 *   The `X-Account-Id` header names the account the list belongs to, so the
 *   merge can keep its record of what the account held per account. It is left
 *   out when a stored row couldn't be read: the merge would take the missing
 *   recommendation for one deleted on another device and drop its good local
 *   copy.
 */

export const GET = withRouteErrors(
  "GET /api/strategy-recommendations",
  async (req: NextRequest) => {
    const userId = await getUserIdOrUnavailable()
    if (!userId) {
      return NextResponse.json({ error: "Sign in to view your synced strategy recommendations." }, { status: 401 })
    }

    const db = await getDBFromContext()
    const rows = await db
      .select({ data: savedStrategyRecommendations.data })
      .from(savedStrategyRecommendations)
      .where(eq(savedStrategyRecommendations.userId, userId))
      .orderBy(asc(savedStrategyRecommendations.createdAt))

    const recommendations = parseSavedRows(rows)
    return NextResponse.json(recommendations, {
      headers: recommendations.length === rows.length ? { "X-Account-Id": userId } : undefined,
    })
  },
)
