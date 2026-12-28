import { NextRequest, NextResponse } from "next/server";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getSessionOrUnavailable } from "@/lib/auth/session";
import { authorizeSession, groupWatchDb, listMembers, loadSession, toSessionView } from "@/lib/group-watch/server";

function unauthorized() {
  return NextResponse.json({ error: "Sign in to watch with your team." }, { status: 401 });
}

export const GET = withRouteErrors(
  "GET /api/group-watch-sessions/[sessionId]",
  async (req: NextRequest, { params }: { params: Promise<{ sessionId: string }> }) => {
    const session = await getSessionOrUnavailable();
    if (!session) return unauthorized();
    const { sessionId } = await params;
    const db = await groupWatchDb();
    const row = await loadSession(db, sessionId);
    if (!row) return NextResponse.json({ error: "That session was not found." }, { status: 404 });
    const allowed = await authorizeSession({
      db,
      session: row,
      userId: session.user.id,
      joinCode: req.nextUrl.searchParams.get("code"),
    });
    if (!allowed) return NextResponse.json({ error: "Ask the host for the join code." }, { status: 403 });
    return NextResponse.json({
      session: toSessionView(row, session.user.id, true),
      members: await listMembers(db, sessionId),
    });
  },
);
