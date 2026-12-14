import { NextResponse } from "next/server";
import { getDBFromContext } from "@/lib/database/context";
import { getSession } from "@/lib/auth/session";
import { acceptTeammateInvitesForEmail } from "@/lib/onboarding/queries";

/**
 * Accepts pending teammate invites for the signed-in user's email and creates
 * +100 XP grants for each inviter (capped at 10 rewarded invites per inviter).
 *
 * POST → `{ accepted, rewarded }`. Idempotent for already-accepted invites.
 */
export async function POST() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in to accept teammate invites." }, { status: 401 });
  }
  if ((session.user as { isAnonymous?: boolean }).isAnonymous) {
    return NextResponse.json({ error: "Sign in with a real account to accept invites." }, { status: 403 });
  }

  const result = await acceptTeammateInvitesForEmail(await getDBFromContext(), {
    inviteeUserId: session.user.id,
    inviteeEmail: session.user.email,
    inviteeDisplayName: session.user.name,
  });

  return NextResponse.json(result);
}
