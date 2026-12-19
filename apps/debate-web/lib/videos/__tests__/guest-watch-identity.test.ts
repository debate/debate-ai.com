/**
 * @fileoverview Guest watch identity: ALS wins; CF anycast without ALS is
 * refused; CF-range IPs from ALS keep a hash but drop colo cities; IPs are
 * normalized so dual-stack variants share one guest hash.
 */

import { describe, expect, it } from "vite-plus/test";

import { resolveGuestWatchIdentity } from "@/lib/videos/guest-watch-identity";

describe("resolveGuestWatchIdentity", () => {
  it("uses the Worker snapshot IP and city when present", () => {
    const request = new Request("https://debate-ai.com/api/videos/watch-beacon", {
      headers: { "cf-connecting-ip": "104.16.1.1", "x-forwarded-for": "104.16.1.1" },
    });
    const resolved = resolveGuestWatchIdentity(
      {
        ip: "203.0.113.9",
        location: {
          city: "Austin",
          region: "Texas",
          country: "US",
          latitude: null,
          longitude: null,
          timezone: null,
        },
      },
      request,
    );
    expect(resolved).toEqual({
      ip: "203.0.113.9",
      location: { city: "Austin", region: "Texas", country: "US" },
    });
  });

  it("normalizes ALS IPv4-mapped and cased IPv6 before hashing", () => {
    expect(
      resolveGuestWatchIdentity(
        {
          ip: "::ffff:203.0.113.9",
          location: {
            city: "Austin",
            region: "Texas",
            country: "US",
            latitude: null,
            longitude: null,
            timezone: null,
          },
        },
        new Request("https://debate-ai.com/api/videos/watch-beacon"),
      ),
    ).toEqual({
      ip: "203.0.113.9",
      location: { city: "Austin", region: "Texas", country: "US" },
    });

    expect(
      resolveGuestWatchIdentity(
        {
          ip: "2001:DB8::ABCD",
          location: {
            city: "Austin",
            region: "Texas",
            country: "US",
            latitude: null,
            longitude: null,
            timezone: null,
          },
        },
        new Request("https://debate-ai.com/api/videos/watch-beacon"),
      ).ip,
    ).toBe("2001:db8::abcd");
  });

  it("refuses a Cloudflare connecting-IP when ALS is missing", () => {
    const request = new Request("https://debate-ai.com/api/videos/watch-beacon", {
      headers: {
        "cf-connecting-ip": "104.16.1.1",
        "x-debate-visitor-city": "New York City",
      },
    });
    expect(resolveGuestWatchIdentity(undefined, request)).toEqual({
      ip: null,
      location: { city: null, region: null, country: null },
    });
  });

  it("hashes a CF-range ALS IP but clears colo geo", () => {
    const request = new Request("https://debate-ai.com/api/videos/watch-beacon");
    const resolved = resolveGuestWatchIdentity(
      {
        ip: "162.158.10.10",
        location: {
          city: "New York City",
          region: "New York",
          country: "US",
          latitude: null,
          longitude: null,
          timezone: null,
        },
      },
      request,
    );
    expect(resolved).toEqual({
      ip: "162.158.10.10",
      location: { city: null, region: null, country: null },
    });
  });

  it("falls back to normalized CF-Connecting-IP when ALS has no IP", () => {
    const request = new Request("https://debate-ai.com/api/videos/watch-beacon", {
      headers: { "cf-connecting-ip": "::ffff:198.51.100.20" },
    });
    expect(
      resolveGuestWatchIdentity(
        {
          ip: null,
          location: {
            city: "Denver",
            region: "Colorado",
            country: "US",
            latitude: null,
            longitude: null,
            timezone: null,
          },
        },
        request,
      ),
    ).toEqual({
      ip: "198.51.100.20",
      location: { city: "Denver", region: "Colorado", country: "US" },
    });
  });
});
