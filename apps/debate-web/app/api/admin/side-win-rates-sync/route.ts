/**
 * @fileoverview Admin endpoint behind "Sync Aff/Neg/Elim win rates".
 *
 * `GET` — credentials, job params, current format×season unit progress, and
 * recent finished results.
 *
 * `GET ?format=&season=` — the stored `SeasonSideWinRatesFile` for one unit.
 *
 * `POST { action: "configure", ...params }` — set formats / seasons / top N /
 * source toggles and rebuild the work queue.
 *
 * `POST { action: "batch" }` — one Worker-sized step: list a season's
 * tournaments or scrape the next pending tournament / aggregate rates. The
 * admin panel calls this until the queue finishes or Stop is pressed.
 *
 * `POST { action: "pause" | "resume" | "reset" }` — pause, resume, or reset.
 *
 * @module app/api/admin/side-win-rates-sync/route
 */

import { NextRequest, NextResponse } from "next/server";
import type { HeadToHeadFormat } from "@debate-ai/rankings/src/leaderboard/network/headToHeadSeasons";
import { getAdminAccess } from "@/lib/auth/admin";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getDBFromContext } from "@/lib/database/context";
import {
  configureSideWinRateSync,
  getSideWinRateSyncStatus,
  getSideWinRateUnitResult,
  resetSideWinRateSync,
  runSideWinRateSyncBatch,
  setSideWinRateSyncPaused,
} from "@/lib/rankings/season-side-win-rates-sync";
import type { SideWinRateJobParams } from "@debate-ai/rankings/src/sync/season-side-win-rates-job";

export const GET = withRouteErrors("GET /api/admin/side-win-rates-sync", async (req: NextRequest) => {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const db = await getDBFromContext();
  const format = req.nextUrl.searchParams.get("format");
  const seasonRaw = req.nextUrl.searchParams.get("season");
  if (format && seasonRaw) {
    const season = Number(seasonRaw);
    if (!Number.isInteger(season)) {
      return NextResponse.json({ error: "season must be an integer year." }, { status: 400 });
    }
    const file = await getSideWinRateUnitResult(db, format as HeadToHeadFormat, season);
    if (!file) return NextResponse.json({ error: "No result for that format/season yet." }, { status: 404 });
    return NextResponse.json(file);
  }

  return NextResponse.json(await getSideWinRateSyncStatus(db));
});

export const POST = withRouteErrors("POST /api/admin/side-win-rates-sync", async (req: NextRequest) => {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as
    | (Partial<SideWinRateJobParams> & { action?: unknown; clear?: unknown })
    | null;
  const action = body?.action;
  const db = await getDBFromContext();

  if (action === "configure") {
    try {
      const { action: _a, clear: _c, ...params } = body ?? {};
      return NextResponse.json(await configureSideWinRateSync(db, params));
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 400 });
    }
  }
  if (action === "batch") {
    return NextResponse.json(await runSideWinRateSyncBatch(db));
  }
  if (action === "pause") {
    await setSideWinRateSyncPaused(db, true);
    return NextResponse.json({ paused: true });
  }
  if (action === "resume") {
    await setSideWinRateSyncPaused(db, false);
    return NextResponse.json({ paused: false });
  }
  if (action === "reset") {
    return NextResponse.json(await resetSideWinRateSync(db, { clearResults: body?.clear === true }));
  }
  return NextResponse.json(
    { error: 'Provide { action: "configure" | "batch" | "pause" | "resume" | "reset" }.' },
    { status: 400 },
  );
});
