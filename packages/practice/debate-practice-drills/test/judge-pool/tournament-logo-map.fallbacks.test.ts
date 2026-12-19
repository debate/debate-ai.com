/**
 * @fileoverview The tournament logo lookup's own fallbacks, with the shared
 * school-logo lookup finding nothing and the icon imports shaped the way a
 * bundler gives them (image objects with a `src`).
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@debate-ai/rankings/src/leaderboard/lib/schoolLogos", () => ({ getSchoolLogo: () => null }));
vi.mock("@debate-ai/icons/schools", async (importOriginal) => {
  const original = (await importOriginal()) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(original).map(([name, value]) => [name, { src: `/static/${name}.png`, original: value }]));
});

import { TOURNAMENT_LOGO_MAP, getTournamentLogo } from "../../src/judge-pool/tournament-logo-map";

describe("getTournamentLogo fallbacks (no school lookup match)", () => {
  const removed: [string, string | unknown][] = [];
  afterEach(() => {
    for (const [key, value] of removed.splice(0)) TOURNAMENT_LOGO_MAP[key] = value as string;
  });
  const without = (...keys: string[]) => {
    for (const key of keys) {
      removed.push([key, TOURNAMENT_LOGO_MAP[key]!]);
      delete TOURNAMENT_LOGO_MAP[key];
    }
  };

  it("unwraps bundler image objects to their src", () => {
    expect(TOURNAMENT_LOGO_MAP["harvard"]).toBe("/static/IconSchoolHarvard.png");
    expect(getTournamentLogo("Harvard Invitational")).toBe("/static/IconSchoolHarvard.png");
  });

  it("finds a school by keyword in the tournament name", () => {
    const cases: [string, string][] = [
      ["Big St Marks Weekend", "IconSchoolStMarksSchoolOfTexas"],
      ["Big St. Marks Weekend", "IconSchoolStMarksSchoolOfTexas"],
      ["Big st-marks weekend", "IconSchoolStMarksSchoolOfTexas"],
      ["The Glenbrook South Special Event", "IconSchoolGlenbrookSouth"],
      ["The Glenbrook North Special Event", "IconSchoolGlenbrookNorth"],
      ["A Glenbrook Special Event", "IconSchoolGlenbrookNorth"],
      ["Harvard westlake Special Event", "IconSchoolHarvardWestlake"],
      ["The College Prep Special Event", "IconSchoolCollegePrep"],
      ["The CSU Long Beach Special Event", "IconSchoolCsuLongBeach"],
      ["The Cal State Long Beach Special Event", "IconSchoolCsuLongBeach"],
      ["The New Trier Special Event", "IconSchoolNewTrier"],
      ["Special Trevian Event", "IconSchoolNewTrier"],
      ["The Strake Special Event", "IconSchoolStrakeJesuit"],
      ["The Western Kentucky Special Event", "IconSchoolWesternKentucky"],
      ["The UC Berkeley Special Event", "IconSchoolUcBerkeley"],
      ["Berkeley Special Event", "IconSchoolUcBerkeley"],
    ];
    for (const [name, icon] of cases) expect(getTournamentLogo(name), name).toBe(`/static/${icon}.png`);
  });

  it("returns null for an unknown tournament", () => {
    expect(getTournamentLogo("Apple Valley Special Event")).toBeNull();
  });

  it("falls through the alias chains when a mapped key is missing, ending in null", () => {
    without("emory");
    expect(getTournamentLogo("The Barkley Special")).toBe(TOURNAMENT_LOGO_MAP["barkley"]);
    without("barkley");
    expect(getTournamentLogo("The Barkley Special")).toBeNull();

    without("shirley");
    expect(getTournamentLogo("Fancy Shirley Special")).toBeNull();

    without("st-marks");
    expect(getTournamentLogo("Big St Marks Weekend")).toBe(TOURNAMENT_LOGO_MAP["st-marks-school-of-texas"]);
    without("st-marks-school-of-texas");
    expect(getTournamentLogo("Big St Marks Weekend")).toBeNull();

    without("glenbrook-south", "glenbrook-north", "harvard-westlake", "college-prep", "csu-long-beach");
    for (const name of [
      "The Glenbrook South Special Event",
      "The Glenbrook North Special Event",
      "A Glenbrook Special Event",
      "Harvard westlake Special Event",
      "The College Prep Special Event",
      "The CSU Long Beach Special Event",
    ]) {
      expect(getTournamentLogo(name), name).toBeNull();
    }

    without("new-trier", "strake-jesuit", "western-kentucky", "uc-berkeley");
    for (const name of ["The New Trier Special Event", "The Strake Special Event", "The Western Kentucky Special Event", "Berkeley Special Event"]) {
      expect(getTournamentLogo(name), name).toBeNull();
    }
  });
});
