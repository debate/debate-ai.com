/**
 * @fileoverview Pure helpers for college past-team high school Policy seasons:
 * year windows, Extinction entry matching (including different partners), and
 * TOC/NDCA nationals for both partners.
 */
import { describe, expect, it } from "vite-plus/test";
import type { RankingEntry } from "../src/index";
import {
  collegePartnerNames,
  collectPastTeamHsSeasons,
  hsPolicyEntryMatchesDebater,
  hsPolicyPartners,
  pastTeamHsNationals,
  pastTeamHsSeasonYears,
  resolveHsDebaterNames,
  splitPastTeamDebaters,
} from "../src/leaderboard/profile/pastTeamHsSeasons";
import type { NdtHighSchoolResult } from "../src/leaderboard/profile/ndtAllSeasons";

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

describe("splitPastTeamDebaters / collegePartnerNames", () => {
  it("splits debatedata and NDT spellings", () => {
    expect(splitPastTeamDebaters("Arsht & Markoff")).toEqual(["Arsht", "Markoff"]);
    expect(collegePartnerNames({
      name: "Arsht & Markoff",
      ndt: [{ year: 2012, kind: "Championship", team: "Andrew Arsht & Andrew Markoff" }],
      ceda: [],
    })).toEqual(["Andrew Arsht", "Andrew Markoff"]);
  });
});

describe("pastTeamHsSeasonYears", () => {
  it("uses TOC/NDCA years inside Extinction's range, expanded by one", () => {
    expect(pastTeamHsSeasonYears([{ year: 2018 }, { year: 2019 }], [{ season: 2022 }], 2026)).toEqual([
      2020, 2019, 2018, 2017,
    ]);
  });

  it("falls back to the years before the college debut when nationals are pre-Extinction", () => {
    expect(pastTeamHsSeasonYears([{ year: 2010 }], [{ season: 2020 }], 2026)).toEqual([
      2019, 2018, 2017, 2016,
    ]);
  });

  it("returns nothing when nationals are pre-Extinction and college seasons are too", () => {
    expect(pastTeamHsSeasonYears([{ year: 2010 }], [{ season: 2012 }], 2026)).toEqual([]);
  });
});

describe("hsPolicyEntryMatchesDebater / partners", () => {
  it("matches full roster names and lists the other partner", () => {
    const row = entry({
      school: "Greenwich",
      name: "Smith & Jones",
      rank: 4,
      debaters: ["Alex Smith", "Blair Jones"],
      tocBids: ["harvard"],
    });
    expect(hsPolicyEntryMatchesDebater(row, "Alex Smith")).toBe(true);
    expect(hsPolicyPartners(row, "Alex Smith")).toEqual(["Blair Jones"]);
  });

  it("matches Last & Last spellings by surname", () => {
    const row = entry({ school: "Bronx Science", name: "Elias & Markoff", rank: 12 });
    expect(hsPolicyEntryMatchesDebater(row, "Andrew Markoff")).toBe(true);
    expect(hsPolicyPartners(row, "Andrew Markoff")).toEqual(["Elias"]);
  });
});

describe("collectPastTeamHsSeasons", () => {
  it("keeps different partners for each college debater", () => {
    const byYear = new Map<number, RankingEntry[]>([
      [
        2018,
        [
          entry({
            school: "Greenwich",
            name: "Lee & Park",
            rank: 2,
            debaters: ["Chris Lee", "Dana Park"],
            tocBids: ["a", "b"],
          }),
          entry({
            school: "Poly Prep",
            name: "Park & Nguyen",
            rank: 15,
            debaters: ["Dana Park", "Evan Nguyen"],
            tocBids: ["a"],
          }),
        ],
      ],
    ]);
    const rows = collectPastTeamHsSeasons(byYear, ["Chris Lee", "Dana Park"]);
    expect(rows).toEqual([
      {
        year: 2018,
        debater: "Chris Lee",
        school: "Greenwich",
        name: "Lee & Park",
        partners: ["Dana Park"],
        rank: 2,
        fieldSize: 2,
        bids: 2,
        rating: 0,
      },
      {
        year: 2018,
        debater: "Dana Park",
        school: "Greenwich",
        name: "Lee & Park",
        partners: ["Chris Lee"],
        rank: 2,
        fieldSize: 2,
        bids: 2,
        rating: 0,
      },
      {
        year: 2018,
        debater: "Dana Park",
        school: "Poly Prep",
        name: "Park & Nguyen",
        partners: ["Evan Nguyen"],
        rank: 15,
        fieldSize: 2,
        bids: 1,
        rating: 0,
      },
    ]);
  });
});

describe("resolveHsDebaterNames / pastTeamHsNationals", () => {
  it("resolves bare last names to TOC/NDCA spellings and keeps other partners", () => {
    expect(resolveHsDebaterNames(["Markoff", "Arsht"], ["Zack Elias", "Andrew Markoff", "Andrew Arsht"])).toEqual([
      "Andrew Markoff",
      "Andrew Arsht",
    ]);

    const lookup = (debater: string): NdtHighSchoolResult[] => {
      if (debater === "Andrew Markoff") {
        return [
          {
            tournament: "NDCA",
            year: 2010,
            place: "Champion",
            school: "Bronx Science",
            debater: "Andrew Markoff",
            partners: ["Zack Elias"],
            points: 5,
          },
        ];
      }
      if (debater === "Andrew Arsht") {
        return [
          {
            tournament: "NDCA",
            year: 2010,
            place: "Top speaker",
            school: "Kinkaid",
            debater: "Andrew Arsht",
            partners: [],
            points: 2,
          },
        ];
      }
      return [];
    };

    const rows = pastTeamHsNationals(
      {
        name: "Arsht & Markoff",
        ndt: [{ year: 2012, kind: "Championship", team: "Andrew Arsht & Andrew Markoff" }],
        ceda: [],
      },
      lookup,
    );
    expect(rows.map((r) => [r.debater, r.partners.join(" & ")])).toEqual([
      ["Andrew Arsht", ""],
      ["Andrew Markoff", "Zack Elias"],
    ]);
  });
});
