/**
 * @fileoverview Collecting Extinction appearances for class-year inference.
 */
import { describe, expect, it } from "vite-plus/test";
import type { RankingEntry } from "../src/index";
import {
  appearancesFromSeasonEntries,
  collectHsClassYearAppearances,
  entryDebaterNames,
  guessesFromAppearances,
  hsClassYearStorageKey,
} from "../src/leaderboard/profile/hsClassYearScan";

const entry = (partial: Partial<RankingEntry> & Pick<RankingEntry, "name" | "school" | "rank">): RankingEntry => ({
  adjustedRating: 0,
  deviation: 0,
  matches: 0,
  rating: 0,
  hash: partial.name,
  affWinRate: null,
  negWinRate: null,
  affElimWinRate: null,
  negElimWinRate: null,
  tocBids: [],
  ...partial,
});

describe("entryDebaterNames", () => {
  it("prefers full roster names", () => {
    expect(
      entryDebaterNames({
        name: "Yang & Smith",
        debaters: ["Amy Yang", "Blake Smith"],
      }),
    ).toEqual(["Amy Yang", "Blake Smith"]);
  });

  it("falls back to Last & Last parts", () => {
    expect(entryDebaterNames({ name: "Yang & Smith" })).toEqual(["Yang", "Smith"]);
  });
});

describe("collectHsClassYearAppearances / guessesFromAppearances", () => {
  it("finds prior seasons for a full-name debater at one school", () => {
    const byYear = new Map<number, RankingEntry[]>([
      [
        2025,
        [
          entry({
            school: "Harker",
            name: "Yang & Lee",
            rank: 3,
            debaters: ["Amy Yang", "Chris Lee"],
          }),
        ],
      ],
      [
        2027,
        [
          entry({
            school: "Harker",
            name: "Yang & Smith",
            rank: 1,
            debaters: ["Amy Yang", "Blake Smith"],
          }),
        ],
      ],
    ]);
    const appearances = collectHsClassYearAppearances(byYear, ["Amy Yang"], { school: "Harker" });
    expect(appearances.map((a) => a.year)).toEqual([2025, 2027]);
    const [guess] = guessesFromAppearances(["Amy Yang"], "Harker", appearances, 2027);
    expect(guess?.abbrev).toBe("J");
    expect(guess?.firstYear).toBe(2025);
  });

  it("ignores the same surname at a different school", () => {
    const byYear = new Map<number, RankingEntry[]>([
      [2026, [entry({ school: "Other", name: "Yang", rank: 9, debaters: ["Amy Yang"] })]],
      [2027, [entry({ school: "Harker", name: "Yang", rank: 2, debaters: ["Amy Yang"] })]],
    ]);
    const appearances = collectHsClassYearAppearances(byYear, ["Amy Yang"], { school: "Harker" });
    expect(appearances.map((a) => a.year)).toEqual([2027]);
  });
});

describe("appearancesFromSeasonEntries / storage key", () => {
  it("indexes every roster name on an entry", () => {
    const rows = appearancesFromSeasonEntries(2027, "hspf", [
      entry({
        school: "Harker",
        name: "Yang & Smith",
        rank: 1,
        debaters: ["Amy Yang", "Blake Smith"],
      }),
    ]);
    expect(rows).toHaveLength(2);
    expect(hsClassYearStorageKey("Harker", "Amy Yang")).toContain("yang");
    expect(hsClassYearStorageKey("Harker", "Amy Yang")).toContain("amy");
  });
});
