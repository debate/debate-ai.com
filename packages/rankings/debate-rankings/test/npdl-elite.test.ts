/**
 * @fileoverview The Parli Top 20: the high school program-strength formula
 * (two best top-100 entries a school a season, `(101 - rank) / 20`) over the
 * last ten published NPDL seasons, with each season's rank by a trailing
 * four-season window.
 */

import { describe, expect, it } from "vite-plus/test";
import bundled from "../data/npdl-rankings.json";
import { schoolRankingPoints } from "../src/school-seasons";
import { buildNpdlAllTime } from "../src/sync/npdl-all-time";
import { buildNpdlEliteSchools, NPDL_ELITE_COUNT } from "../src/sync/npdl-elite";
import type { NpdlRankingRow, NpdlSeasonRankings } from "../src/sync/sync-npdl-rankings";

const row = (rank: number, school: string, debater1: string | null, debater2: string | null): NpdlRankingRow => ({
  rank,
  school,
  region: null,
  debater1,
  debater2,
  points: 100 - rank,
});

const season = (name: string, teams: NpdlRankingRow[]): NpdlSeasonRankings => ({
  season: name,
  pageUrl: "",
  fetchedAt: "",
  teams,
  schools: [],
});

const round1 = (value: number) => Math.round(value * 10) / 10;

describe("buildNpdlEliteSchools", () => {
  const seasons = {
    "2024-25": season("2024-25", [
      row(1, "Nueva", "Patel", "Rao"),
      row(2, "Nueva", "Lee", "Kim"),
      row(3, "Nueva", "Third", "Team"),
      row(4, "Dalton", "Gordon", "Langdon"),
    ]),
    "2023-24": season("2023-24", [
      row(1, "Dalton", "Langdon", "Gordon"),
      row(2, "Nueva", "Patel", "Rao"),
      row(150, "Far Away", "A", "B"),
    ]),
    "2026-27": season("2026-27", [row(1, "Unfinished", "Too", "Soon")]),
    "2022-23": season("2022-23", []),
  };

  it("covers finished seasons with rows, newest first, and leaves the unfinished one out", () => {
    const chart = buildNpdlEliteSchools(seasons, { lastYear: 2025 });
    expect(chart.seasons).toEqual(["2024-25", "2023-24"]);
    expect([chart.firstYear, chart.lastYear]).toEqual([2024, 2025]);
    expect(chart.schools.map((s) => s.school)).toEqual(["Nueva", "Dalton"]);
  });

  it("orders schools by program points and numbers them 1 to n", () => {
    const chart = buildNpdlEliteSchools(seasons, { lastYear: 2025 });
    const nueva = schoolRankingPoints(1) + schoolRankingPoints(2) + schoolRankingPoints(2);
    const dalton = schoolRankingPoints(4) + schoolRankingPoints(1);
    expect(chart.schools.map((s) => [s.decadeRank, s.total])).toEqual([
      [1, round1(nueva)],
      [2, round1(dalton)],
    ]);
  });

  it("ranks each season by the trailing window's points and lists its top-100 entries", () => {
    const chart = buildNpdlEliteSchools(seasons, { lastYear: 2025 });
    const [nueva, dalton] = chart.schools;
    // 2024: Dalton's #1 is 5 points and Nueva's #2 is 4.95, which rounds to 5 as in the all-time list, so they share rank 1.
    // "Far Away" (#150) scores nothing.
    expect(dalton.seasons[0]).toMatchObject({ year: 2024, rank: 1, seasonPoints: 5, windowPoints: 5 });
    expect(nueva.seasons[0]).toMatchObject({ year: 2024, rank: 1, seasonPoints: 5, windowPoints: 5 });
    // 2025: Nueva's two best entries (#1, #2) lead on the two-season window.
    expect(nueva.seasons[1]).toMatchObject({ year: 2025, rank: 1, seasonPoints: 10, windowPoints: 14.9 });
    expect(dalton.seasons[1]).toMatchObject({ year: 2025, rank: 2, seasonPoints: 4.9, windowPoints: 9.9 });
    expect(nueva.seasons[1].accomplishments).toEqual([
      { kind: "title", label: "#1 nationally: Patel & Rao" },
      { kind: "entry", label: "#2 nationally: Lee & Kim" },
    ]);
    expect(dalton.seasons[1].accomplishments).toEqual([{ kind: "entry", label: "#4 nationally: Gordon & Langdon" }]);
  });

  it("only picks from the last rankSeasons seasons and caps the count", () => {
    const chart = buildNpdlEliteSchools(seasons, { lastYear: 2025, rankSeasons: 1, count: 1 });
    expect(chart.seasons).toEqual(["2024-25"]);
    expect(chart.schools.map((s) => s.school)).toEqual(["Nueva"]);
    expect(chart.rankFromYear).toBe(2025);
  });

  it("is empty with no finished season", () => {
    expect(buildNpdlEliteSchools(seasons, { lastYear: 2017 })).toEqual({ seasons: [], firstYear: 0, lastYear: 0, schools: [] });
  });

  it("matches the Parli all-time schools list over the same seasons", () => {
    const all = buildNpdlAllTime(seasons, { lastYear: 2025, count: 20 }).schools;
    const chart = buildNpdlEliteSchools(seasons, { lastYear: 2025 });
    expect(chart.schools.map((s) => [s.school, s.total])).toEqual(all.map((s) => [s.school, s.score]));
  });
});

describe("the bundled NPDL snapshot", () => {
  const snapshot = bundled as Record<string, NpdlSeasonRankings>;

  it("charts twenty schools over the last ten seasons that are finished", () => {
    const chart = buildNpdlEliteSchools(snapshot, { lastYear: 2026 });
    expect(chart.seasons[0]).toBe("2025-26");
    expect(chart.seasons.at(-1)).toBe("2017-18");
    expect(chart.seasons.length).toBeLessThanOrEqual(10);
    expect([chart.firstYear, chart.lastYear]).toEqual([2018, 2026]);
    expect(chart.schools).toHaveLength(NPDL_ELITE_COUNT);
    expect(chart.schools.map((s) => s.decadeRank)).toEqual([...Array(NPDL_ELITE_COUNT)].map((_, i) => i + 1));
    const totals = chart.schools.map((s) => s.total);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
    for (const school of chart.schools) expect(school.seasons).toHaveLength(chart.lastYear - chart.firstYear + 1);
  });

  it("scores the same as the all-time schools ranking over those seasons", () => {
    const chart = buildNpdlEliteSchools(snapshot, { lastYear: 2026 });
    const all = buildNpdlAllTime(snapshot, { lastYear: 2026, count: 20 }).schools;
    expect(chart.schools.map((s) => [s.school, s.total])).toEqual(all.map((s) => [s.school, s.score]));
  });
});
