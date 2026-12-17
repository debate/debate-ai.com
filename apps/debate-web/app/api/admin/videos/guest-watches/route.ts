import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getCorpusDBFromContext } from "@/lib/database/context";
import {
  DEFAULT_GUEST_WATCH_DAYS,
  ensureGuestWatchTable,
  loadGuestWatchTotals,
  loadGuestWatchesPerDay,
  MAX_GUEST_WATCH_DAYS,
} from "@/lib/videos/guest-watch-store";

/**
 * Admin analytics for signed-out video watching.
 *
 * GET — site-wide guest watch totals (opens, guests, videos, hours) plus a
 * daily series of distinct guest video opens for a lookback window (`?days=`,
 * default 30, max 366). Addresses stay salted hashes only on the row; the
 * chart counts opens by UTC day of `watched_at`.
 */
export async function GET(request: Request) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const daysParam = Number(new URL(request.url).searchParams.get("days"));
  const days = Number.isFinite(daysParam)
    ? Math.min(Math.max(Math.floor(daysParam), 1), MAX_GUEST_WATCH_DAYS)
    : DEFAULT_GUEST_WATCH_DAYS;

  const db = await getCorpusDBFromContext();
  await ensureGuestWatchTable(db);
  const [totals, daily] = await Promise.all([
    loadGuestWatchTotals(db),
    loadGuestWatchesPerDay(db, days),
  ]);

  return NextResponse.json(
    { totals, daily, days },
    { headers: { "Cache-Control": "no-store" } },
  );
}
