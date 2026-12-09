/**
 * @fileoverview Trusted client IP extraction: CF-Connecting-IP wins; XFF
 * fallbacks must not pick Cloudflare anycast / private hops (the NYC colo bug).
 */

import { describe, expect, it } from "vitest";

import {
  getTrustedClientIp,
  isCloudflareIp,
  isLikelyIp,
} from "../../../src/lib/location/client-ip";

describe("isLikelyIp / isCloudflareIp", () => {
  it("accepts IPv4 and IPv6 literals", () => {
    expect(isLikelyIp("203.0.113.1")).toBe(true);
    expect(isLikelyIp("2001:db8::1")).toBe(true);
    expect(isLikelyIp("not-an-ip")).toBe(false);
    expect(isLikelyIp("999.0.0.1")).toBe(false);
  });

  it("recognizes published Cloudflare anycast ranges", () => {
    expect(isCloudflareIp("104.16.1.1")).toBe(true);
    expect(isCloudflareIp("162.158.10.10")).toBe(true);
    expect(isCloudflareIp("2a06:98c0:3600::103")).toBe(true);
    expect(isCloudflareIp("203.0.113.1")).toBe(false);
  });
});

describe("getTrustedClientIp", () => {
  it("prefers CF-Connecting-IP over X-Forwarded-For", () => {
    const request = new Request("https://debate-ai.com/", {
      headers: {
        "cf-connecting-ip": "203.0.113.50",
        "x-forwarded-for": "104.16.1.1, 203.0.113.50",
      },
    });
    expect(getTrustedClientIp(request)).toBe("203.0.113.50");
  });

  it("skips Cloudflare and private hops when falling back to X-Forwarded-For", () => {
    const request = new Request("https://debate-ai.com/", {
      headers: {
        "x-forwarded-for": "104.16.1.1, 10.0.0.5, 198.51.100.20",
      },
    });
    expect(getTrustedClientIp(request)).toBe("198.51.100.20");
  });

  it("returns null when only Cloudflare edge addresses are present", () => {
    const request = new Request("https://debate-ai.com/", {
      headers: {
        "x-forwarded-for": "104.16.1.1, 162.158.10.10",
        "x-real-ip": "172.64.0.1",
      },
    });
    expect(getTrustedClientIp(request)).toBeNull();
  });
});
