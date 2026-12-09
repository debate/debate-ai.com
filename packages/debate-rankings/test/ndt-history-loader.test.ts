/**
 * loadNdtHistory prefers the D1 API, then the bundled JSON.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import bundled from "../data/ndt-school-history.json";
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

  it("falls back to the bundled JSON when the API fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 503 })));
    const loaded = await loadNdtHistory();
    expect(loaded).toEqual(bundled);
    expect(loaded.length).toBeGreaterThan(100);
  });
});
