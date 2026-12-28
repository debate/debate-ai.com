import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getSessionOrUnavailable } from "@/lib/auth/session";
import { groupWatchSessions } from "@/lib/database/schema";
import { groupWatchDb, loadSession, toSessionView } from "@/lib/group-watch/server";

function unauthorized() {
  return NextResponse.json({ error: "Sign in to watch with your team." }, { status: 401 });
}

export const POST = withRouteErrors(
  "POST /api/group-watch-sessions/[sessionId]/end",
  async (_req: Request, { params }: { params: Promise<{ sessionId: string }> }) => {
    const session = await getSessionOrUnavailable();
    if (!session) return unauthorized();
    const { sessionId } = await params;
    const db = await groupWatchDb();
    const row = await loadSession(db, sessionId);
    if (!row) return NextResponse.json({ error: "That session was not found." }, { status: 404 });
    if (row.hostUserId !== session.user.id) {
      return NextResponse.json({ error: "Only the host can end this session." }, { status: 403 });
    }
    const now = Date.now();
    await db
      .update(groupWatchSessions)
      .set({ status: "ended", playing: false, updatedAt: now, playbackUpdatedAt: now })
      .where(eq(groupWatchSessions.id, sessionId));
    const next = { ...row, status: "ended", playing: false, updatedAt: now, playbackUpdatedAt: now };
    return NextResponse.json({ session: toSessionView(next, session.user.id, true) });
  },
);
