import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDBFromContext } from "@/lib/database/context";
import { getSessionOrUnavailable, getUserIdOrUnavailable } from "@/lib/auth/session";
import { withRouteErrors } from "@/lib/api/route-errors";
import { user } from "@/lib/database/schema";
import { ensureTournamentRegistrationTables } from "@/lib/tournament-registrations/ensure-tables";
import {
  TournamentRegistrationError,
  getMyRegistration,
  upsertRegistration,
  withdrawRegistration,
} from "@/lib/tournament-registrations/store";
import { parseRegisterBody } from "@/lib/tournament-registrations/validation";

/**
 * Site-side tournament registrations — interest sign-ups on Debate AI for any
 * listed tournament (hosted or Tabroom). Distinct from Tabroom entry registration.
 *
 * GET  ?tournId=N — the viewer's registration for that tournament (401 without a session).
 * POST { tournId, tournName?, tournSource?, school?, note? } — create or update.
 * DELETE ?tournId=N — withdraw the viewer's registration.
 *
 * Requires a real (non-anonymous) account. Contact email/name come from the session.
 * A failed session lookup answers `503 busy`, not 401: the caller may well be signed in.
 */

const SIGN_IN = "Sign in to register for this tournament.";

function parseTournIdParam(raw: string | null): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

export const GET = withRouteErrors("GET /api/tournament-registrations", async (req: NextRequest) => {
  const userId = await getUserIdOrUnavailable();
  if (!userId) return NextResponse.json({ error: SIGN_IN }, { status: 401 });

  const tournId = parseTournIdParam(new URL(req.url).searchParams.get("tournId"));
  if (tournId == null) return NextResponse.json({ error: "tournId must be a positive integer." }, { status: 400 });

  const db = await getDBFromContext();
  await ensureTournamentRegistrationTables(db);
  const registration = await getMyRegistration(db, tournId, userId);
  return NextResponse.json(
    { registered: Boolean(registration), registration },
    { headers: { "Cache-Control": "no-store" } },
  );
});

export const POST = withRouteErrors("POST /api/tournament-registrations", async (req: NextRequest) => {
  const session = await getSessionOrUnavailable();
  if (!session?.user?.id) return NextResponse.json({ error: SIGN_IN }, { status: 401 });

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = parseRegisterBody(payload);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const db = await getDBFromContext();
  await ensureTournamentRegistrationTables(db);

  const [account] = await db
    .select({ id: user.id, name: user.name, email: user.email, isAnonymous: user.isAnonymous })
    .from(user)
    .where(eq(user.id, session.user.id))
    .limit(1);
  if (!account) return NextResponse.json({ error: SIGN_IN }, { status: 401 });
  if (account.isAnonymous) {
    return NextResponse.json({ error: "Create an account to register for tournaments." }, { status: 403 });
  }

  try {
    const registration = await upsertRegistration(db, parsed.value, {
      id: account.id,
      email: account.email,
      name: account.name,
    });
    return NextResponse.json({ registered: true, registration });
  } catch (error) {
    if (error instanceof TournamentRegistrationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
});

export const DELETE = withRouteErrors("DELETE /api/tournament-registrations", async (req: NextRequest) => {
  const userId = await getUserIdOrUnavailable();
  if (!userId) return NextResponse.json({ error: SIGN_IN }, { status: 401 });

  const tournId = parseTournIdParam(new URL(req.url).searchParams.get("tournId"));
  if (tournId == null) return NextResponse.json({ error: "tournId must be a positive integer." }, { status: 400 });

  const db = await getDBFromContext();
  await ensureTournamentRegistrationTables(db);
  const removed = await withdrawRegistration(db, tournId, userId);
  return NextResponse.json({ ok: true, removed });
});
