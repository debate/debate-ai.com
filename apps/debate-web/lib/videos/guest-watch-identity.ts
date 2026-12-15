/**
 * @fileoverview Resolve the guest watch beacon's salted identity and coarse
 * place from the Worker-boundary visitor snapshot (preferred) or the inbound
 * Request.
 *
 * App Router reconstruction can drop `CF-Connecting-IP` / `request.cf` and leave
 * only a Cloudflare anycast hop in `X-Forwarded-For`. Those hops geolocate to
 * colo cities — commonly New York — which is what made the admin card look like
 * every guest was in NYC. Without an ALS snapshot we refuse CF-range addresses
 * entirely; with a snapshot we still omit place names for CF-range IPs (WARP
 * exits share the same misleading colo geo).
 *
 * @module lib/videos/guest-watch-identity
 */

import {
  getTrustedClientIp,
  isCloudflareIp,
  normalizeClientIp,
  readVisitorLocation,
  type VisitorLocation,
} from "@debate-ai/webview/lib/location";
import type { VisitorRequestMeta } from "@/lib/http/visitor-request";
import type { GuestWatchLocation } from "@/lib/videos/guest-watch-store";

const EMPTY_LOCATION: GuestWatchLocation = {
  city: null,
  region: null,
  country: null,
};

function asGuestLocation(location: VisitorLocation | GuestWatchLocation): GuestWatchLocation {
  return {
    city: location.city ?? null,
    region: location.region ?? null,
    country: location.country ?? null,
  };
}

/**
 * Prefer the Worker ALS snapshot, then proxy headers the app already trusts
 * (`CF-Connecting-IP`, then True-Client-IP / X-Real-IP / XFF). Always normalize
 * so IPv4-mapped / cased IPv6 variants hash to one guest.
 */
function resolveGuestIp(
  visitor: VisitorRequestMeta | undefined,
  request: Request,
): string | null {
  const raw = visitor?.ip ?? getTrustedClientIp(request);
  if (!raw) return null;
  // getTrustedClientIp already normalizes; ALS may still carry a legacy raw
  // value, so normalize again before hashing.
  return normalizeClientIp(raw);
}

export interface GuestWatchIdentity {
  /** Trusted client address, or null when nothing safe to hash. */
  ip: string | null;
  /** Coarse place; empty when the IP is Cloudflare anycast / WARP exit. */
  location: GuestWatchLocation;
}

/**
 * Picks the IP + city for one guest-watch beacon write.
 *
 * @param visitor - ALS snapshot from the pristine Worker request, when any
 * @param request - App Router (or Worker) request used as fallback
 */
export function resolveGuestWatchIdentity(
  visitor: VisitorRequestMeta | undefined,
  request: Request,
): GuestWatchIdentity {
  const fromWorkerSnapshot = Boolean(visitor);
  const ip = resolveGuestIp(visitor, request);

  // Reconstructed requests that only expose a CF anycast connecting-IP are the
  // colo-hop failure mode — do not invent a guest from that address.
  if (ip && isCloudflareIp(ip) && !fromWorkerSnapshot) {
    return { ip: null, location: EMPTY_LOCATION };
  }

  if (!ip) return { ip: null, location: EMPTY_LOCATION };

  // WARP / anycast exits still identify a guest, but their CF city is the colo
  // (often New York), not the visitor — keep the hash, drop the place.
  if (isCloudflareIp(ip)) {
    return { ip, location: EMPTY_LOCATION };
  }

  const location = asGuestLocation(visitor?.location ?? readVisitorLocation(request));
  return { ip, location };
}
