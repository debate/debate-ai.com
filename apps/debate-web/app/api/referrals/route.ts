import { NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { getUserIdOrUnavailable } from "@/lib/auth/session";
import { withRouteErrors } from "@/lib/api/route-errors";
import { ensureReferralTables } from "@/lib/referrals/ensure-tables";
import { getReferralSummary, ReferralActionError } from "@/lib/referrals/queries";

/**
 * Referral program — Give $5, Get $5.
 *
 * GET — the signed-in user's shareable link, earned credits, and pending /
 *   rewarded friend counts. 401 without a real (non-guest) account; 503 busy
 *   (with `Retry-After`) when the session lookup itself fails.
 */
export const GET = withRouteErrors("GET /api/referrals", async () => {
  const userId = await getUserIdOrUnavailable();
  if (!userId) return NextResponse.json({ error: "Sign in to view your referral link." }, { status: 401 });

  const db = await getDBFromContext();
  await ensureReferralTables(db);
  try {
    const summary = await getReferralSummary(db, userId);
    return NextResponse.json(summary, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ReferralActionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
});
