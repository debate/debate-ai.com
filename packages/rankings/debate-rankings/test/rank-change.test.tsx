/**
 * @fileoverview Pins the +/− column: places moved since the baseline (last
 * month's saved rankings or the last available), a blank cell for teams and
 * schools not ranked then, and the column showing only when a baseline is given.
 */

import { describe, it, expect } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import {
  buildRankChanges,
  buildTeamRankChanges,
  formatRankChange,
  schoolRankChangeKey,
  teamRankChangeKey,
} from "../src/leaderboard/rankChange";
import { SchoolRankingsTable } from "../src/leaderboard/SchoolRankingsTable";
import { sortSchools } from "../src/leaderboard/leaderboardUtils";
import type { SchoolRanking } from "../src/leaderboard/leaderboardTypes";

const school = (rank: number, name: string): SchoolRanking => ({
  rank,
  school: name,
  bestRating: 90,
  bestEntry: "Doe & Roe",
  bestEvent: "PF",
  avgRating: 80,
  balancedScore: 85,
  teams: 3,
  events: ["PF"],
});

describe("buildRankChanges", () => {
  const current = [school(1, "Strake Jesuit"), school(2, "Harvard-Westlake"), school(3, "Newcomer High")];
  const previous = [school(1, "Harvard Westlake"), school(5, "Strake Jesuit"), school(3, "Gone Prep")];
  const changes = buildRankChanges(current, previous, schoolRankChangeKey);

  it("counts places moved up as positive and down as negative", () => {
    expect(changes.get(schoolRankChangeKey(current[0]))).toBe(4);
    expect(changes.get(schoolRankChangeKey(current[1]))).toBe(-1);
  });

  it("leaves schools missing from the baseline null (blank)", () => {
    expect(changes.get(schoolRankChangeKey(current[2]))).toBeNull();
    expect(changes.size).toBe(3);
  });

  it("matches teams whatever order the partners are listed in", () => {
    const team = buildRankChanges(
      [{ rank: 2, school: "Lexington", name: "Smith & Lee" }],
      [{ rank: 10, school: "Lexington", name: "Lee & Smith" }],
      teamRankChangeKey,
    );
    expect([...team.values()]).toEqual([8]);
  });
});

describe("buildTeamRankChanges", () => {
  const team = (rank: number, name: string, school = "Lexington") => ({ rank, school, name });

  it("keeps an exact pairing's own rank", () => {
    const changes = buildTeamRankChanges([team(2, "Smith & Lee")], [team(4, "Lee & Smith"), team(1, "Smith & Park")]);
    expect([...changes.values()]).toEqual([2]);
  });

  it("averages each re-paired debater's best baseline rank", () => {
    const changes = buildTeamRankChanges(
      [team(5, "Smith & Lee")],
      [team(3, "Smith & Park"), team(9, "Smith & Cho"), team(11, "Lee & Wong")],
    );
    // Smith's best is 3, Lee's 11: baseline rank 7, now 5.
    expect([...changes.values()]).toEqual([2]);
  });

  it("uses the one debater found when the partner is new", () => {
    const changes = buildTeamRankChanges([team(10, "Smith & Newman")], [team(4, "Smith & Park")]);
    expect([...changes.values()]).toEqual([-6]);
  });

  it("needs the same school, and leaves teams with no debater found blank (null)", () => {
    const changes = buildTeamRankChanges(
      [team(1, "Smith & Lee"), team(2, "Ortiz & Wu")],
      [team(3, "Smith & Park", "Other High")],
    );
    expect([...changes.values()]).toEqual([null, null]);
  });

  it("matches LD debaters by last name and school", () => {
    const changes = buildTeamRankChanges([team(6, "Jane Smith")], [team(8, "J. Smith")]);
    expect([...changes.values()]).toEqual([2]);
  });
});

describe("formatRankChange", () => {
  it("prints +8, -4, 0 and nothing for a team not ranked then", () => {
    expect(formatRankChange(8)).toBe("+8");
    expect(formatRankChange(-4)).toBe("-4");
    expect(formatRankChange(0)).toBe("0");
    expect(formatRankChange(null)).toBe("");
  });
});

describe("sortSchools by rank change", () => {
  it("sorts the biggest climbers first and blank schools last", () => {
    const rows = [school(1, "A"), school(2, "B"), school(3, "C")];
    const changes = new Map([
      ["a", -2],
      ["b", null],
      ["c", 6],
    ]);
    const sorted = sortSchools(rows, { key: "rankChange", dir: "desc" }, (r) => changes.get(schoolRankChangeKey(r)) ?? null);
    expect(sorted.map((r) => r.school)).toEqual(["C", "A", "B"]);
  });
});

describe("SchoolRankingsTable +/− column", () => {
  const rows = [school(1, "Strake Jesuit"), school(2, "Newcomer High")];
  const render = (rankChanges?: Map<string, number | null>) =>
    renderToStaticMarkup(
      createElement(SchoolRankingsTable, {
        rows,
        legendary: 0,
        sort: { key: "rank", dir: "asc" },
        onToggleSort: () => {},
        rankChanges,
      }),
    );

  it("shows each school's change, and a blank cell when it was not ranked then", () => {
    const html = render(new Map([["strake jesuit", 8], ["newcomer high", null]]));
    expect(html).toContain("+/−");
    expect(html).toContain(">+8<");
    expect(html).not.toContain(">new<");
    expect(html).toContain("Up 8 places since the earlier rankings");
  });

  it("hides the column without a baseline", () => {
    expect(render()).not.toContain("+/−");
  });
});
