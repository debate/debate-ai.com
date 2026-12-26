/**
 * @fileoverview Admin endpoint behind "Cache recent tournaments".
 *
 * `GET` — status: whether a Tabroom login is configured, how many recent
 * tournaments are cached, per-season counts, and last run timestamp/error.
 *
 * `POST { action: "cache", seasons?: string[] }` — caches one or more recent
 * Tabroom seasons' tournaments in SQL (hosted `tourn` table plus the
 * `tabroom_recent_tournaments` cache table). The default is the current
 * season only, newest season first, within one Worker subrequest budget.
 */

import { NextRequest, NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getDBFromContext } from "@/lib/database/context";
import { cacheRecentTournaments, getRecentCacheStatus } from "@/lib/tournaments/tabroom-recent-tournaments";

export const GET = withRouteErrors("GET /api/admin/tabroom-recent-cache", async () => {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json(await getRecentCacheStatus(await getDBFromContext()));
});

export const POST = withRouteErrors("POST /api/admin/tabroom-recent-cache", async (req: NextRequest) => {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as {
    action?: unknown;
    seasons?: unknown;
  } | null;
  const action = body?.action;
  const db = await getDBFromContext();

  if (action === "cache") {
    const seasons = Array.isArray(body?.seasons)
      ? body.seasons.filter((s): s is string => typeof s === "string")
      : undefined;
    return NextResponse.json(await cacheRecentTournaments(db, { seasons }));
  }
  return NextResponse.json(
    { error: 'Provide { action: "cache" }.' },
    { status: 400 },
  );
});
