import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { isoDay } from "@debate-ai/practice-rounds/src/judge-pool/season-calendar";
import { getDBFromContext } from "@/lib/database/context";
import { getSessionOrUnavailable } from "@/lib/auth/session";
import { withRouteErrors } from "@/lib/api/route-errors";
import { user } from "@/lib/database/schema";
import { ensureTournamentJudgeSignupTables } from "@/lib/tournament-judge-signups/ensure-tables";
import {
  listTournamentJudgeBoard,
  upsertJudgeNeed,
  upsertJudgeSignup,
  withdrawJudgeNeed,
  withdrawJudgeSignup,
} from "@/lib/tournament-judge-signups/store";
import { parseNeedBody, parseSignupBody, parseTournIdParam } from "@/lib/tournament-judge-signups/validation";

/**
 * Tournament-page judge signup board.
 *
 * GET    ?tournId=N — volunteers, paid signups and school need posts. Public;
 *   a signed-in viewer also gets their own rows. No emails.
 * POST   { kind: "signup" | "need", ... } — save the viewer's signup or school post.
 * DELETE ?tournId=N&kind=signup|need — withdraw that row.
 */

const SIGN_IN = "Sign in to sign up to judge.";

async function requireAccount(): Promise<
  | { ok: false; response: NextResponse }
  | { ok: true; db: Awaited<ReturnType<typeof getDBFromContext>>; account: { id: string; name: string; isAnonymous: boolean } }
> {
  const session = await getSessionOrUnavailable();
  if (!session?.user?.id) return { ok: false, response: NextResponse.json({ error: SIGN_IN }, { status: 401 }) };
  const db = await getDBFromContext();
  const [account] = await db
    .select({ id: user.id, name: user.name, isAnonymous: user.isAnonymous })
    .from(user)
    .where(eq(user.id, session.user.id))
    .limit(1);
  if (!account) return { ok: false, response: NextResponse.json({ error: SIGN_IN }, { status: 401 }) };
  if (account.isAnonymous) {
    return { ok: false, response: NextResponse.json({ error: "Create an account to sign up to judge." }, { status: 403 }) };
  }
  return { ok: true, db, account };
}

export const GET = withRouteErrors("GET /api/tournament-judge-signups", async (req: NextRequest) => {
  const tournId = parseTournIdParam(new URL(req.url).searchParams.get("tournId"));
  if (tournId == null) return NextResponse.json({ error: "tournId must be a positive integer." }, { status: 400 });
  const session = await getSessionOrUnavailable();
  const db = await getDBFromContext();
  await ensureTournamentJudgeSignupTables(db);
  const board = await listTournamentJudgeBoard(db, tournId, session?.user.id ?? null);
  return NextResponse.json({ ...board, signedIn: Boolean(session?.user.id) }, { headers: { "Cache-Control": "no-store" } });
});

export const POST = withRouteErrors("POST /api/tournament-judge-signups", async (req: NextRequest) => {
  const auth = await requireAccount();
  if (!auth.ok) return auth.response;
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const kind = (payload as { kind?: unknown } | null)?.kind;
  await ensureTournamentJudgeSignupTables(auth.db);
  if (kind === "need") {
    const parsed = parseNeedBody(payload);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const need = await upsertJudgeNeed(auth.db, parsed.value, auth.account.id);
    return NextResponse.json({ need });
  }
  const parsed = parseSignupBody(payload);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const signup = await upsertJudgeSignup(auth.db, parsed.value, { id: auth.account.id, name: auth.account.name }, isoDay());
  return NextResponse.json({ signup });
});

export const DELETE = withRouteErrors("DELETE /api/tournament-judge-signups", async (req: NextRequest) => {
  const auth = await requireAccount();
  if (!auth.ok) return auth.response;
  const params = new URL(req.url).searchParams;
  const tournId = parseTournIdParam(params.get("tournId"));
  if (tournId == null) return NextResponse.json({ error: "tournId must be a positive integer." }, { status: 400 });
  await ensureTournamentJudgeSignupTables(auth.db);
  if (params.get("kind") === "need") await withdrawJudgeNeed(auth.db, tournId, auth.account.id);
  else await withdrawJudgeSignup(auth.db, tournId, auth.account.id);
  return NextResponse.json({ ok: true });
});
