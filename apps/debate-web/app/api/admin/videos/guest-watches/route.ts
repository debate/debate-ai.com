import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getCorpusDBFromContext } from "@/lib/database/context";
import {
  ensureGuestWatchTable,
  loadGuestWatchTotals,
  loadTopGuestsByIp,
  MAX_TOP_GUEST_IPS,
} from "@/lib/videos/guest-watch-store";

/**
 * Admin analytics for signed-out video watching.
 *
 * GET — site-wide guest watch totals (opens, guests, videos, hours) plus a
 * leaderboard of guest IPs ranked by distinct videos watched. Addresses are
 * salted hashes only; city / region / country come from Cloudflare edge
 * metadata captured at beacon time (latest non-null place per guest).
 */
export async function GET(request: Request) {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const limitParam = Number(new URL(request.url).searchParams.get("limit"));
  const limit = Number.isFinite(limitParam) ? limitParam : MAX_TOP_GUEST_IPS;

  const db = await getCorpusDBFromContext();
  await ensureGuestWatchTable(db);
  const [totals, topGuests] = await Promise.all([
    loadGuestWatchTotals(db),
    loadTopGuestsByIp(db, limit),
  ]);

  return NextResponse.json(
    { totals, topGuests },
    { headers: { "Cache-Control": "no-store" } },
  );
}
