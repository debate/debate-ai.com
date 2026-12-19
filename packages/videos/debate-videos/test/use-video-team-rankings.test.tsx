// @vitest-environment jsdom
/**
 * @fileoverview `useVideoTeamRankings`, the lookup a video listing shares with
 * its cards: when it loads current-season, past college and past high school
 * tables (and when it must not), what a lookup returns for each kind of round,
 * and that a table which fails to load just leaves teams as their codes.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement, type ReactNode } from "react";
import type { CollegeHistoryEntry, RankingDataset, RankingEntry } from "@debate-ai/rankings";
import type { VideoType } from "../src/types/videos";

const loadCollegeHistory = vi.hoisted(() => vi.fn());
const loadRankingDataset = vi.hoisted(() => vi.fn());
vi.mock("@debate-ai/rankings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/rankings")>()),
  loadCollegeHistory,
  loadRankingDataset,
}));

const allDatasets = vi.hoisted(() => ({ current: [] as unknown[], enabledCalls: [] as boolean[] }));
vi.mock("@debate-ai/rankings/src/leaderboard/hooks/useAllRankingDatasets", () => ({
  useAllRankingDatasets: (enabled: boolean) => {
    allDatasets.enabledCalls.push(enabled);
    return { datasets: enabled ? allDatasets.current : [], loading: false, error: null };
  },
}));

const { useVideoTeamRankings, isPastSeasonRanking, useContextTeamRanking, VideoTeamRankingContext } = await import(
  "../src/hooks/useVideoTeamRankings"
);
const { flush, renderHook, mount } = await import("./helpers/mount");

function entry(rank: number, school: string, name: string): RankingEntry {
  return {
    rank,
    school,
    name,
    debaters: name.split(" & "),
    teamCode: `${school.slice(0, 3)} ${name}`,
    adjustedRating: 72.4,
    deviation: 3,
    matches: 20,
    rating: 80,
    hash: `${school}-${name}`,
    affWinRate: 50,
    negWinRate: 50,
    affElimWinRate: null,
    negElimWinRate: null,
  } as RankingEntry;
}

const dataset = (id: RankingDataset["id"], entries: RankingEntry[]): RankingDataset =>
  ({ id, label: id, tournaments: [], majors: [], entries, field: null }) as RankingDataset;

const harker = entry(4, "Harker", "Lee & Liu");

function round(style: number | string, season: number | undefined, aff = "Harker LL", neg = "Gunn AB", date = "2026-09-20"): VideoType {
  const tuple = ["vid", `${aff} vs ${neg}`, date, "Channel", 10, "", style, "Yale", "Finals", aff, neg, true, "3-0", null, null, false, null] as unknown[];
  if (season !== undefined) tuple[17] = season;
  return tuple as VideoType;
}

const currentPf = round(2, 2027);
const pastCollege = round(4, 2018, "Kansas KR", "Harvard MS", "2018-03-30");
const pastHs = round(2, 2025);

const kansas: CollegeHistoryEntry = { rank: 1, school: "University of Kansas", name: "Katz & Robinson", rating: 43, mu: 46, sigma: 1.2 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-06T12:00:00Z"));
  loadCollegeHistory.mockReset();
  loadRankingDataset.mockReset();
  allDatasets.current = [dataset("hspf", [harker])];
  allDatasets.enabledCalls = [];
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("useVideoTeamRankings", () => {
  it("finds a current-season team's row, once per label (cached)", async () => {
    const hook = await renderHook(() => useVideoTeamRankings([currentPf]));
    const lookup = hook.result.current;
    expect(lookup(currentPf, "Harker LL")).toBe(harker);
    expect(lookup(currentPf, "Harker LL")).toBe(harker);
    expect(lookup(currentPf, "Nobody XY")).toBeNull();
    expect(allDatasets.enabledCalls.at(-1)).toBe(true);
  });

  it("answers null for a blank label and for a round the rankings do not cover", async () => {
    const lecture = round("Theory", 2027);
    const hook = await renderHook(() => useVideoTeamRankings([currentPf, lecture]));
    const lookup = hook.result.current;
    expect(lookup(currentPf, "  ")).toBeNull();
    expect(lookup(currentPf, null)).toBeNull();
    expect(lookup(currentPf, undefined)).toBeNull();
    expect(lookup(lecture, "Harker LL")).toBeNull();
    expect(lookup(round(2, 2024), "Harker LL")).toBeNull();
  });

  it("does not load any rankings for a listing of lectures, or when disabled", async () => {
    const lecture = round("Theory", 2027);
    const lectures = await renderHook(() => useVideoTeamRankings([lecture]));
    expect(allDatasets.enabledCalls.at(-1)).toBe(false);
    expect(lectures.result.current(lecture, "Harker LL")).toBeNull();

    allDatasets.enabledCalls = [];
    const off = await renderHook(() => useVideoTeamRankings([currentPf], false));
    expect(allDatasets.enabledCalls.every((enabled) => enabled === false)).toBe(true);
    expect(off.result.current(currentPf, "Harker LL")).toBeNull();
    expect(loadCollegeHistory).not.toHaveBeenCalled();
  });

  it("loads each past college season once and tags its rows with the season", async () => {
    loadCollegeHistory.mockResolvedValue([kansas]);
    const hook = await renderHook(() => useVideoTeamRankings([pastCollege, round(4, 2018, "Kansas KR", "X Y", "2018-04-01")]));
    await flush();

    expect(loadCollegeHistory).toHaveBeenCalledTimes(1);
    expect(loadCollegeHistory).toHaveBeenCalledWith(2018);
    const row = hook.result.current(pastCollege, "Kansas KR");
    expect(row).toEqual({ ...kansas, season: 2018 });
    expect(isPastSeasonRanking(row)).toBe(true);
    expect(hook.result.current(pastCollege, "Kansas KR")).toBe(row);
    expect(hook.result.current(pastCollege, "Nobody QZ")).toBeNull();
  });

  it("has no row for a past college team until its season's table arrives", async () => {
    let resolve!: (rows: CollegeHistoryEntry[]) => void;
    loadCollegeHistory.mockReturnValue(new Promise((r) => (resolve = r)));
    const hook = await renderHook(() => useVideoTeamRankings([pastCollege]));
    expect(hook.result.current(pastCollege, "Kansas KR")).toBeNull();
    await flush(() => resolve([kansas]));
    expect(hook.result.current(pastCollege, "Kansas KR")).toMatchObject({ season: 2018, rank: 1 });
  });

  it("leaves teams as their codes when a season's table fails to load", async () => {
    loadCollegeHistory.mockRejectedValue(new Error("404"));
    const hook = await renderHook(() => useVideoTeamRankings([pastCollege]));
    await flush();
    expect(hook.result.current(pastCollege, "Kansas KR")).toBeNull();
  });

  it("drops a table that arrives after the listing was unmounted, without error", async () => {
    let resolve!: (rows: CollegeHistoryEntry[]) => void;
    loadCollegeHistory.mockReturnValue(new Promise((r) => (resolve = r)));
    const hook = await renderHook(() => useVideoTeamRankings([pastCollege]));
    const lookup = hook.result.current;
    await hook.unmount();
    await flush(() => resolve([kansas]));
    expect(loadCollegeHistory).toHaveBeenCalledTimes(1);
    expect(lookup(pastCollege, "Kansas KR")).toBeNull();
  });

  it("looks up past high school rounds only when asked, from that season's own dataset", async () => {
    const season = dataset("hspf", [harker]);
    loadRankingDataset.mockResolvedValue(season);

    const without = await renderHook(() => useVideoTeamRankings([pastHs]));
    await flush();
    expect(loadRankingDataset).not.toHaveBeenCalled();
    expect(without.result.current(pastHs, "Harker LL")).toBeNull();

    const hook = await renderHook(() => useVideoTeamRankings([pastHs, round(2, 2025, "Other AB", "Gunn CD")], true, { pastHs: true }));
    await flush();
    expect(loadRankingDataset).toHaveBeenCalledTimes(1);
    expect(loadRankingDataset).toHaveBeenCalledWith("hspf", 2025);

    const row = hook.result.current(pastHs, "Harker LL");
    expect(row).toEqual({ rank: 4, school: "Harker", name: "Lee & Liu", debaters: ["Lee", "Liu"], teamCode: harker.teamCode, season: 2025 });
    expect(isPastSeasonRanking(row)).toBe(false);
    expect(hook.result.current(pastHs, "Harker LL")).toBe(row);
    expect(hook.result.current(pastHs, "Nobody ZZ")).toBeNull();
  });

  it("has no past high school row before its dataset arrives or after it fails", async () => {
    loadRankingDataset.mockRejectedValue(new Error("offline"));
    const hook = await renderHook(() => useVideoTeamRankings([pastHs], true, { pastHs: true }));
    expect(hook.result.current(pastHs, "Harker LL")).toBeNull();
    await flush();
    expect(hook.result.current(pastHs, "Harker LL")).toBeNull();
  });
});

describe("isPastSeasonRanking", () => {
  it("is true only for a past college row, which carries both a season and a mu", () => {
    expect(isPastSeasonRanking({ ...kansas, season: 2018 })).toBe(true);
    expect(isPastSeasonRanking(harker)).toBe(false);
    expect(isPastSeasonRanking({ rank: 1, school: "s", name: "n", debaters: [], teamCode: "c", season: 2025 } as never)).toBe(false);
    expect(isPastSeasonRanking(null)).toBe(false);
    expect(isPastSeasonRanking(undefined)).toBe(false);
  });
});

describe("useContextTeamRanking", () => {
  const probe = (video: VideoType | undefined, provider?: (v: VideoType, t: string | null | undefined) => unknown) => {
    const seen: unknown[] = [];
    const Probe = () => {
      seen.push(useContextTeamRanking(video, "Harker LL"));
      return null;
    };
    const tree: ReactNode = provider
      ? createElement(VideoTeamRankingContext.Provider, { value: provider as never }, createElement(Probe))
      : createElement(Probe);
    return mount(tree).then(() => seen.at(-1));
  };

  it("reads through the nearest grid's lookup", async () => {
    const lookup = vi.fn(() => harker);
    expect(await probe(currentPf, lookup)).toBe(harker);
    expect(lookup).toHaveBeenCalledWith(currentPf, "Harker LL");
  });

  it("is null outside a grid or without a video", async () => {
    expect(await probe(currentPf)).toBeNull();
    expect(await probe(undefined, () => harker)).toBeNull();
  });
});
