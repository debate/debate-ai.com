/**
 * loadNdtHistory reads D1 via the API only — no bundled JSON fallback.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { loadNdtHistory, resetNdtHistoryForTests } from "../src/leaderboard/profile/ndtHistory";

afterEach(() => {
  resetNdtHistoryForTests();
  vi.unstubAllGlobals();
});

describe("loadNdtHistory", () => {
  it("uses the API when it returns schools", async () => {
    const schools = [{ school: "From D1", years: [], elims: [], championships: [], atLargeBids: [], copelandWinners: [], speakerAwards: [], coachingAwards: [] }];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ source: "database", schools }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    expect(await loadNdtHistory()).toEqual(schools);
    expect(fetch).toHaveBeenCalledWith("/api/rankings/ndt-history");
  });

  it("throws when the API fails (no JSON fallback)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 503 })));
    await expect(loadNdtHistory()).rejects.toThrow(/NDT history unavailable \(503\)/);
  });

  it("throws when the API returns an empty schools list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ source: "database", schools: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    await expect(loadNdtHistory()).rejects.toThrow(/NDT history empty/);
  });

  it("throws when fetch is missing", async () => {
    vi.stubGlobal("fetch", undefined);
    await expect(loadNdtHistory()).rejects.toThrow(/requires fetch/);
  });
});
