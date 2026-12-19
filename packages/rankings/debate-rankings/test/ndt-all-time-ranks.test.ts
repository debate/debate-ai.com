import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import type { NdtSchoolHistory } from "../src/sync/ndt-school-history";
import { buildNdtAllSeasons, rowRanks } from "../src/leaderboard/profile/ndtAllSeasons";
import {
  loadNdtAllTimeRanks,
  loadNdtAllTimeTopTeams,
  ndtAllTimeRankLookup,
  ndtAllTimeTopTeams,
} from "../src/leaderboard/profile/ndtAllTimeRanks";
import history from "../data/ndt-school-history.json";
import { stubNdtHistoryApi, unstubNdtHistoryApi } from "./helpers/stub-ndt-history";

const ndt = history as NdtSchoolHistory[];
const lookup = ndtAllTimeRankLookup(ndt);
const table = buildNdtAllSeasons(ndt);

beforeEach(() => stubNdtHistoryApi(ndt));
afterEach(() => unstubNdtHistoryApi());

describe("ndtAllTimeRankLookup", () => {
  it("ranks Northwestern MV's pair and each debater on the all-seasons table", () => {
    const ranks = lookup("Northwestern MV", 2015);
    expect(ranks?.school).toBe("Northwestern University (IL)");
    expect(ranks?.team?.name).toBe("Alex Miles & Arjun Vellayappan");
    expect(ranks?.team?.mode).toBe("teams");
    const teamIndex = table.teams.findIndex((row) => row.team === "Alex Miles & Arjun Vellayappan");
    expect(ranks?.team?.rank).toBe(rowRanks(table.teams)[teamIndex]);
    expect(ranks?.team?.of).toBe(table.teams.length);
    const vellayappan = ranks?.debaters.find((d) => d.name === "Arjun Vellayappan");
    expect(vellayappan?.rank).toBe(1);
    expect(ranks?.debaters.map((d) => d.name).sort()).toEqual(["Alex Miles", "Arjun Vellayappan"]);
  });

  it("matches initials in either speaking order", () => {
    expect(lookup("Northwestern VM", 2015)?.team?.name).toBe("Alex Miles & Arjun Vellayappan");
  });

  it("falls back to the strictly-together rank for a pair that was neither debater's best", () => {
    const ranks = lookup("Northwestern LV", 2013);
    expect(ranks?.team?.name).toBe("Peyton Lee & Arjun Vellayappan");
    expect(ranks?.team?.mode).toBe("strict");
    expect(ranks?.team?.of).toBe(table.strictTeams.length);
  });

  it("picks the pair debating nearest the round's year and ignores far-off namesakes", () => {
    const sample: NdtSchoolHistory[] = [
      {
        school: "Example University (XX)",
        years: [],
        elims: [
          { year: 1980, team: "Ann Able & Bob Baker", round: "Champion" },
          { year: 2010, team: "Amy Adams & Ben Brown", round: "Octas" },
        ],
        championships: [],
        atLargeBids: [],
        copelandWinners: [],
        speakerAwards: [],
        coachingAwards: [],
      },
    ];
    const local = ndtAllTimeRankLookup(sample);
    expect(local("Example AB", 2009)?.team?.name).toBe("Amy Adams & Ben Brown");
    expect(local("Example AB", 1979)?.team?.name).toBe("Ann Able & Bob Baker");
    expect(local("Example AB", 1995)).toBeNull();
  });

  it("returns null for labels with no NDT partnership", () => {
    expect(lookup("Harker LL", 2025)).toBeNull();
    expect(lookup("Boston College", 2026)).toBeNull();
    expect(lookup(null)).toBeNull();
  });

  it("loads NDT history from the API once", async () => {
    const first = await loadNdtAllTimeRanks();
    expect(first("Georgetown AM", 2013)?.team?.rank).toBe(1);
    expect(await loadNdtAllTimeRanks()).toBe(first);
  });
});

describe("ndtAllTimeTopTeams", () => {
  const top = ndtAllTimeTopTeams(table, 20);

  it("takes the first 20 rows of the default teams table, with shared ranks", () => {
    expect(top).toHaveLength(20);
    expect(top.map((t) => t.team)).toEqual(table.teams.slice(0, 20).map((row) => row.team));
    expect(top.map((t) => t.rank)).toEqual(rowRanks(table.teams).slice(0, 20));
    expect(top[0].rank).toBe(1);
  });

  it("names each team by short school and last names, with its years and team page", () => {
    const mv = top.find((t) => t.team === "Alex Miles & Arjun Vellayappan");
    expect(mv).toMatchObject({
      schoolName: "Northwestern",
      debaters: "Miles & Vellayappan",
      firstYear: 2014,
      lastYear: 2015,
      href: "/@northwestern-miles-vellayappan",
    });
  });

  it("loads top teams from the API history", async () => {
    const loaded = await loadNdtAllTimeTopTeams(5);
    expect(loaded.map((t) => t.team)).toEqual(top.slice(0, 5).map((t) => t.team));
  });
});
