import { describe, expect, it } from "vite-plus/test";
import { isStaleWhileRevalidateApi } from "../api-cache";

const ORIGIN = "https://debate-ai.com";

function req(path: string, method = "GET") {
  return {
    request: new Request(`${ORIGIN}${path}`, { method }),
    url: new URL(`${ORIGIN}${path}`),
  };
}

describe("isStaleWhileRevalidateApi", () => {
  it("allows public catalogue GETs", () => {
    for (const path of ["/api/videos", "/api/videos?page=2", "/api/rankings/ld", "/api/topics", "/api/news/trending"]) {
      const { request, url } = req(path);
      expect(isStaleWhileRevalidateApi(request, url)).toBe(true);
    }
  });

  it("rejects non-GET and sensitive prefixes", () => {
    expect(isStaleWhileRevalidateApi(req("/api/videos", "POST").request, req("/api/videos").url)).toBe(false);
    for (const path of [
      "/api/auth/session",
      "/api/admin/videos/library",
      "/api/account/settings",
      "/api/stripe/checkout",
      "/api/billing/portal",
      "/api/videos/watch-beacon",
      "/api/downloads/click",
    ]) {
      const { request, url } = req(path);
      expect(isStaleWhileRevalidateApi(request, url)).toBe(false);
    }
  });
});
