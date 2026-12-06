/**
 * @fileoverview Pending Debater Level XP grants for wiki-synced team partners.
 *
 * GET — unclaimed grants matching the signed-in user's display name.
 * POST `{ grantIds: string[] }` — claim those grants (marks claimed; the
 *   client records Debater Level XP locally and shows the +XP toast).
 *
 * @module app/api/debater-level/grants/route
 */
import { NextResponse } from "next/server";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getSession } from "@/lib/auth/session";
import { getDBFromContext } from "@/lib/database/context";
import { claimDebaterXpGrants, listClaimableDebaterXpGrants } from "@/lib/debater-level/grants";
import { ensureDebaterXpGrantTables } from "@/lib/debater-level/ensure-tables";

export const GET = withRouteErrors("GET /api/debater-level/grants", async () => {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in to claim Debater Level XP." }, { status: 401 });
  }
  const db = await getDBFromContext();
  await ensureDebaterXpGrantTables(db);
  const grants = await listClaimableDebaterXpGrants(db, session.user.name ?? "");
  return NextResponse.json({ grants }, { headers: { "Cache-Control": "no-store" } });
});

export const POST = withRouteErrors("POST /api/debater-level/grants", async (request: Request) => {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in to claim Debater Level XP." }, { status: 401 });
  }

  let body: { grantIds?: unknown } = {};
  try {
    body = (await request.json()) as { grantIds?: unknown };
  } catch {
    return NextResponse.json({ error: "Expected a JSON body." }, { status: 400 });
  }
  const grantIds = Array.isArray(body.grantIds)
    ? body.grantIds.filter((id): id is string => typeof id === "string")
    : [];
  if (grantIds.length === 0) {
    return NextResponse.json({ error: "Give grantIds to claim." }, { status: 400 });
  }

  const db = await getDBFromContext();
  const claimed = await claimDebaterXpGrants(db, session.user.id, session.user.name ?? "", grantIds);
  return NextResponse.json({ claimed }, { headers: { "Cache-Control": "no-store" } });
});
