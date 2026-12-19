import { describe, expect, it } from "vite-plus/test";
import { CAL_RESULTS, CAL_YEARS, findCalSchoolResults, type CalResult } from "../../src/sync/cal-champions";

describe("CAL_RESULTS", () => {
  it("only lists years on record, in order, with every field filled", () => {
    const years = CAL_RESULTS.map((r) => r.year);
    expect(years).toEqual([...years].sort((a, b) => a - b));
    for (const r of CAL_RESULTS) {
      expect(CAL_YEARS).toContain(r.year);
      expect(["Lincoln-Douglas", "Public Forum"]).toContain(r.event);
      expect(r.school.trim()).not.toBe("");
      expect(r.competitors.trim()).not.toBe("");
    }
    expect(new Set(CAL_RESULTS.map((r) => r.year))).toEqual(new Set(CAL_YEARS));
  });
});

describe("findCalSchoolResults", () => {
  const results: CalResult[] = [
    { year: 2017, event: "Public Forum", place: "Champion", school: "The Nueva School", competitors: "A & B" },
    { year: 2019, event: "Public Forum", place: "Champion", school: "Nueva School", competitors: "C & D" },
    { year: 2018, event: "Lincoln-Douglas", place: "Champion", school: "Lynbrook High School", competitors: "E" },
  ];

  it("groups spellings of the same school together", () => {
    const found = findCalSchoolResults("Nueva", results);
    expect(found.map((r) => r.year)).toEqual([2017, 2019]);
  });

  it("returns nothing for an unknown school", () => {
    expect(findCalSchoolResults("Nowhere Academy", results)).toEqual([]);
    expect(findCalSchoolResults("", results)).toEqual([]);
  });

  it("looks in the bundled results by default", () => {
    const first = CAL_RESULTS[0];
    expect(findCalSchoolResults(first.school).length).toBeGreaterThan(0);
  });
});
