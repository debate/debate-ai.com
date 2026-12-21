import { NextRequest, NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { getUserIdOrUnavailable } from "@/lib/auth/session";
import { withRouteErrors } from "@/lib/api/route-errors";
import { ensureReferralTables } from "@/lib/referrals/ensure-tables";
import { claimReferralCode, ReferralActionError } from "@/lib/referrals/queries";

/**
 * POST { code } — attach the signed-in account as the friend of whoever owns
 * that referral code. Idempotent for the same code; 409 if another code was
 * already used. Awards fire later from the Stripe subscription webhook (or
 * immediately when the caller already has an active subscription). 503 busy
 * (with `Retry-After`), claiming nothing, when the session lookup itself fails.
 */
export const POST = withRouteErrors("POST /api/referrals/claim", async (req: NextRequest) => {
  const userId = await getUserIdOrUnavailable();
  if (!userId) return NextResponse.json({ error: "Sign in to use a referral code." }, { status: 401 });

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const code = typeof payload === "object" && payload && "code" in payload ? String((payload as { code: unknown }).code ?? "") : "";
  if (!code.trim()) return NextResponse.json({ error: "A referral code is required." }, { status: 400 });

  const db = await getDBFromContext();
  await ensureReferralTables(db);
  try {
    const claimed = await claimReferralCode(db, userId, code);
    return NextResponse.json(claimed);
  } catch (error) {
    if (error instanceof ReferralActionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
});
