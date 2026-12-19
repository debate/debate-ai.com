/**
 * @fileoverview Worker-boundary visitor stamp: trusted headers from request.cf,
 * and no survival of client-spoofed x-debate-visitor-* values.
 */

import { describe, expect, it } from "vite-plus/test";

import { TRUSTED_VISITOR_LOCATION_HEADERS, readVisitorLocation } from "@debate-ai/webview/lib/location";
import { captureVisitorRequestMeta, stampVisitorLocationHeaders } from "@/lib/http/visitor-request";

function requestWithCf(
  cf: Record<string, unknown>,
  headers: Record<string, string> = {},
): Request {
  const request = new Request("https://debate-ai.com/api/location", { headers });
  Object.defineProperty(request, "cf", { value: cf, enumerable: true, configurable: true });
  return request;
}

describe("stampVisitorLocationHeaders", () => {
  it("copies pristine cf geo onto trusted headers and drops client spoofs", () => {
    const stamped = stampVisitorLocationHeaders(
      requestWithCf(
        {
          colo: "DFW",
          city: "Austin",
          region: "Texas",
          country: "US",
          latitude: "30.26715",
          longitude: "-97.74306",
          timezone: "America/Chicago",
        },
        {
          [TRUSTED_VISITOR_LOCATION_HEADERS.city]: "New York City",
          [TRUSTED_VISITOR_LOCATION_HEADERS.region]: "New York",
          "cf-connecting-ip": "203.0.113.9",
        },
      ),
    );

    expect(stamped.headers.get(TRUSTED_VISITOR_LOCATION_HEADERS.city)).toBe("Austin");
    expect(stamped.headers.get(TRUSTED_VISITOR_LOCATION_HEADERS.region)).toBe("Texas");
    expect(readVisitorLocation(stamped)).toMatchObject({
      city: "Austin",
      region: "Texas",
      country: "US",
    });
    expect(captureVisitorRequestMeta(stamped).ip).toBe("203.0.113.9");
  });

  it("clears trusted headers when cf has no city so a spoof cannot stick", () => {
    const stamped = stampVisitorLocationHeaders(
      requestWithCf(
        { colo: "EWR", country: "US" },
        { [TRUSTED_VISITOR_LOCATION_HEADERS.city]: "New York City" },
      ),
    );
    expect(stamped.headers.get(TRUSTED_VISITOR_LOCATION_HEADERS.city)).toBeNull();
    expect(readVisitorLocation(stamped).city).toBeNull();
  });
});
