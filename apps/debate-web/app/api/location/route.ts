import { NextResponse } from "next/server";

import {
  VISITOR_LOCATION_MAX_AGE_SECONDS,
  readVisitorLocation,
} from "@debate-ai/webview/lib/location";
import { getVisitorRequestMeta } from "@/lib/database/context";

/**
 * The visitor's coarse, city-level location.
 *
 * Prefers the Worker-boundary snapshot (pristine `request.cf` + trusted IP)
 * so App Router reconstruction cannot lose edge geo. Falls back to reading
 * the inbound request the same way as before when ALS is unset (tests, local).
 *
 * `private` because the body describes one visitor and must not be held in a
 * shared cache; the long `max-age` matches the browser-side cache in
 * `@debate-ai/webview/src/lib/location/client`, so a returning visitor re-uses the answer instead of
 * asking again on every page view.
 */
export async function GET(request: Request) {
  const location = getVisitorRequestMeta()?.location ?? readVisitorLocation(request);
  return NextResponse.json(location, {
    headers: {
      "Cache-Control": `private, max-age=${VISITOR_LOCATION_MAX_AGE_SECONDS}`,
    },
  });
}
