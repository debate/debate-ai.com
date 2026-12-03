import { NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { getUserId } from "@/lib/auth/session";
import { withRouteErrors } from "@/lib/api/route-errors";
import { ensureReferralTables } from "@/lib/referrals/ensure-tables";
import { getReferralSummary, ReferralActionError } from "@/lib/referrals/queries";

/**
 * Referral program — Give $10, Get $10.
 *
 * GET — the signed-in user's shareable link, earned credits, and pending /
 *   rewarded friend counts. 401 without a real (non-guest) account.
 */
export const GET = withRouteErrors("GET /api/referrals", async () => {
  const userId = await getUserId();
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
