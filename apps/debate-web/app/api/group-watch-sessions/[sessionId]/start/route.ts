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
  "POST /api/group-watch-sessions/[sessionId]/start",
  async (_req: Request, { params }: { params: Promise<{ sessionId: string }> }) => {
    const session = await getSessionOrUnavailable();
    if (!session) return unauthorized();
    const { sessionId } = await params;
    const db = await groupWatchDb();
    const row = await loadSession(db, sessionId);
    if (!row) return NextResponse.json({ error: "That session was not found." }, { status: 404 });
    if (row.hostUserId !== session.user.id) {
      return NextResponse.json({ error: "Only the host can start this session." }, { status: 403 });
    }
    if (row.status === "ended") {
      return NextResponse.json({ error: "This session has ended." }, { status: 409 });
    }
    const now = Date.now();
    await db
      .update(groupWatchSessions)
      .set({ status: "live", updatedAt: now, playbackUpdatedAt: now })
      .where(eq(groupWatchSessions.id, sessionId));
    const next = { ...row, status: "live", updatedAt: now, playbackUpdatedAt: now };
    return NextResponse.json({ session: toSessionView(next, session.user.id, true) });
  },
);
