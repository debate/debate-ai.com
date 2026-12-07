/**
 * @fileoverview Admin endpoint behind "Scrape Tabroom history".
 *
 * `GET` — credentials, walk progress (season cursor, pending tournaments,
 * seasons done), and whether the run is paused.
 *
 * `POST { action: "batch" }` — one Worker-sized step: list the current season's
 * tournaments with published results, or scrape the next pending tournament's
 * invite / rounds / result sets / round results into SQL. The admin panel
 * calls this until the walk finishes or Stop is pressed.
 *
 * `POST { action: "pause" | "resume" }` — pause or resume the walk.
 *
 * `POST { action: "reset", clear?: boolean }` — move the cursor back to the
 * newest season; with `clear: true`, drop cached payloads and tournament rows
 * so the walk starts fresh.
 *
 * @module app/api/admin/tabroom-historical-scrape/route
 */

import { NextRequest, NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getDBFromContext } from "@/lib/database/context";
import {
  getHistoricalScrapeStatus,
  resetHistoricalScrape,
  runHistoricalScrapeBatch,
  setHistoricalScrapePaused,
} from "@/lib/tournaments/tabroom-historical-scrape";

export const GET = withRouteErrors("GET /api/admin/tabroom-historical-scrape", async () => {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json(await getHistoricalScrapeStatus(await getDBFromContext()));
});

export const POST = withRouteErrors("POST /api/admin/tabroom-historical-scrape", async (req: NextRequest) => {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as {
    action?: unknown;
    clear?: unknown;
  } | null;
  const action = body?.action;
  const db = await getDBFromContext();

  if (action === "batch") {
    return NextResponse.json(await runHistoricalScrapeBatch(db));
  }
  if (action === "pause") {
    await setHistoricalScrapePaused(db, true);
    return NextResponse.json({ paused: true });
  }
  if (action === "resume") {
    await setHistoricalScrapePaused(db, false);
    return NextResponse.json({ paused: false });
  }
  if (action === "reset") {
    await resetHistoricalScrape(db, { clearProgress: body?.clear === true });
    return NextResponse.json(await getHistoricalScrapeStatus(db));
  }
  return NextResponse.json(
    { error: 'Provide { action: "batch" | "pause" | "resume" | "reset" }.' },
    { status: 400 },
  );
});
