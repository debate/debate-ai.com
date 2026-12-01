/**
 * @fileoverview The saved-ranking baselines the +/- column compares against:
 * which scopes exist, when a save is due, the header tooltip and the cached
 * one-request-per-scope fetch.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RANK_BASELINE_DAYS,
  RANK_BASELINE_PATH,
  fetchRankBaseline,
  isRankBaselineScope,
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

describe("rankBaselineDue", () => {
  const now = 10 * RANK_BASELINE_DAYS * DAY;

  it("is due when nothing has been saved", () => {
    expect(rankBaselineDue(null, now)).toBe(true);
  });

  it("is not due until the newest save is a full 90 days old", () => {
    expect(rankBaselineDue(now - RANK_BASELINE_DAYS * DAY + 1, now)).toBe(false);
    expect(rankBaselineDue(now - RANK_BASELINE_DAYS * DAY, now)).toBe(true);
    expect(rankBaselineDue(now - 200 * DAY, now)).toBe(true);
  });

  it("treats a save dated 0 as a real save, not as missing", () => {
    expect(rankBaselineDue(0, 10 * DAY)).toBe(false);
  });
});

describe("rankBaselineTooltip", () => {
  const capturedAt = Date.UTC(2025, 5, 15, 12) / 1000;

  it("names the save date and the cadence", () => {
    const text = rankBaselineTooltip(capturedAt, false);
    expect(text).toContain("rankings saved on Jun 15, 2025");
    expect(text).toContain(`saved every ${RANK_BASELINE_DAYS} days`);
  });

  it("explains new partners for teams but only 'new' for schools", () => {
    expect(rankBaselineTooltip(capturedAt, true)).toContain("A team with a new partner");
    expect(rankBaselineTooltip(capturedAt, true)).toContain("neither debater was ranked then");
    expect(rankBaselineTooltip(capturedAt, false)).not.toContain("partner");
    expect(rankBaselineTooltip(capturedAt, false)).toContain('"new" was not ranked then.');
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

  it("is null when the route says no baseline is old enough", async () => {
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
