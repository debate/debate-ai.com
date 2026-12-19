/**
 * @fileoverview The saved-ranking baselines the +/- column compares against:
 * which scopes exist, when a monthly save is due, which save counts as last
 * month's, the header tooltip and the cached one-request-per-scope fetch.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  RANK_BASELINE_PATH,
  fetchRankBaseline,
  isLastMonthBaseline,
  isRankBaselineScope,
  rankBaselineCutoff,
  rankBaselineDue,
  rankBaselineTooltip,
} from "../src/leaderboard/rankBaseline";

const DAY = 24 * 60 * 60;

describe("isRankBaselineScope", () => {
  it("accepts every team dataset and any school division", () => {
    for (const id of ["hspf", "hsld", "hsld_sepoct", "hscx", "cpd"]) expect(isRankBaselineScope(`team:${id}`)).toBe(true);
    for (const division of ["VCX", "NDT", "Novice"]) expect(isRankBaselineScope(`school:${division}`)).toBe(true);
  });

  it("rejects unknown datasets, bare words and padded or partial matches", () => {
    for (const value of ["team:nope", "team:", "school:", "school:V CX", "school:VCX2", "hspf", "", " team:hspf", "team:hspf/x"]) {
      expect(isRankBaselineScope(value)).toBe(false);
    }
  });
});

const at = (y: number, m: number, d: number, h = 0) => Date.UTC(y, m - 1, d, h) / 1000;

describe("rankBaselineDue", () => {
  it("is due when nothing has been saved", () => {
    expect(rankBaselineDue(null, at(2026, 12, 1))).toBe(true);
  });

  it("is due once the newest save is from an earlier month", () => {
    expect(rankBaselineDue(at(2026, 11, 30, 23), at(2026, 12, 1))).toBe(true);
    expect(rankBaselineDue(at(2026, 9, 1), at(2026, 12, 15))).toBe(true);
    expect(rankBaselineDue(at(2025, 12, 15), at(2026, 12, 15))).toBe(true);
  });

  it("is not due while the month already has its save", () => {
    expect(rankBaselineDue(at(2026, 12, 1), at(2026, 12, 31, 23))).toBe(false);
  });

  it("treats a save dated 0 as a real save, not as missing", () => {
    expect(rankBaselineDue(0, 10 * DAY)).toBe(false);
  });
});

describe("rankBaselineCutoff and isLastMonthBaseline", () => {
  it("cuts off at the start of the current UTC month", () => {
    expect(rankBaselineCutoff(at(2026, 12, 17, 5))).toBe(at(2026, 12, 1));
    expect(rankBaselineCutoff(at(2026, 12, 1))).toBe(at(2026, 12, 1));
  });

  it("recognizes only the previous calendar month, across a year boundary too", () => {
    expect(isLastMonthBaseline(at(2026, 11, 1), at(2026, 12, 20))).toBe(true);
    expect(isLastMonthBaseline(at(2026, 11, 30), at(2026, 12, 1))).toBe(true);
    expect(isLastMonthBaseline(at(2026, 10, 31), at(2026, 12, 1))).toBe(false);
    expect(isLastMonthBaseline(at(2026, 12, 1), at(2026, 12, 20))).toBe(false);
    expect(isLastMonthBaseline(at(2026, 12, 3), at(2027, 1, 9))).toBe(true);
  });
});

describe("rankBaselineTooltip", () => {
  const now = at(2026, 12, 15);

  it("describes last month's rankings and names the save date", () => {
    const text = rankBaselineTooltip(at(2026, 11, 1, 12), false, now);
    expect(text).toContain("Places moved since last month's rankings (saved Nov 1, 2026)");
    expect(text).toContain("Blank means not ranked then.");
  });

  it("says last month's were not available when an older save is used", () => {
    const text = rankBaselineTooltip(at(2026, 9, 1, 12), false, now);
    expect(text).toContain("the last available rankings (saved Sep 1, 2026; last month's were not available)");
    expect(text).not.toContain("new");
  });

  it("explains new partners for teams only", () => {
    expect(rankBaselineTooltip(at(2026, 11, 1), true, now)).toContain("A team with a new partner");
    expect(rankBaselineTooltip(at(2026, 11, 1), true, now)).toContain("matched by last name and school");
    expect(rankBaselineTooltip(at(2026, 11, 1), false, now)).not.toContain("partner");
  });
});

describe("fetchRankBaseline", () => {
  afterEach(() => vi.unstubAllGlobals());

  const saved = { scope: "team:hspf", capturedAt: 1_700_000_000, rows: [{ rank: 1, school: "Harker", name: "Ant & Bee" }] };
  const respond = (body: unknown, ok = true) => ({ ok, json: async () => body });

  it("requests the encoded scope from the baseline route and returns the saved list", async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(saved));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchRankBaseline("team:hspf")).resolves.toEqual(saved);
    expect(fetchMock).toHaveBeenCalledWith(`${RANK_BASELINE_PATH}?scope=${encodeURIComponent("team:hspf")}`);
  });

  it("makes one request per scope per page load", async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond({ ...saved, scope: "school:VCX" }));
    vi.stubGlobal("fetch", fetchMock);
    const [first, second] = await Promise.all([fetchRankBaseline("school:VCX"), fetchRankBaseline("school:VCX")]);
    await fetchRankBaseline("school:VCX");
    expect(first).toBe(second);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("is null when the route says there is no earlier baseline", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond(null, false)));
    await expect(fetchRankBaseline("team:hsld")).resolves.toBeNull();
  });

  it("is null for a body that is not a saved list", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond(null)));
    await expect(fetchRankBaseline("team:hscx")).resolves.toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond({ rows: "nope", capturedAt: 1 })));
    await expect(fetchRankBaseline("team:cpd")).resolves.toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond({ rows: [], capturedAt: "yesterday" })));
    await expect(fetchRankBaseline("school:NDT")).resolves.toBeNull();
  });

  it("is null when the request fails, and the failure is cached too", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchRankBaseline("school:VPF")).resolves.toBeNull();
    await expect(fetchRankBaseline("school:VPF")).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
