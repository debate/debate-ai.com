import { describe, expect, it } from "vite-plus/test";
import type { RankingDataset, RankingEntry } from "@debate-ai/rankings";
import {
  canonicalSchoolHandle,
  findSchoolDivisionEntries,
  findSchoolEntries,
  findTeamEntries,
  profileHandleKind,
  findVideoTeamProfile,
  profileSlug,
  schoolDivisionRadarData,
  schoolHandle,
  rawSchoolHandle,
  schoolHref,
  schoolLevels,
  schoolVideoSearch,
  summarizeSchool,
  teamHandle,
  teamInitialsHandle,
  teamHref,
  radarAxisInteger,
  teamRadarData,
  teamSlug,
  teamVideoSearch,
  type ProfileEntry,
} from "../src/leaderboard/profile/rankingProfileHelpers";

function entry(rank: number, school: string, name: string, extra: Partial<RankingEntry> = {}): RankingEntry {
  return {
    rank,
    school,
    name,
    adjustedRating: 1800 - rank * 10,
    deviation: 50,
    matches: 10,
    rating: 1900,
    hash: `${school}-${name}`,
    affWinRate: 50,
    negWinRate: 50,
    affElimWinRate: null,
    negElimWinRate: null,
    ...extra,
  };
}

function dataset(id: RankingDataset["id"], label: string, entries: RankingEntry[]): RankingDataset {
  return { id, label, tournaments: [], majors: [], entries, field: null };
}

const datasets = [
  dataset("hspf", "HS Public Forum", [
    entry(1, "College Prep", "Falk & Sabnani"),
    entry(2, "University", "Chan & Chhabra"),
    entry(5, "College Prep", "Lee & Park", { matches: 6 }),
  ]),
  dataset("hsld", "HS Individual", [entry(3, "College Prep", "Jane Doe")]),
];

describe("profileHandleKind", () => {
  it("resolves a school's bare name to the school and a team's handle to the team", () => {
    expect(profileHandleKind(datasets, "college-prep")).toBe("school");
    expect(profileHandleKind(datasets, "college-prep-fs")).toBe("team");
    expect(profileHandleKind(datasets, "college-prep-falk-sabnani")).toBe("team");
  });

  it("falls back to the school page for a handle no ranking lists", () => {
    expect(profileHandleKind(datasets, "unranked-academy")).toBe("school");
  });
});

describe("school handles", () => {
  it("drops a trailing University, and a state tag with it", () => {
    expect(schoolHref("Emory University")).toBe("/@emory");
    expect(schoolHref("Harvard University")).toBe("/@harvard");
    expect(schoolHandle("Michigan State University")).toBe("michigan-state");
    expect(schoolHandle("Yale University (CT)")).toBe("yale");
    expect(schoolHandle("Wake Forest University (NC)")).toBe("wake-forest");
  });

  it("drops a leading (The) University of", () => {
    expect(schoolHandle("University of Kansas")).toBe("kansas");
    expect(schoolHandle("The University of Texas")).toBe("texas");
    expect(rawSchoolHandle("University of California, Berkeley")).toBe("california-berkeley");
    // ...and the college alias table sends it to the ranked page.
    expect(schoolHandle("University of California, Berkeley")).toBe("uc-berkeley");
  });

  it("leaves names without University wording, and University School, alone", () => {
    expect(schoolHandle("Michigan")).toBe("michigan");
    expect(schoolHandle("Boston College")).toBe("boston-college");
    expect(schoolHandle("University")).toBe("university");
    expect(schoolHandle("University School (OH)")).toBe("university-school-oh");
    expect(rawSchoolHandle("Washington University in St. Louis (MO)")).toBe("washington-university-in-st-louis-mo");
    expect(schoolHandle("Washington University in St. Louis (MO)")).toBe("washington-university-in-st-louis");
    expect(schoolHandle("Bellarmine College Preparatory (CA)")).toBe("bellarmine-college-preparatory-ca");
  });

  it("gives St. Mark's School of Texas the short @st-marks handle, and redirects the old one", () => {
    expect(schoolHref("St. Mark's School of Texas")).toBe("/@st-marks");
    expect(schoolHandle("St. Mark's School of Texas (TX)")).toBe("st-marks");
    expect(schoolHandle("St. Mark's School (UT)")).toBe("st-mark-s-school-ut");
    expect(canonicalSchoolHandle("st-mark-s-school-of-texas")).toBe("st-marks");
    expect(canonicalSchoolHandle("st-marks")).toBe("st-marks");
  });

  it("uses a school's short handle in its teams' handles, and still finds the old ones", () => {
    const school = "St. Mark's School of Texas (TX)";
    const team = { school, name: "Gulakov & Miles" };
    expect(teamHandle(team)).toBe("st-marks-gulakov-miles");
    expect(teamHref(team)).toBe("/@st-marks-gulakov-miles");
    const ranked = [dataset("hspf", "HS Public Forum", [entry(1, school, "Gulakov & Miles")])];
    for (const handle of ["st-marks-gulakov-miles", "st-mark-s-school-of-texas-tx-gulakov-miles"]) {
      expect(findTeamEntries(ranked, handle), handle).toHaveLength(1);
      expect(profileHandleKind(ranked, handle), handle).toBe("team");
    }
    expect(teamHandle({ school: "Strath Haven", name: "Yang & Smith" })).toBe("strath-haven-yang-smith");
  });

  it("maps older full-name handles onto the current one", () => {
    expect(canonicalSchoolHandle("emory-university")).toBe("emory");
    expect(canonicalSchoolHandle("university-of-kansas")).toBe("kansas");
    expect(canonicalSchoolHandle("yale-university-ct")).toBe("yale");
    expect(canonicalSchoolHandle("emory")).toBe("emory");
    expect(canonicalSchoolHandle("university")).toBe("university");
  });

  it("links a full name and an older full-name URL to the ranked school's page", () => {
    const ranked = [dataset("cpd", "College Policy", [entry(1, "Emory", "Gallagher & Young")])];
    const handle = schoolHref("Emory University").slice(2);
    expect(findSchoolEntries(ranked, handle)).toHaveLength(1);
    expect(findSchoolEntries(ranked, "emory-university")).toHaveLength(1);
    expect(profileHandleKind(ranked, "emory-university")).toBe("school");
  });
});

describe("ranking profile links", () => {
  it("slugifies schools and teams", () => {
    expect(profileSlug("St. Mark's School")).toBe("st-mark-s-school");
    expect(schoolHref("College Prep")).toBe("/@college-prep");
    expect(teamSlug({ school: "College Prep", name: "Falk & Sabnani" })).toBe(
      "college-prep-falk-sabnani",
    );
    expect(teamHandle({ school: "College Prep", name: "Falk & Sabnani" })).toBe(
      "college-prep-falk-sabnani",
    );
    expect(teamHref({ school: "College Prep", name: "Falk & Sabnani" })).toBe(
      "/@college-prep-falk-sabnani",
    );
    expect(teamInitialsHandle({ school: "College Prep", name: "Falk & Sabnani" })).toBe(
      "college-prep-fs",
    );
  });

  it("builds team handles from the debaters' last names", () => {
    expect(teamHandle({ school: "Strath Haven", name: "Amy Yang & Ben Smith" })).toBe(
      "strath-haven-yang-smith",
    );
    expect(teamHandle({ school: "Strath Haven", name: "Yang & Smith" })).toBe(
      "strath-haven-yang-smith",
    );
    // LD: one debater, one last name.
    expect(teamHandle({ school: "Harker", name: "Siddhartha Daswani" })).toBe("harker-daswani");
    expect(teamHandle({ school: "Harker", name: "Lee-Park & José Núñez" })).toBe(
      "harker-lee-park-nunez",
    );
  });

  it("still finds a team from its old initials handle", () => {
    const found = findTeamEntries(datasets, "college-prep-fs");
    expect(found).toHaveLength(1);
    expect(found[0].entry.name).toBe("Falk & Sabnani");
  });

  it("finds a team from its handle, including percent-encoded params", () => {
    const found = findTeamEntries(datasets, "college-prep-fs");
    expect(found).toHaveLength(1);
    expect(found[0].entry.name).toBe("Falk & Sabnani");
    expect(found[0].fieldSize).toBe(3);
    expect(findTeamEntries(datasets, "College%20Prep%20FS")).toHaveLength(1);
    expect(findTeamEntries(datasets, "nobody")).toEqual([]);
  });

  it("still finds a team from its old school-plus-name slug", () => {
    const found = findTeamEntries(datasets, "college-prep-falk-sabnani");
    expect(found).toHaveLength(1);
    expect(found[0].entry.name).toBe("Falk & Sabnani");
  });

  it("finds and summarizes every entry of a school across divisions", () => {
    const found = findSchoolEntries(datasets, "college-prep");
    expect(found.map((f) => f.entry.name)).toEqual(["Jane Doe", "Falk & Sabnani", "Lee & Park"]);
    const summary = summarizeSchool(found);
    expect(summary.school).toBe("College Prep");
    expect(summary.teams).toBe(3);
    expect(summary.bestRank).toBe(1);
    expect(summary.totalMatches).toBe(26);
    expect(summary.divisions.find((d) => d.datasetId === "hspf")).toMatchObject({ teams: 2, bestRank: 1 });
  });

  it("searches a team's rounds by school plus initials, in its own division", () => {
    const search = teamVideoSearch(findTeamEntries(datasets, "college-prep-fs"));
    expect(search.competitors).toEqual(["college prep fs", "college prep sf"]);
    expect(search.styles).toEqual([2]);
    expect(search.label).toBe("College Prep FS");
  });

  it("searches a school's rounds by its name, in every division it is ranked in", () => {
    const search = schoolVideoSearch("College Prep", findSchoolEntries(datasets, "college-prep"));
    expect(search.competitors).toEqual(["college prep"]);
    expect(search.styles).toEqual([2, 3]);
    expect(schoolVideoSearch("Harvard-Westlake", []).competitors).toEqual(["harvard westlake", "hw"]);
  });

  it("finds nothing to search for a missing team", () => {
    expect(teamVideoSearch([]).competitors).toEqual([]);
  });
});

describe("radarAxisInteger", () => {
  it("pulls the primary integer out of each radar display string", () => {
    expect(radarAxisInteger("#3 of 11")).toBe("3");
    expect(radarAxisInteger("80%")).toBe("80");
    expect(radarAxisInteger("62.5%")).toBe("63");
    expect(radarAxisInteger("30 of 40 max")).toBe("30");
    expect(radarAxisInteger("3")).toBe("3");
    expect(radarAxisInteger("9.2")).toBe("9");
    expect(radarAxisInteger("no rounds")).toBe("—");
    expect(radarAxisInteger("—")).toBe("—");
  });
});

describe("teamRadarData", () => {
  const item = (over: Partial<RankingEntry>, fieldSize = 11, maxMatches = 40) => ({
    datasetId: "hspf" as const,
    datasetLabel: "HS Public Forum",
    fieldSize,
    maxMatches,
    entry: entry(1, "Alpha", "Kim & Lee", over),
  });

  it("plots win rates, rank percentile and relative matches on 0–100 spokes", () => {
    const data = teamRadarData(
      item({ rank: 3, matches: 30, affWinRate: 80, negWinRate: 62.5, affElimWinRate: 100, negElimWinRate: null }),
    );
    expect(Object.fromEntries(data.map((d) => [d.metric, d.score]))).toEqual({
      "Aff win": 80,
      "Neg win": 62.5,
      "Elim neg": 0,
      "Elim aff": 100,
      Ranking: 80,
      Matches: 75,
    });
    expect(data.find((d) => d.metric === "Elim neg")?.display).toBe("no rounds");
    expect(data.find((d) => d.metric === "Ranking")?.display).toBe("#3 of 11");
    expect(data.find((d) => d.metric === "Matches")?.display).toBe("30 of 40 max");
    expect(Object.fromEntries(data.map((d) => [d.metric, radarAxisInteger(d.display)]))).toEqual({
      Ranking: "3",
      "Elim neg": "—",
      "Neg win": "63",
      Matches: "30",
      "Aff win": "80",
      "Elim aff": "100",
    });
  });

  it("orders spokes clockwise: Ranking on top, neg on the right, Matches at the bottom, aff on the left", () => {
    const order = ["Ranking", "Elim neg", "Neg win", "Matches", "Aff win", "Elim aff"];
    expect(teamRadarData(item({})).map((d) => d.metric)).toEqual(order);
    expect(schoolDivisionRadarData([item({}), item({ rank: 2 })]).map((d) => d.metric)).toEqual(order);
  });

  it("puts a lone entry at the edge and survives an empty field", () => {
    const data = teamRadarData(item({ rank: 1, matches: 0 }, 1, 0));
    expect(data.find((d) => d.metric === "Ranking")?.score).toBe(100);
    expect(data.find((d) => d.metric === "Matches")?.score).toBe(0);
  });

  it("records each division's most-played entry on the profile row", () => {
    const datasets = [
      {
        id: "hspf",
        label: "HS Public Forum",
        entries: [entry(1, "Alpha", "Kim & Lee", { matches: 12 }), entry(2, "Beta", "Doe", { matches: 30 })],
      },
    ] as unknown as RankingDataset[];
    expect(findSchoolEntries(datasets, "alpha")[0].maxMatches).toBe(30);
  });
});

describe("schoolDivisionRadarData", () => {
  function profileItem(rank: number, name: string, over: Partial<RankingEntry> = {}): ProfileEntry {
    return {
      datasetId: "hspf",
      datasetLabel: "HS Public Forum",
      fieldSize: 11,
      maxMatches: 40,
      entry: entry(rank, "College Prep", name, over),
    };
  }

  it("averages win rates, rank percentiles and matches across teams", () => {
    const items = [
      profileItem(1, "Team A", { affWinRate: 70, negWinRate: 60, affElimWinRate: 80, negElimWinRate: 70, matches: 20 }),
      profileItem(5, "Team B", { affWinRate: 50, negWinRate: 40, affElimWinRate: 60, negElimWinRate: 50, matches: 30 }),
    ];
    const data = schoolDivisionRadarData(items);
    expect(Object.fromEntries(data.map((d) => [d.metric, d.score]))).toEqual({
      "Aff win": 60,
      "Neg win": 50,
      "Elim neg": 60,
      "Elim aff": 70,
      Ranking: 80,
      Matches: 62.5,
    });
    expect(data.find((d) => d.metric === "Ranking")?.display).toBe("#1 of 11");
    expect(data.find((d) => d.metric === "Matches")?.display).toBe("25 of 40 max");
  });

  it("matches a lone entry's individual radar", () => {
    const item = profileItem(3, "Team A", { affWinRate: 80, negWinRate: 62.5, affElimWinRate: 100, negElimWinRate: null, matches: 30 });
    const schoolData = schoolDivisionRadarData([item]);
    const teamData = teamRadarData(item);
    expect(schoolData.map((d) => d.score)).toEqual(teamData.map((d) => d.score));
    expect(schoolData.map((d) => d.display)).toEqual(teamData.map((d) => d.display));
  });

  it("shows 'no rounds' when every team has null for a spoke", () => {
    const items = [
      profileItem(1, "Team A", { affElimWinRate: null, negElimWinRate: null }),
      profileItem(2, "Team B", { affElimWinRate: null, negElimWinRate: null }),
    ];
    const data = schoolDivisionRadarData(items);
    expect(data.find((d) => d.metric === "Elim aff")?.display).toBe("no rounds");
    expect(data.find((d) => d.metric === "Elim neg")?.display).toBe("no rounds");
    expect(data.find((d) => d.metric === "Elim aff")?.score).toBe(0);
  });

  it("treats a single null team as 0, not 'no rounds'", () => {
    const items = [
      profileItem(1, "Team A", { affWinRate: 80 }),
      profileItem(2, "Team B", { affWinRate: null }),
    ];
    const data = schoolDivisionRadarData(items);
    expect(data.find((d) => d.metric === "Aff win")?.score).toBe(40);
    expect(data.find((d) => d.metric === "Aff win")?.display).toBe("40%");
  });

  it("returns an empty array for no entries", () => {
    expect(schoolDivisionRadarData([])).toEqual([]);
  });
});

describe("findSchoolDivisionEntries", () => {
  it("returns the team's school in the team's division only, the team included", () => {
    const [team] = findTeamEntries(datasets, "college-prep-fs");
    const school = findSchoolDivisionEntries(datasets, team);
    expect(school.map((i) => i.entry.name)).toEqual(["Falk & Sabnani", "Lee & Park"]);
    expect(school.every((i) => i.datasetId === "hspf")).toBe(true);
  });

  it("returns only the team when its school has no other entry in the division", () => {
    const [team] = findTeamEntries(datasets, "college-prep-jane-doe");
    expect(findSchoolDivisionEntries(datasets, team).map((i) => i.entry.name)).toEqual(["Jane Doe"]);
  });
});

describe("findVideoTeamProfile", () => {
  it("tags a round's team with its dataset, field size and busiest entry", () => {
    const found = findVideoTeamProfile(datasets, 2, "College Prep FS");
    expect(found?.entry.name).toBe("Falk & Sabnani");
    expect(found).toMatchObject({ datasetId: "hspf", fieldSize: 3, maxMatches: 10 });
  });

  it("returns null for an unknown team, a lecture or a missing label", () => {
    expect(findVideoTeamProfile(datasets, 2, "Nowhere High ZZ")).toBeNull();
    expect(findVideoTeamProfile(datasets, "Lecture", "College Prep FS")).toBeNull();
    expect(findVideoTeamProfile(datasets, 2, "")).toBeNull();
  });
});

describe("schoolLevels", () => {
  it("treats college policy entries as college and every other dataset as high school", () => {
    expect(schoolLevels([{ datasetId: "cpd" }])).toEqual({ college: true, highSchool: false });
    expect(schoolLevels([{ datasetId: "hscx" }, { datasetId: "hspf" }])).toEqual({ college: false, highSchool: true });
    expect(schoolLevels([{ datasetId: "cpd" }, { datasetId: "hsld" }])).toEqual({ college: true, highSchool: true });
  });

  it("reads the name when the school has no ranked entries", () => {
    expect(schoolLevels([], "University of Texas - Austin")).toEqual({ college: true, highSchool: false });
    expect(schoolLevels([], "Boston College")).toEqual({ college: true, highSchool: false });
    expect(schoolLevels([], "Austin High School")).toEqual({ college: false, highSchool: true });
    expect(schoolLevels([], "College Prep")).toEqual({ college: false, highSchool: true });
  });
});
