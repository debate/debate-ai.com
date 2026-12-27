import { NextRequest, NextResponse } from "next/server";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getSessionOrUnavailable } from "@/lib/auth/session";
import { groupWatchMessages } from "@/lib/database/schema";
import { normalizeGroupWatchMessage } from "@debate-ai/team-collaboration";
import { authorizeSession, groupWatchDb, listMessages, loadSession } from "@/lib/group-watch/server";

function unauthorized() {
  return NextResponse.json({ error: "Sign in to watch with your team." }, { status: 401 });
}

export const GET = withRouteErrors(
  "GET /api/group-watch-sessions/[sessionId]/messages",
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
    return NextResponse.json({ messages: await listMessages(db, sessionId) });
  },
);

export const POST = withRouteErrors(
  "POST /api/group-watch-sessions/[sessionId]/messages",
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
    const payload = body as { body?: unknown; code?: unknown };
    const text = normalizeGroupWatchMessage(payload.body);
    if (!text) return NextResponse.json({ error: "Write a message of up to 2,000 characters." }, { status: 400 });

    const db = await groupWatchDb();
    const row = await loadSession(db, sessionId);
    if (!row) return NextResponse.json({ error: "That session was not found." }, { status: 404 });
    const allowed = await authorizeSession({
      db,
      session: row,
      userId: session.user.id,
      joinCode: typeof payload.code === "string" ? payload.code : req.nextUrl.searchParams.get("code"),
    });
    if (!allowed) return NextResponse.json({ error: "Ask the host for the join code." }, { status: 403 });
    if (row.status === "ended") {
      return NextResponse.json({ error: "This session has ended." }, { status: 409 });
    }

    const createdAt = Date.now();
    const inserted = await db
      .insert(groupWatchMessages)
      .values({
        sessionId,
        userId: session.user.id,
        displayName: session.user.name || "Debater",
        body: text,
        createdAt,
      })
      .returning();
    const message = inserted[0];
    return NextResponse.json(
      {
        message: {
          id: message.id,
          sessionId: message.sessionId,
          userId: message.userId,
          displayName: message.displayName,
          body: message.body,
          createdAt: message.createdAt,
        },
      },
      { status: 201 },
    );
  },
);
