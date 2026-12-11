/**
 * @fileoverview Shared POST `/api/videos/watch-beacon` body handling so the
 * Worker entry can answer the route from the pristine request (ALS visitor
 * already captured) without depending on vinext App Router reconstruction.
 *
 * @module lib/videos/guest-watch-beacon-handler
 */

import { NextResponse } from "next/server";
import type { VisitorRequestMeta } from "@/lib/http/visitor-request";
import { resolveGuestWatchIdentity } from "@/lib/videos/guest-watch-identity";
import {
  addGuestWatchSeconds,
  ensureGuestWatchTable,
  hashGuestWatchAddress,
  MAX_GUEST_WATCH_DELTA_SECONDS,
  recordGuestVideoWatch,
} from "@/lib/videos/guest-watch-store";
import type { getDBFromContext, getCorpusDBFromContext } from "@/lib/database/context";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

/** YouTube video ids are 11 characters — reject anything else. */
export const GUEST_WATCH_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export interface GuestWatchBeaconDeps {
  /** Signed-in user id when any; guests are null. */
  userId: string | null;
  db: Database;
  /** Worker-boundary IP + geo snapshot when available. */
  visitor: VisitorRequestMeta | undefined;
}

/**
 * Parses the beacon JSON and writes one guest open and/or watch-time delta.
 * Signed-in callers and missing IPs are soft no-ops so the client never blocks
 * playback on analytics.
 */
export async function handleGuestWatchBeaconPost(
  request: Request,
  deps: GuestWatchBeaconDeps,
): Promise<Response> {
  if (deps.userId) return NextResponse.json({ ok: true, skipped: "signed-in" });

  const body = (await request.json().catch(() => null)) as {
    videoId?: unknown;
    watchedSeconds?: unknown;
  } | null;
  const videoId = typeof body?.videoId === "string" ? body.videoId.trim() : "";
  if (!GUEST_WATCH_VIDEO_ID_RE.test(videoId)) {
    return NextResponse.json({ error: "Invalid videoId" }, { status: 400 });
  }

  const rawSeconds =
    typeof body?.watchedSeconds === "number"
      ? body.watchedSeconds
      : typeof body?.watchedSeconds === "string"
        ? Number(body.watchedSeconds)
        : 0;
  const watchedSeconds = Number.isFinite(rawSeconds)
    ? Math.max(0, Math.min(Math.floor(rawSeconds), MAX_GUEST_WATCH_DELTA_SECONDS))
    : 0;

  const { ip, location } = resolveGuestWatchIdentity(deps.visitor, request);
  const ipHash = await hashGuestWatchAddress(ip);
  if (!ipHash) return NextResponse.json({ ok: true, skipped: "no-ip" });

  await ensureGuestWatchTable(deps.db);

  if (watchedSeconds > 0) {
    const { inserted, addedSeconds } = await addGuestWatchSeconds(
      deps.db,
      ipHash,
      videoId,
      watchedSeconds,
      location,
    );
    return NextResponse.json({ ok: true, inserted, addedSeconds });
  }

  const { inserted } = await recordGuestVideoWatch(deps.db, ipHash, videoId, location);
  return NextResponse.json({ ok: true, inserted });
}
