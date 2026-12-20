import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import {
  authorizeSession,
  groupWatchDb,
  listMembers,
  loadSession,
  toSessionView,
  upsertMember,
} from "@/lib/group-watch/server";

function unauthorized() {
  return NextResponse.json({ error: "Sign in to watch with your team." }, { status: 401 });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ sessionId: string }> }) {
  const session = await getSession();
  if (!session) return unauthorized();
  const { sessionId } = await params;
  let code: string | undefined;
  try {
    const body = (await req.json()) as { code?: unknown };
    if (typeof body?.code === "string") code = body.code;
  } catch {
    // Empty body is fine when the caller is already allowed.
  }
  const db = await groupWatchDb();
  const row = await loadSession(db, sessionId);
  if (!row) return NextResponse.json({ error: "That session was not found." }, { status: 404 });
  const allowed = await authorizeSession({ db, session: row, userId: session.user.id, joinCode: code });
  if (!allowed) return NextResponse.json({ error: "Ask the host for the join code." }, { status: 403 });
  await upsertMember(db, sessionId, session.user.id, session.user.name || "Debater");
  return NextResponse.json({
    session: toSessionView(row, session.user.id, true),
    members: await listMembers(db, sessionId),
  });
}
