import { NextResponse } from "next/server";
import { getSessionOrUnavailable } from "@/lib/auth/session";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getDBFromContext } from "@/lib/database/context";
import {
  clearUserTabroomLogin,
  saveAndSignInUserTabroom,
  signInUserTabroom,
  userTabroomLoginStatus,
} from "@/lib/user-tabroom-login";

/**
 * Settings → Debate Account → Tabroom login: the signed-in user's Tabroom
 * email and password for ballot control/submit. Passwords and session tokens
 * are stored encrypted and never sent back; responses carry only
 * `UserTabroomLoginStatus` (email + configured/connected flags).
 *
 * GET                                    — `{ status }`.
 * POST { email, password }               — saves the login and signs in now.
 * POST { action: "signin" }              — signs in again with the saved login.
 * DELETE                                 — forgets the login.
 *
 * A failed session lookup answers `503 busy` (try again), not 401, and saves,
 * signs in with or forgets nothing; only a real sign-out answers 401.
 */

const MAX_FIELD = 320;
const noStore = { "Cache-Control": "no-store" };

export const GET = withRouteErrors("GET /api/settings/tabroom", async () => {
  const session = await getSessionOrUnavailable();
  if (!session) return NextResponse.json({ error: "Sign in to load your Tabroom login." }, { status: 401 });
  const db = await getDBFromContext();
  return NextResponse.json({ status: await userTabroomLoginStatus(db, session.user.id) }, { headers: noStore });
});

export const POST = withRouteErrors("POST /api/settings/tabroom", async (request: Request) => {
  const session = await getSessionOrUnavailable();
  if (!session) return NextResponse.json({ error: "Sign in to save your Tabroom login." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const db = await getDBFromContext();
  const userId = session.user.id;

  if (body?.action === "signin") {
    const { status, error } = await signInUserTabroom(db, userId);
    return NextResponse.json({ ok: !error, error, status }, { status: error ? 502 : 200, headers: noStore });
  }

  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !password) {
    return NextResponse.json({ error: "Enter your Tabroom email and password." }, { status: 400 });
  }
  if (!email.includes("@") || email.length > MAX_FIELD || password.length > MAX_FIELD) {
    return NextResponse.json({ error: "That email or password is not valid." }, { status: 400 });
  }

  const { status, error } = await saveAndSignInUserTabroom(db, userId, { email, password });
  return NextResponse.json({ ok: !error, error, status }, { status: error ? 502 : 200, headers: noStore });
});

export const DELETE = withRouteErrors("DELETE /api/settings/tabroom", async () => {
  const session = await getSessionOrUnavailable();
  if (!session) return NextResponse.json({ error: "Sign in to remove your Tabroom login." }, { status: 401 });
  const db = await getDBFromContext();
  return NextResponse.json({ ok: true, status: await clearUserTabroomLogin(db, session.user.id) }, { headers: noStore });
});
