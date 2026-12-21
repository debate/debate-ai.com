/**
 * @fileoverview `seasonRankedEntryTotal` — the Rankings sidebar badge sum
 * (College Policy + HS Policy + Forum + Individual + Parli teams).
 */

import { describe, expect, it } from "vite-plus/test";
import {
  SIDEBAR_RANKING_DATASET_IDS,
  seasonRankedEntryTotal,
} from "../src/leaderboard/seasonRankedEntryTotal";
import { formatCount } from "../src/format-count";

describe("SIDEBAR_RANKING_DATASET_IDS", () => {
  it("lists the four full-season Elo divisions in display order", () => {
    expect(SIDEBAR_RANKING_DATASET_IDS).toEqual(["cpd", "hscx", "hspf", "hsld"]);
  });
});

describe("seasonRankedEntryTotal", () => {
  it("sums Elo entry counts with the HS Parli and College Parli team tables", () => {
    expect(seasonRankedEntryTotal([1200, 3400, 8900, 5600], 877)).toBe(19_977);
    expect(seasonRankedEntryTotal([1200, 3400, 8900, 5600], 877, 153)).toBe(20_130);
  });

  it("ignores missing, zero, and non-finite Elo parts", () => {
    expect(seasonRankedEntryTotal([100, Number.NaN, -3, 0], 50)).toBe(150);
    expect(seasonRankedEntryTotal([], 0)).toBe(0);
  });

  it("formats like the Lectures sidebar badge", () => {
    expect(formatCount(seasonRankedEntryTotal([8000, 5000, 6000, 4000], 1000))).toBe("24k");
    expect(formatCount(seasonRankedEntryTotal([2300, 0, 0, 0], 0))).toBe("2.3k");
    // Example shape from the product ask (~23.0k under 10k uses one decimal).
    expect(formatCount(9_999)).toBe("10.0k");
    expect(formatCount(23_000)).toBe("23k");
  });
});
