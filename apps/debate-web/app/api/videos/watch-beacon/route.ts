import { NextResponse } from "next/server";
import { getTrustedClientIp, readVisitorLocation } from "@debate-ai/webview/lib/location";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getUserId } from "@/lib/auth/session";
import { getDBFromContext, getVisitorRequestMeta } from "@/lib/database/context";
import {
  ensureGuestWatchTable,
  hashGuestWatchAddress,
  recordGuestVideoWatch,
} from "@/lib/videos/guest-watch-store";

/** YouTube video ids are 11 characters — reject anything else. */
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * Fire-and-forget beacon from the guest video limit gate when a signed-out
 * visitor opens a new distinct video.
 *
 * POST { videoId } — upserts one `(hashed IP, videoId)` row for admin
 * analytics, plus coarse city/region/country from Cloudflare's request
 * metadata (same source as `/api/location`). Signed-in callers are a no-op
 * (their watches already land in `saved_tool_records` via account sync).
 * Missing client IP skips storage rather than inventing a guest identity.
 *
 * IP and geo prefer the Worker-boundary snapshot (`getVisitorRequestMeta`) so
 * a reconstructed App Router Request that lost `CF-Connecting-IP` / `request.cf`
 * cannot fall through to an edge hop in `X-Forwarded-For` (which geolocates to
 * New York and made almost every guest look like NYC).
 */
export const POST = withRouteErrors("POST /api/videos/watch-beacon", async (request: Request) => {
  const userId = await getUserId().catch(() => null);
  if (userId) return NextResponse.json({ ok: true, skipped: "signed-in" });

  const body = (await request.json().catch(() => null)) as { videoId?: unknown } | null;
  const videoId = typeof body?.videoId === "string" ? body.videoId.trim() : "";
  if (!VIDEO_ID_RE.test(videoId)) {
    return NextResponse.json({ error: "Invalid videoId" }, { status: 400 });
  }

  const visitor = getVisitorRequestMeta();
  const ip = visitor?.ip ?? getTrustedClientIp(request);
  const ipHash = await hashGuestWatchAddress(ip);
  if (!ipHash) return NextResponse.json({ ok: true, skipped: "no-ip" });

  const location = visitor?.location ?? readVisitorLocation(request);

  const db = await getDBFromContext();
  await ensureGuestWatchTable(db);
  const { inserted } = await recordGuestVideoWatch(db, ipHash, videoId, {
    city: location.city,
    region: location.region,
    country: location.country,
  });
  return NextResponse.json({ ok: true, inserted });
});
