import { NextRequest, NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { getUserId } from "@/lib/auth/session";
import { getStaffAccess } from "@/lib/auth/admin";
import { getEnv } from "@/lib/env";
import { withRouteErrors } from "@/lib/api/route-errors";
import { ensureWallet, getViewer, listLeaders, listMarkets, resolveDueMarkets } from "@/lib/predictions/queries";
import { currentRating } from "@debate-ai/webview/lib/predictions/ratings";
import { seedPresetMarkets } from "@/lib/predictions/presets";
import { parseMarketCurrency, type PredictionBoardResponse, type PredictionTopUpOption } from "@debate-ai/predictions";
import { TOP_UPS } from "@debate-ai/file-market";

/**
 * The prediction-markets board — everything the markets page draws, in one read.
 *
 * GET [?currency=play|usd] — the viewer and their wallet for that currency
 *   (granting the 1000 starting play points on a first visit; real money uses
 *   the shared file-market wallet), every open market and recently settled
 *   ones with the viewer's positions, and the richest wallets. Readable signed
 *   out: the markets are public, only betting needs an account. Guest accounts
 *   get no wallet. Real-money mode also returns the $10 Stripe top-up option.
 *
 * Before reading, settles any market whose result is in (hosted Tabroom
 * rounds and events, and rating markets past their close) — see
 * `resolveDueMarkets` in `lib/predictions/queries.ts`. A failure there is
 * logged and does not stop the board. Then opens any of the site's own
 * markets (each division's top ten, the season's major tournaments and each top-ten team's chance to win them) that
 * aren't open yet — see `lib/predictions/presets.ts` (play money only).
 *
 * Writes go to `./markets` (POST), `./markets/[marketId]/bets` (POST) and
 * `./markets/[marketId]/resolve` (POST); `./sources` lists hosted rounds and
 * events a market can be tied to.
 */

export const GET = withRouteErrors("GET /api/predictions", async (req: NextRequest) => {
  const db = await getDBFromContext();
  const now = Math.floor(Date.now() / 1000);
  const currency = parseMarketCurrency(new URL(req.url).searchParams.get("currency"));

  try {
    const { loadChampionResultsFromDb } = await import("@/lib/predictions/champions");
    await resolveDueMarkets(db, now, currentRating, await loadChampionResultsFromDb(db));
  } catch (error) {
    console.error("Prediction market auto-resolution failed:", error);
  }
  try {
    await seedPresetMarkets(db, now);
  } catch (error) {
    console.error("Opening the preset prediction markets failed:", error);
  }

  const userId = await getUserId();
  const viewer = userId ? await getViewer(db, userId) : null;
  const isStaff = viewer ? (await getStaffAccess()).canEditContent : false;

  const [wallet, markets, leaders] = await Promise.all([
    viewer && !viewer.isAnonymous ? ensureWallet(db, viewer.id, currency) : Promise.resolve(null),
    listMarkets(db, viewer ? { id: viewer.id, isStaff } : null, currency),
    listLeaders(db, currency),
  ]);

  const topUps: PredictionTopUpOption[] =
    currency === "usd"
      ? TOP_UPS.map((option) => ({ id: option.id, amountCents: option.amountCents, label: option.label }))
      : [];

  const body: PredictionBoardResponse = {
    viewer,
    currency,
    wallet,
    topUps,
    topUpsEnabled: currency === "usd" && Boolean(getEnv("STRIPE_WEBHOOK_SECRET")),
    markets,
    leaders,
  };
  return NextResponse.json(body);
});
