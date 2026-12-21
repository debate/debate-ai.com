/**
 * @fileoverview Shared per-IP D1 request limit: Cloudflare connecting IP only,
 * 429 + Retry-After, independent budgets, and paths that never query D1.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  D1_IP_BURST_LIMIT,
  D1_IP_BURST_PERIOD_SECONDS,
  D1_IP_SUSTAINED_LIMIT,
  D1_IP_SUSTAINED_PERIOD_SECONDS,
  d1RateLimitClientIp,
  enforceD1IpRateLimit,
  requestHitsD1RateLimit,
  resetD1IpRateLimitForTests,
  type D1IpRateLimiter,
} from "@/lib/http/d1-ip-rate-limit";

afterEach(() => {
  resetD1IpRateLimitForTests();
});

function request(
  path: string,
  headers: Record<string, string> = {},
  method = "GET",
): Request {
  return new Request(`https://debate-ai.com${path}`, { method, headers });
}

function connecting(ip: string, extra: Record<string, string> = {}): Record<string, string> {
  return { "cf-connecting-ip": ip, ...extra };
}

async function hit(
  path: string,
  ip: string,
  env?: Parameters<typeof enforceD1IpRateLimit>[1],
  extraHeaders: Record<string, string> = {},
) {
  return enforceD1IpRateLimit(request(path, connecting(ip, extraHeaders)), env ?? {});
}

describe("d1RateLimitClientIp", () => {
  it("uses Cloudflare's connecting IP and ignores a spoofed forwarded header", () => {
    const req = request("/api/search", {
      "cf-connecting-ip": "203.0.113.10",
      "x-forwarded-for": "198.51.100.1",
      "x-real-ip": "198.51.100.2",
    });
    expect(d1RateLimitClientIp(req)).toBe("203.0.113.10");
  });

  it("normalizes IPv4-mapped addresses and returns null without a connecting IP", () => {
    expect(d1RateLimitClientIp(request("/", { "cf-connecting-ip": "::ffff:198.51.100.20" }))).toBe(
      "198.51.100.20",
    );
    expect(
      d1RateLimitClientIp(
        request("/", { "x-forwarded-for": "203.0.113.9", "x-real-ip": "203.0.113.9" }),
      ),
    ).toBeNull();
  });
});

describe("requestHitsD1RateLimit", () => {
  it("covers API routes and page loads, and skips paths that do not query D1", () => {
    expect(requestHitsD1RateLimit(request("/api/search"))).toBe(true);
    expect(requestHitsD1RateLimit(request("/research/cards"))).toBe(true);
    expect(requestHitsD1RateLimit(request("/source/nytimes"))).toBe(true);
    expect(requestHitsD1RateLimit(request("/_vinext/image"))).toBe(false);
    expect(requestHitsD1RateLimit(request("/api/stripe/webhook", {}, "POST"))).toBe(false);
    expect(requestHitsD1RateLimit(request("/health"))).toBe(false);
    expect(requestHitsD1RateLimit(request("/robots.txt"))).toBe(false);
  });
});

describe("enforceD1IpRateLimit", () => {
  it("lets a burst under the limit through", async () => {
    for (let i = 0; i < D1_IP_BURST_LIMIT; i++) {
      expect(await hit("/api/search", "203.0.113.10")).toBeNull();
    }
  });

  it("returns 302 redirect to referer once one IP exceeds the burst window", async () => {
    for (let i = 0; i < D1_IP_BURST_LIMIT; i++) {
      expect(await hit("/research/cards", "203.0.113.10")).toBeNull();
    }
    const limited = await hit("/api/videos", "203.0.113.10");
    expect(limited).not.toBeNull();
    expect(limited!.status).toBe(302);
    expect(limited!.headers.get("Location")).toBe("/");
  });

  it("does not share a budget across IP addresses", async () => {
    for (let i = 0; i < D1_IP_BURST_LIMIT; i++) {
      expect(await hit("/api/search", "203.0.113.10")).toBeNull();
    }
    expect(await hit("/api/search", "203.0.113.10")).not.toBeNull();
    expect(await hit("/api/search", "198.51.100.20")).toBeNull();
  });

  it("counts API routes and page loads against the same IP budget", async () => {
    for (let i = 0; i < D1_IP_BURST_LIMIT - 1; i++) {
      expect(await hit("/api/search", "203.0.113.10")).toBeNull();
    }
    expect(await hit("/videos", "203.0.113.10")).toBeNull();
    const limited = await hit("/api/rankings", "203.0.113.10");
    expect(limited?.status).toBe(302);
  });

  it("keys only on CF-Connecting-IP when a client also sends X-Forwarded-For", async () => {
    for (let i = 0; i < D1_IP_BURST_LIMIT; i++) {
      expect(
        await hit("/api/search", "203.0.113.10", {}, { "x-forwarded-for": `198.51.100.${i}` }),
      ).toBeNull();
    }
    const limited = await hit("/api/search", "203.0.113.10", {}, { "x-forwarded-for": "192.0.2.1" });
    expect(limited?.status).toBe(302);
    expect(limited?.headers.get("Location")).toBe("/");
  });

  it("leaves a request with no connecting IP unlimited rather than trusting X-Forwarded-For", async () => {
    for (let i = 0; i < D1_IP_BURST_LIMIT + 5; i++) {
      const res = await enforceD1IpRateLimit(
        request("/api/search", { "x-forwarded-for": "203.0.113.10" }),
        {},
      );
      expect(res).toBeNull();
    }
  });

  it("does not spend the budget on exempt paths", async () => {
    for (let i = 0; i < D1_IP_BURST_LIMIT + 3; i++) {
      expect(await hit("/api/stripe/webhook", "203.0.113.10")).toBeNull();
      expect(await hit("/_vinext/image", "203.0.113.10")).toBeNull();
    }
    expect(await hit("/api/search", "203.0.113.10")).toBeNull();
  });

  it("redirects to the referer instead of showing an error page", async () => {
    for (let i = 0; i < D1_IP_BURST_LIMIT; i++) {
      expect(await hit("/research/cards", "203.0.113.10")).toBeNull();
    }
    const page = await enforceD1IpRateLimit(
      request("/research/cards", connecting("203.0.113.10", { accept: "text/html", referer: "https://debate-ai.com/videos" })),
      {},
    );
    expect(page?.status).toBe(302);
    expect(page?.headers.get("Location")).toBe("https://debate-ai.com/videos");

    resetD1IpRateLimitForTests();
    for (let i = 0; i < D1_IP_BURST_LIMIT; i++) {
      expect(await hit("/api/search", "203.0.113.11")).toBeNull();
    }
    const api = await enforceD1IpRateLimit(
      request("/api/search", connecting("203.0.113.11", { referer: "https://debate-ai.com/research" })),
      {},
    );
    expect(api?.status).toBe(302);
    expect(api?.headers.get("Location")).toBe("https://debate-ai.com/research");
  });

  it("does not limit when disabled via the admin toggle", async () => {
    for (let i = 0; i < D1_IP_BURST_LIMIT + 10; i++) {
      expect(
        await enforceD1IpRateLimit(
          request("/api/search", connecting("203.0.113.10")),
          {},
          false,
        ),
      ).toBeNull();
    }
  });

  it("resets the in-memory burst window after the period", async () => {
    const start = 1_000_000;
    for (let i = 0; i < D1_IP_BURST_LIMIT; i++) {
      expect(
        await enforceD1IpRateLimit(request("/api/search", connecting("203.0.113.10")), {}, true, start),
      ).toBeNull();
    }
    expect(
      await enforceD1IpRateLimit(request("/api/search", connecting("203.0.113.10")), {}, true, start),
    ).not.toBeNull();
    expect(
      await enforceD1IpRateLimit(
        request("/api/search", connecting("203.0.113.10")),
        {},
        true,
        start + D1_IP_BURST_PERIOD_SECONDS * 1000,
      ),
    ).toBeNull();
  });

  it("enforces the sustained window after many bursts", async () => {
    const start = 5_000_000;
    let allowed = 0;
    // Walk minute-scale time so the burst window keeps resetting while the
    // sustained window stays open, until the 60-second cap is reached.
    for (let i = 0; i < D1_IP_SUSTAINED_LIMIT + 5; i++) {
      const now = start + Math.floor(i / D1_IP_BURST_LIMIT) * D1_IP_BURST_PERIOD_SECONDS * 1000;
      const res = await enforceD1IpRateLimit(
        request("/api/search", connecting("203.0.113.10")),
        {},
        true,
        now,
      );
      if (res === null) allowed += 1;
      else {
        expect(res.status).toBe(302);
        break;
      }
    }
    expect(allowed).toBe(D1_IP_SUSTAINED_LIMIT);
  });

  it("uses Cloudflare rate-limit bindings when they are present", async () => {
    const burst: D1IpRateLimiter = { limit: vi.fn(async () => ({ success: true })) };
    const sustained: D1IpRateLimiter = { limit: vi.fn(async () => ({ success: false })) };
    const limited = await enforceD1IpRateLimit(request("/api/search", connecting("203.0.113.10")), {
      D1_IP_BURST_LIMITER: burst,
      D1_IP_SUSTAINED_LIMITER: sustained,
    });
    expect(burst.limit).toHaveBeenCalledWith({ key: "203.0.113.10" });
    expect(sustained.limit).toHaveBeenCalledWith({ key: "203.0.113.10" });

    const burstDenied: D1IpRateLimiter = { limit: vi.fn(async () => ({ success: false })) };
    const sustainedUnused: D1IpRateLimiter = { limit: vi.fn(async () => ({ success: true })) };
    const burstLimited = await enforceD1IpRateLimit(request("/api/search", connecting("198.51.100.8")), {
      D1_IP_BURST_LIMITER: burstDenied,
      D1_IP_SUSTAINED_LIMITER: sustainedUnused,
    });
    expect(burstLimited?.status).toBe(302);
    expect(burstLimited?.headers.get("Location")).toBe("/");
    expect(sustainedUnused.limit).not.toHaveBeenCalled();
    expect(limited?.status).toBe(302);
    expect(limited?.headers.get("Retry-After")).not.toBeDefined();
  });

  it("fails open when a binding throws, so a limiter outage does not 500 the site", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const burst: D1IpRateLimiter = {
      limit: vi.fn(async () => {
        throw new Error("rate limiter unavailable");
      }),
    };
    const sustained: D1IpRateLimiter = { limit: vi.fn(async () => ({ success: true })) };
    expect(
      await enforceD1IpRateLimit(request("/api/search", connecting("203.0.113.10")), {
        D1_IP_BURST_LIMITER: burst,
        D1_IP_SUSTAINED_LIMITER: sustained,
      }),
    ).toBeNull();
    warn.mockRestore();
  });
});

describe("D1 IP rate-limit bindings", () => {
  it("declares the same burst and sustained caps in wrangler.jsonc and cloudflare.config.ts", () => {
    const wrangler = readFileSync(fileURLToPath(new URL("../../../wrangler.jsonc", import.meta.url)), "utf8");
    const cloudflare = readFileSync(
      fileURLToPath(new URL("../../../cloudflare.config.ts", import.meta.url)),
      "utf8",
    );
    expect(wrangler.match(/"name": "D1_IP_BURST_LIMITER"/g) ?? []).toHaveLength(2);
    expect(wrangler.match(/"name": "D1_IP_SUSTAINED_LIMITER"/g) ?? []).toHaveLength(2);
    expect(wrangler).toContain(`"limit": ${D1_IP_BURST_LIMIT}`);
    expect(wrangler).toContain(`"period": ${D1_IP_BURST_PERIOD_SECONDS}`);
    expect(wrangler).toContain(`"limit": ${D1_IP_SUSTAINED_LIMIT}`);
    expect(wrangler).toContain(`"period": ${D1_IP_SUSTAINED_PERIOD_SECONDS}`);
    expect(cloudflare).toContain(`limit: ${D1_IP_BURST_LIMIT}, period: ${D1_IP_BURST_PERIOD_SECONDS}`);
    expect(cloudflare).toContain(
      `limit: ${D1_IP_SUSTAINED_LIMIT}, period: ${D1_IP_SUSTAINED_PERIOD_SECONDS}`,
    );
  });
});
