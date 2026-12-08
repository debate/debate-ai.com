import { NextResponse } from "next/server";
import { getTrustedClientIp } from "@debate-ai/webview/lib/location";
import { withRouteErrors } from "@/lib/api/route-errors";
import { getDBFromContext, getVisitorRequestMeta } from "@/lib/database/context";
import {
  ensureDownloadClickTable,
  hashDownloadClickAddress,
  isDownloadTarget,
  loadDownloadClickCounts,
  recordDownloadClick,
} from "@/lib/downloads/download-click-store";

/**
 * Unique-IP download counters for the six Features / homepage store buttons.
 *
 * - `GET` returns `{ counts, total }` so the UI can show per-button counters.
 * - `POST { target }` inserts at most one `(hashed IP, target)` row and returns
 *   `{ inserted, counts, total }`. Missing client IP skips storage rather than
 *   inventing a visitor identity.
 *
 * IP prefers the Worker-boundary snapshot (`getVisitorRequestMeta`) so a
 * reconstructed App Router Request that lost `CF-Connecting-IP` cannot fall
 * through to an edge hop in `X-Forwarded-For`.
 */
export const GET = withRouteErrors("GET /api/downloads/click", async () => {
  const db = await getDBFromContext();
  await ensureDownloadClickTable(db);
  const { counts, total } = await loadDownloadClickCounts(db);
  return NextResponse.json({ ok: true, counts, total });
});

export const POST = withRouteErrors("POST /api/downloads/click", async (request: Request) => {
  const body = (await request.json().catch(() => null)) as { target?: unknown } | null;
  const target = body?.target;
  if (!isDownloadTarget(target)) {
    return NextResponse.json({ error: "Invalid download target" }, { status: 400 });
  }

  const visitor = getVisitorRequestMeta();
  const ip = visitor?.ip ?? getTrustedClientIp(request);
  const ipHash = await hashDownloadClickAddress(ip);

  const db = await getDBFromContext();
  await ensureDownloadClickTable(db);

  if (!ipHash) {
    const { counts, total } = await loadDownloadClickCounts(db);
    return NextResponse.json({ ok: true, inserted: false, skipped: "no-ip", counts, total });
  }

  const { inserted } = await recordDownloadClick(db, ipHash, target);
  const { counts, total } = await loadDownloadClickCounts(db);
  return NextResponse.json({ ok: true, inserted, counts, total });
});
