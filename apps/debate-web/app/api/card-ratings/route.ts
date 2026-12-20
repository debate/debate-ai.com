import { NextRequest, NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { getUserId } from "@/lib/auth/session";
import { withRouteErrors } from "@/lib/api/route-errors";
import { ensureCardRatingsTables } from "@/lib/card-ratings/ensure-tables";
import { isCardRatingStars } from "@/lib/card-ratings/keys";
import { getCardRatingSummaries, getCardRatingSummary, setCardRating } from "@/lib/card-ratings/queries";

/**
 * Card star ratings (1–3) for the research quote view and the editor hover menu.
 *
 * GET — `?key=` one card, or `?keys=a,b,c` up to 50. Signed-out readers still
 * get aggregates; `viewerStars` is null without a session.
 *
 * PUT — body `{ cardKey, stars }` where `stars` is 1, 2, 3, or null to clear.
 * Requires sign-in. Answers with the settled {@link CardRatingSummary}.
 */

export const GET = withRouteErrors("GET /api/card-ratings", async (req: NextRequest) => {
  const userId = await getUserId();
  const db = await getDBFromContext();
  await ensureCardRatingsTables(db);

  const url = new URL(req.url);
  const keysParam = url.searchParams.get("keys");
  const keyParam = url.searchParams.get("key");

  if (keysParam !== null) {
    const cardKeys = keysParam
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
    const result = await getCardRatingSummaries(db, { cardKeys, userId });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ ratings: result.value });
  }

  if (!keyParam?.trim()) {
    return NextResponse.json({ error: "Pass key= or keys=." }, { status: 400 });
  }

  const result = await getCardRatingSummary(db, { cardKey: keyParam, userId });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json(result.value);
});

export const PUT = withRouteErrors("PUT /api/card-ratings", async (req: NextRequest) => {
  const userId = await getUserId();
  if (!userId) {
    return NextResponse.json({ error: "Sign in to rate cards." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Send a JSON body." }, { status: 400 });
  }

  const cardKey = typeof (body as { cardKey?: unknown })?.cardKey === "string" ? (body as { cardKey: string }).cardKey : "";
  const rawStars = (body as { stars?: unknown })?.stars;
  const stars =
    rawStars === null || rawStars === undefined
      ? null
      : isCardRatingStars(rawStars)
        ? rawStars
        : Number.isFinite(Number(rawStars)) && isCardRatingStars(Number(rawStars))
          ? (Number(rawStars) as 1 | 2 | 3 | 4 | 5)
          : ("invalid" as const);

  if (stars === "invalid") {
    return NextResponse.json({ error: "Rate the card 1, 2, 3, 4, or 5 stars (or null to clear)." }, { status: 400 });
  }

  const db = await getDBFromContext();
  await ensureCardRatingsTables(db);
  const result = await setCardRating(db, { cardKey, userId, stars });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json(result.value);
});
