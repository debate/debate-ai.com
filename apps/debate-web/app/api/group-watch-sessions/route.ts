import { NextRequest, NextResponse } from "next/server";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getSessionOrUnavailable } from "@/lib/auth/session";
import { groupWatchSessions } from "@/lib/database/schema";
import { loadActiveOrganization } from "@/lib/organizations/server";
import { newJoinCode, parseGroupWatchCreateDraft } from "@debate-ai/team-collaboration";
import { groupWatchDb, listVisibleSessions, toSessionView, upsertMember } from "@/lib/group-watch/server";

/**
 * Group lesson / live lecture watch sessions for a signed-in team.
 *
 * GET  — sessions the caller hosts, has joined, or that belong to the active
 *   organization.
 * POST — create a live session (`start: "now"`) or a planned one (`start: "later"`).
 */

function unauthorized() {
  return NextResponse.json({ error: "Sign in to watch with your team." }, { status: 401 });
}

export const GET = withRouteErrors(
  "GET /api/group-watch-sessions",
  async () => {
    const session = await getSessionOrUnavailable();
    if (!session) return unauthorized();
    const db = await groupWatchDb();
    const rows = await listVisibleSessions(db, session.user.id, session.session.activeOrganizationId);
    return NextResponse.json({
      sessions: rows.map((row) => toSessionView(row, session.user.id, true)),
    });
  },
);

export const POST = withRouteErrors(
  "POST /api/group-watch-sessions",
  async (req: NextRequest) => {
    const session = await getSessionOrUnavailable();
    if (!session) return unauthorized();

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const parsed = parseGroupWatchCreateDraft(body);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const db = await groupWatchDb();
    const org = await loadActiveOrganization(db as never, session.user.id, session.session.activeOrganizationId);
    const now = Date.now();
    const id = crypto.randomUUID();
    const live = parsed.draft.start === "now";
    const row = {
      id,
      hostUserId: session.user.id,
      hostName: session.user.name || "Debater",
      organizationId: org?.id ?? null,
      joinCode: newJoinCode(),
      title: parsed.draft.title,
      videoId: parsed.draft.videoId,
      videoTitle: parsed.draft.videoTitle,
      videoKind: parsed.draft.videoKind,
      status: live ? "live" : "scheduled",
      scheduledDate: live ? null : parsed.draft.scheduledDate ?? null,
      scheduledTime: live ? null : parsed.draft.scheduledTime ?? null,
      playing: false,
      positionSeconds: 0,
      playbackUpdatedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(groupWatchSessions).values(row);
    await upsertMember(db, id, session.user.id, row.hostName);
    return NextResponse.json({ session: toSessionView(row, session.user.id, true) }, { status: 201 });
  },
);
