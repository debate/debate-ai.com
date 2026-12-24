/**
 * @fileoverview Public Tabroom Cache API wrapper: anonymous invite/tourns
 * reads hit cache; cookies and /host skip it; overload serves stale or 503.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { resetEdgeJsonCache } from "@/lib/api/edge-json-cache";
import {
  isPublicTabroomCacheRequest,
  withPublicTabroomCache,
} from "../public-cache";

afterEach(() => {
  resetEdgeJsonCache();
});

describe("isPublicTabroomCacheRequest", () => {
  it("caches anonymous invite, tourns, and circuits GETs", () => {
    expect(isPublicTabroomCacheRequest(new Request("https://debate-ai.com/api/tabroom/pages/invite/upcoming"))).toBe(
      true,
    );
    expect(isPublicTabroomCacheRequest(new Request("https://debate-ai.com/api/tabroom/rest/tourns"))).toBe(true);
    expect(
      isPublicTabroomCacheRequest(new Request("https://debate-ai.com/api/tabroom/rest/circuits/active")),
    ).toBe(true);
    expect(
      isPublicTabroomCacheRequest(new Request("https://debate-ai.com/api/tabroom/rest/tourns/12/invite")),
    ).toBe(true);
  });

  it("caches a cookie-bearing GET of a public list, and skips writes and host routes", () => {
    expect(
      isPublicTabroomCacheRequest(
        new Request("https://debate-ai.com/api/tabroom/pages/invite/upcoming", {
          headers: { cookie: "__cf_bm=1" },
        }),
      ),
    ).toBe(true);
    expect(
      isPublicTabroomCacheRequest(
        new Request("https://debate-ai.com/api/tabroom/host/tourns", { method: "GET" }),
      ),
    ).toBe(false);
    expect(
      isPublicTabroomCacheRequest(
        new Request("https://debate-ai.com/api/tabroom/pages/invite/upcoming", { method: "POST" }),
      ),
    ).toBe(false);
  });
});

describe("withPublicTabroomCache", () => {
  it("returns a cached body on the second anonymous GET", async () => {
    const inner = vi.fn(async () => Response.json([{ id: 1 }]));
    const request = new Request("https://debate-ai.com/api/tabroom/pages/invite/upcoming");
    expect(await (await withPublicTabroomCache(request, inner)).json()).toEqual([{ id: 1 }]);
    expect(await (await withPublicTabroomCache(request, inner)).json()).toEqual([{ id: 1 }]);
    expect(inner).toHaveBeenCalledTimes(1);
  });

  it("serves a stale cache entry when D1 is overloaded", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T00:00:00Z"));
    const request = new Request("https://debate-ai.com/api/tabroom/rest/tourns");
    await withPublicTabroomCache(request, async () => Response.json([{ id: 2 }]));
    vi.setSystemTime(new Date("2026-12-24T00:06:00Z"));
    const overloaded = Object.assign(new Error("D1 DB is overloaded. Too many resources consumed within a 10 second window."), {
      name: "Error",
    });
    const stale = await withPublicTabroomCache(request, async () => {
      throw overloaded;
    });
    expect(stale.status).toBe(200);
    expect(await stale.json()).toEqual([{ id: 2 }]);
    vi.useRealTimers();
  });

  it("answers 503 with Retry-After when overload has no cache", async () => {
    const request = new Request("https://debate-ai.com/api/tabroom/rest/circuits/active");
    const response = await withPublicTabroomCache(request, async () => {
      throw new Error("D1 DB is overloaded. Too many resources consumed within a 10 second window.");
    });
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("5");
  });
});
