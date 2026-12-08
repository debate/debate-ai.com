/**
 * @fileoverview Capture the visitor's IP and coarse geo from the pristine
 * inbound Worker `Request` before vinext rebuilds it for App Router.
 *
 * `new Request()` does not copy `request.cf`. vinext re-attaches it in most
 * paths, but guest-watch analytics previously re-read headers from the
 * reconstructed request — and when `CF-Connecting-IP` was missing, fell through
 * to an edge hop in `X-Forwarded-For` that geolocates to New York. Stamping
 * trusted headers + ALS at the Worker boundary keeps the original edge view.
 *
 * @module lib/http/visitor-request
 */

import {
  TRUSTED_VISITOR_LOCATION_HEADERS,
  getTrustedClientIp,
  readVisitorLocation,
  type VisitorLocation,
} from "@debate-ai/webview/lib/location";

export interface VisitorRequestMeta {
  /** Trusted client address, or null when none is available. */
  ip: string | null;
  /** Coarse place from Cloudflare edge metadata on the pristine request. */
  location: VisitorLocation;
}

type RequestCf = {
  city?: string;
  region?: string;
  country?: string;
  latitude?: string | number;
  longitude?: string | number;
  timezone?: string;
  colo?: string;
  asn?: number;
  httpProtocol?: string;
};

function readCf(request: Request): RequestCf | undefined {
  return (request as Request & { cf?: RequestCf }).cf;
}

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Overwrites `x-debate-visitor-*` from pristine `request.cf` and re-attaches
 * `cf` onto a cloned Request so App Router handlers keep edge geo even when
 * vinext rebuilds headers.
 */
export function stampVisitorLocationHeaders(request: Request): Request {
  const cf = readCf(request);
  const headers = new Headers(request.headers);
  const stamped = TRUSTED_VISITOR_LOCATION_HEADERS;

  const city = text(cf?.city);
  const region = text(cf?.region);
  const country = text(cf?.country)?.toUpperCase() ?? null;
  const latitude = cf?.latitude != null ? String(cf.latitude) : null;
  const longitude = cf?.longitude != null ? String(cf.longitude) : null;
  const timezone = text(cf?.timezone);

  // Always clear first so a client-supplied value cannot survive.
  for (const name of Object.values(stamped)) headers.delete(name);

  if (city) headers.set(stamped.city, city);
  if (region) headers.set(stamped.region, region);
  if (country) headers.set(stamped.country, country);
  if (latitude) headers.set(stamped.latitude, latitude);
  if (longitude) headers.set(stamped.longitude, longitude);
  if (timezone) headers.set(stamped.timezone, timezone);

  // Ensure connecting-IP is present when we already resolved it, so handlers
  // that still read the header directly keep working.
  const ip = getTrustedClientIp(request);
  if (ip && !headers.get("cf-connecting-ip")) {
    headers.set("cf-connecting-ip", ip);
  }

  let cloned: Request;
  try {
    cloned = new Request(request, { headers });
  } catch {
    cloned = new Request(request.url, {
      method: request.method,
      headers,
      body: request.body,
      redirect: request.redirect,
      // @ts-expect-error duplex needed when body is a stream
      duplex: request.body ? "half" : undefined,
    });
  }

  if (cf) {
    Object.defineProperty(cloned, "cf", {
      value: cf,
      enumerable: true,
      configurable: true,
    });
  }

  return cloned;
}

/** Snapshot IP + geo from the pristine Worker request for ALS. */
export function captureVisitorRequestMeta(request: Request): VisitorRequestMeta {
  return {
    ip: getTrustedClientIp(request),
    location: readVisitorLocation(request),
  };
}
