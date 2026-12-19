import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { NdtSchoolHistory } from "../src/sync/ndt-school-history";
import { buildNdtAllSeasons } from "../src/leaderboard/profile/ndtAllSeasons";
import {
  ndtSchoolAllTimeRanks,
  ndtTeamAllTimeRanksBySlug,
  ndtAllTimeTopTeams,
} from "../src/leaderboard/profile/ndtAllTimeRanks";
import { pastTeamHref } from "../src/leaderboard/profile/pastTeamHelpers";
import { cleanTeamName } from "../src/leaderboard/profile/ndtAllSeasons";
import bundled from "../data/ndt-school-history.json";

const ndt = bundled as NdtSchoolHistory[];
const table = buildNdtAllSeasons(ndt);

describe("ndtSchoolAllTimeRanks", () => {
  it("ranks every school by all-seasons points, sharing ranks on ties", () => {
    const ranks = ndtSchoolAllTimeRanks(table);
    expect(ranks.size).toBe(new Set(table.schools.map((s) => s.school)).size);
    const best = table.schools[0];
    expect(ranks.get(best.school)).toMatchObject({ name: best.school, rank: 1, of: table.schools.length, total: best.total });
    for (const row of table.schools) {
      const rank = ranks.get(row.school)!;
      const sameTotalBefore = table.schools.filter((other) => other.total > row.total).length;
      expect(rank.rank).toBe(sameTotalBefore + 1);
    }
  });
});

describe("ndtTeamAllTimeRanksBySlug", () => {
  const index = ndtTeamAllTimeRanksBySlug(table);

  it("keys every partnership by its past-team page slug", () => {
    const top = table.teams[0];
    const slug = pastTeamHref({ school: top.school, name: cleanTeamName(top.team) }).slice(2);
    expect(index.get(slug)).toMatchObject({ rank: 1, mode: "teams", of: table.teams.length, total: top.total });
  });

  it("uses the strict table for pairs the teams table does not rank, and never overwrites a teams entry", () => {
    const strictOnly = [...index.values()].filter((rank) => rank.mode === "strict");
    expect(strictOnly.length).toBeGreaterThan(0);
    expect(strictOnly.every((rank) => rank.of === table.strictTeams.length)).toBe(true);
    const teamsEntries = [...index.values()].filter((rank) => rank.mode === "teams");
    expect(teamsEntries.length).toBeGreaterThan(0);
    expect(teamsEntries.every((rank) => rank.of === table.teams.length)).toBe(true);
  });
});

describe("ndtAllTimeTopTeams limit", () => {
  it("honors a custom limit and clamps to the table size", () => {
    expect(ndtAllTimeTopTeams(table, 3)).toHaveLength(3);
    expect(ndtAllTimeTopTeams(table, 1e9)).toHaveLength(table.teams.length);
  });
});

describe("loaders", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("shares one API load, and retries after a failed fetch", async () => {
    vi.resetModules();
    let attempts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        attempts++;
        if (attempts === 1) return new Response("nope", { status: 503 });
        return new Response(JSON.stringify({ source: "database", schools: ndt.slice(0, 40) }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );
    const mod = await import("../src/leaderboard/profile/ndtAllTimeRanks");
    await expect(mod.loadNdtAllTimeRanks()).rejects.toThrow(/NDT history unavailable/);

    expect(attempts).toBe(1);
    const maps = await mod.loadNdtAllTimeRankMaps();
    expect(attempts).toBe(2);
    expect(maps.schools.size).toBeGreaterThan(0);
    expect(maps.teams.size).toBeGreaterThan(0);
    expect(await mod.loadNdtAllTimeRankMaps()).toBe(maps);
    const table = await mod.loadNdtAllSeasonsTable();
    expect(table.history).toHaveLength(40);
    expect(await mod.loadNdtAllTimeTopTeams(2)).toHaveLength(2);
    expect(typeof (await mod.loadNdtAllTimeRanks())).toBe("function");
  });
});
