/**
 * @fileoverview Admin endpoint behind "Infer debater class years" (HS and
 * college; Freshman / Sophomore / Junior / Senior).
 *
 * `GET` — job params and format×season unit progress.
 *
 * `POST { action: "configure", formats?, seasons? }` — set formats / seasons
 * and rebuild the work queue.
 *
 * `POST { action: "batch" }` — scan one Extinction format×season into
 * appearance rows, or finalize guesses once every unit is done.
 *
 * `POST { action: "pause" | "resume" | "reset" }` — pause, resume, or reset.
 *
 * @module app/api/admin/hs-class-year-sync/route
 */

import { NextRequest, NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getDBFromContext } from "@/lib/database/context";
import {
  configureHsClassYearSync,
  getHsClassYearSyncStatus,
  resetHsClassYearSync,
  runHsClassYearSyncBatch,
  setHsClassYearSyncPaused,
  type HsClassYearJobParams,
} from "@/lib/rankings/hs-class-year-sync";

export const GET = withRouteErrors("GET /api/admin/hs-class-year-sync", async () => {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const db = await getDBFromContext();
  return NextResponse.json(await getHsClassYearSyncStatus(db));
});

export const POST = withRouteErrors("POST /api/admin/hs-class-year-sync", async (req: NextRequest) => {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as
    | (Partial<HsClassYearJobParams> & { action?: unknown; clear?: unknown })
    | null;
  const action = body?.action;
  const db = await getDBFromContext();

  if (action === "configure") {
    try {
      const { action: _a, clear: _c, ...params } = body ?? {};
      return NextResponse.json(await configureHsClassYearSync(db, params));
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 400 });
    }
  }
  if (action === "batch") {
    return NextResponse.json(await runHsClassYearSyncBatch(db));
  }
  if (action === "pause") {
    await setHsClassYearSyncPaused(db, true);
    return NextResponse.json({ paused: true });
  }
  if (action === "resume") {
    await setHsClassYearSyncPaused(db, false);
    return NextResponse.json({ paused: false });
  }
  if (action === "reset") {
    return NextResponse.json(await resetHsClassYearSync(db, { clearResults: body?.clear === true }));
  }
  return NextResponse.json(
    { error: 'Provide { action: "configure" | "batch" | "pause" | "resume" | "reset" }.' },
    { status: 400 },
  );
});
