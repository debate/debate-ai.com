// @vitest-environment jsdom
/**
 * @fileoverview The lazy NDT all-time rank hooks: nothing loads until
 * enabled, a loaded lookup is shared with later callers, and a failed load
 * leaves the hook empty instead of throwing.
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { renderHook, flush } from "../helpers/mount";

const m = vi.hoisted(() => ({
  loadNdtAllTimeRanks: vi.fn(),
  loadNdtAllTimeRankMaps: vi.fn(),
}));
vi.mock("../../src/leaderboard/profile/ndtAllTimeRanks", () => m);

type Hooks = typeof import("../../src/leaderboard/profile/useNdtAllTimeRanks");
let hooks: Hooks;

beforeEach(async () => {
  vi.resetModules();
  m.loadNdtAllTimeRanks.mockReset();
  m.loadNdtAllTimeRankMaps.mockReset();
  hooks = await import("../../src/leaderboard/profile/useNdtAllTimeRanks");
});

describe("useNdtAllTimeRanks", () => {
  it("stays null and does not load while disabled", async () => {
    const hook = await renderHook(() => hooks.useNdtAllTimeRanks(false));
    expect(hook.result.current).toBeNull();
    expect(m.loadNdtAllTimeRanks).not.toHaveBeenCalled();
    await hook.unmount();
  });

  it("loads once enabled and keeps the lookup for later callers", async () => {
    const lookup = vi.fn();
    m.loadNdtAllTimeRanks.mockResolvedValue(lookup);
    const first = await renderHook(() => hooks.useNdtAllTimeRanks(true));
    await flush();
    expect(first.result.current).toBe(lookup);
    await first.unmount();

    const second = await renderHook(() => hooks.useNdtAllTimeRanks(false));
    expect(second.result.current).toBe(lookup);
    expect(m.loadNdtAllTimeRanks).toHaveBeenCalledTimes(1);
    await second.unmount();
  });

  it("ignores a load that finishes after unmount", async () => {
    let resolve!: (value: unknown) => void;
    m.loadNdtAllTimeRanks.mockReturnValue(new Promise((r) => (resolve = r)));
    const hook = await renderHook(() => hooks.useNdtAllTimeRanks(true));
    await hook.unmount();
    await flush(() => resolve(vi.fn()));
    expect(hook.result.current).toBeNull();
  });

  it("stays null when loading fails", async () => {
    m.loadNdtAllTimeRanks.mockRejectedValue(new Error("no history"));
    const hook = await renderHook(() => hooks.useNdtAllTimeRanks(true));
    await flush();
    expect(hook.result.current).toBeNull();
    await hook.unmount();
  });
});

describe("useNdtSchoolAllTimeRank / useNdtTeamAllTimeRank", () => {
  const maps = {
    schools: new Map([["Harvard University (MA)", { name: "Harvard", rank: 2, of: 50, total: 10 }]]),
    teams: new Map([["harvard-ab", { name: "A & B", rank: 1, of: 9, total: 5, mode: "teams" as const }]]),
  };

  it("does not load without a school or slug", async () => {
    const school = await renderHook(() => hooks.useNdtSchoolAllTimeRank(null));
    const team = await renderHook(() => hooks.useNdtTeamAllTimeRank(null));
    expect(school.result.current).toBeNull();
    expect(team.result.current).toBeNull();
    expect(m.loadNdtAllTimeRankMaps).not.toHaveBeenCalled();
    await school.unmount();
    await team.unmount();
  });

  it("looks up a school and a team once the maps load", async () => {
    m.loadNdtAllTimeRankMaps.mockResolvedValue(maps);
    const school = await renderHook(() => hooks.useNdtSchoolAllTimeRank("Harvard University (MA)"));
    const team = await renderHook(() => hooks.useNdtTeamAllTimeRank("harvard-ab"));
    const unknown = await renderHook(() => hooks.useNdtSchoolAllTimeRank("Nowhere"));
    await flush();
    expect(school.result.current?.rank).toBe(2);
    expect(team.result.current).toMatchObject({ rank: 1, mode: "teams" });
    expect(unknown.result.current).toBeNull();
    await school.unmount();
    await team.unmount();
    await unknown.unmount();
  });

  it("stays null when the maps fail to load, and when unmounted before they arrive", async () => {
    m.loadNdtAllTimeRankMaps.mockRejectedValueOnce(new Error("x"));
    const failed = await renderHook(() => hooks.useNdtSchoolAllTimeRank("Harvard University (MA)"));
    await flush();
    expect(failed.result.current).toBeNull();
    await failed.unmount();

    let resolve!: (value: unknown) => void;
    m.loadNdtAllTimeRankMaps.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const early = await renderHook(() => hooks.useNdtTeamAllTimeRank("harvard-ab"));
    await early.unmount();
    await flush(() => resolve(maps));
    expect(early.result.current).toBeNull();
  });
});
