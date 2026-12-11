import { withRouteErrors } from "@/lib/api/route-errors";
import { getUserId } from "@/lib/auth/session";
import { getCorpusDBFromContext, getVisitorRequestMeta } from "@/lib/database/context";
import { handleGuestWatchBeaconPost } from "@/lib/videos/guest-watch-beacon-handler";

/**
 * Fire-and-forget beacon from the guest video limit gate (distinct video open)
 * and from Amplitude watch-progress (watch-time deltas) for signed-out visitors.
 *
 * POST { videoId, watchedSeconds? } — upserts one `(hashed IP, videoId)` row for
 * admin analytics, plus coarse city/region/country from Cloudflare's request
 * metadata (same source as `/api/location`). Optional `watchedSeconds` (capped)
 * accumulates hours watched. Signed-in callers are a no-op (their watches
 * already land in `saved_tool_records` via account sync). Missing client IP
 * skips storage rather than inventing a guest identity.
 *
 * IP and geo prefer the Worker-boundary snapshot (`getVisitorRequestMeta`) so
 * a reconstructed App Router Request that lost `CF-Connecting-IP` / `request.cf`
 * cannot fall through to an edge hop in `X-Forwarded-For` (which geolocates to
 * New York and made almost every guest look like NYC). The Worker also answers
 * this path in-process before vinext when possible — see `worker/index.ts`.
 */
export const POST = withRouteErrors("POST /api/videos/watch-beacon", async (request: Request) => {
  const userId = await getUserId().catch(() => null);
  const db = await getCorpusDBFromContext();
  return handleGuestWatchBeaconPost(request, {
    userId,
    db,
    visitor: getVisitorRequestMeta(),
  });
});
