import { NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { getSessionOrUnavailable, getUserIdOrUnavailable } from "@/lib/auth/session";
import { withRouteErrors } from "@/lib/api/route-errors";
import { canSeeTournamentPairings, pairHostedOpenings } from "@/lib/judge-pool/openings";
import { isoDay } from "@debate-ai/practice-rounds/src/judge-pool/season-calendar";

/**
 * Paired judges for one hosted tournament's openings.
 *
 * GET `?tournId=` — the host (owner or admin) sees each event's needed count
 * and the listed judges paired to it. Account-only. A judge who is not free
 * on the tournament dates is not included.
 */

export const GET = withRouteErrors("GET /api/judge-pool/openings", async (request: Request) => {
  if (!(await getUserIdOrUnavailable())) {
    return NextResponse.json({ error: "Sign in to see paired judges." }, { status: 401 });
  }

  const tournId = Number(new URL(request.url).searchParams.get("tournId"));
  if (!Number.isInteger(tournId) || tournId <= 0) {
    return NextResponse.json({ error: "Name the tournament." }, { status: 400 });
  }

  const session = await getSessionOrUnavailable();
  const email = session?.user.email;
  if (!email) {
    return NextResponse.json({ error: "Sign in to see paired judges." }, { status: 401 });
  }

  const db = await getDBFromContext();
  if (!(await canSeeTournamentPairings(db, email, tournId))) {
    return NextResponse.json({ error: "Only this tournament's host can see its paired judges." }, { status: 403 });
  }

  const openings = await pairHostedOpenings(db, isoDay(), tournId);
  return NextResponse.json({
    openings: openings.map((opening) => ({
      eventId: opening.eventId,
      eventAbbr: opening.eventAbbr,
      eventName: opening.eventName,
      judgesNeeded: opening.judgesNeeded,
      remaining: opening.remaining,
      judges: opening.judges,
    })),
  });
});
