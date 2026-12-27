import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getSessionOrUnavailable } from "@/lib/auth/session";
import { groupWatchSessions } from "@/lib/database/schema";
import { parsePlaybackPatch } from "@debate-ai/team-collaboration";
import { groupWatchDb, loadSession, toSessionView } from "@/lib/group-watch/server";

function unauthorized() {
  return NextResponse.json({ error: "Sign in to watch with your team." }, { status: 401 });
}

export const PATCH = withRouteErrors(
  "PATCH /api/group-watch-sessions/[sessionId]/playback",
  async (req: NextRequest, { params }: { params: Promise<{ sessionId: string }> }) => {
    const session = await getSessionOrUnavailable();
    if (!session) return unauthorized();
    const { sessionId } = await params;
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    const parsed = parsePlaybackPatch(body);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const db = await groupWatchDb();
    const row = await loadSession(db, sessionId);
    if (!row) return NextResponse.json({ error: "That session was not found." }, { status: 404 });
    if (row.hostUserId !== session.user.id) {
      return NextResponse.json({ error: "Only the host can drive playback." }, { status: 403 });
    }
    if (row.status !== "live") {
      return NextResponse.json({ error: "Start the session before playing." }, { status: 409 });
    }
    const now = Date.now();
    await db
      .update(groupWatchSessions)
      .set({
        playing: parsed.playing,
        positionSeconds: parsed.positionSeconds,
        playbackUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(groupWatchSessions.id, sessionId));
    const next = {
      ...row,
      playing: parsed.playing,
      positionSeconds: parsed.positionSeconds,
      playbackUpdatedAt: now,
      updatedAt: now,
    };
    return NextResponse.json({ session: toSessionView(next, session.user.id, true) });
  },
);
