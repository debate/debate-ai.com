/**
 * @fileoverview Pure F/P/J/S inference from career span and Tabroom grad year.
 */
import { describe, expect, it } from "vite-plus/test";
import {
  careerYearsFromFirst,
  classYearFromCareerYears,
  classYearFromGradYear,
  debaterClassYearParts,
  inferHsClassYear,
} from "../src/hs-class-year";

describe("classYearFromCareerYears / careerYearsFromFirst", () => {
  it("maps 1–4+ seasons onto F P J S", () => {
    expect(classYearFromCareerYears(1)).toBe("Freshman");
    expect(classYearFromCareerYears(2)).toBe("Sophomore");
    expect(classYearFromCareerYears(3)).toBe("Junior");
    expect(classYearFromCareerYears(4)).toBe("Senior");
    expect(classYearFromCareerYears(6)).toBe("Senior");
    expect(classYearFromCareerYears(0)).toBeNull();
  });

  it("counts inclusive years from first ranked season", () => {
    expect(careerYearsFromFirst(2024, 2027)).toBe(4);
    expect(careerYearsFromFirst(2027, 2027)).toBe(1);
    expect(careerYearsFromFirst(2028, 2027)).toBeNull();
  });
});

describe("classYearFromGradYear", () => {
  it("treats graduating this season end year as Senior", () => {
    expect(classYearFromGradYear(2027, 2027)).toBe("Senior");
    expect(classYearFromGradYear(2028, 2027)).toBe("Junior");
    expect(classYearFromGradYear(2029, 2027)).toBe("Sophomore");
    expect(classYearFromGradYear(2030, 2027)).toBe("Freshman");
    expect(classYearFromGradYear(2026, 2027)).toBeNull();
  });
});

describe("inferHsClassYear", () => {
  it("prefers Tabroom grad year over season span", () => {
    const guess = inferHsClassYear({
      debater: "Alex Smith",
      school: "Harker",
      seasons: [2027],
      gradYear: 2028,
      currentSeasonYear: 2027,
    });
    expect(guess.abbrev).toBe("J");
    expect(guess.source).toBe("mixed");
    expect(guess.confidence).toBe("high");
  });

  it("infers Senior from a four-season Extinction span", () => {
    const guess = inferHsClassYear({
      debater: "Blair Jones",
      school: "Poly Prep",
      seasons: [2024, 2025, 2026, 2027],
      currentSeasonYear: 2027,
      fullNameMatch: true,
    });
    expect(guess.classYear).toBe("Senior");
    expect(guess.abbrev).toBe("S");
    expect(guess.firstYear).toBe(2024);
    expect(guess.source).toBe("extinction-seasons");
  });

  it("treats a first appearance this season as Freshman", () => {
    const guess = inferHsClassYear({
      debater: "Casey Lee",
      school: "Greenwich",
      seasons: [2027],
      currentSeasonYear: 2027,
    });
    expect(guess.abbrev).toBe("F");
  });
});

describe("debaterClassYearParts", () => {
  it("pairs display names with full class years by last name", () => {
    expect(
      debaterClassYearParts("Yang & Smith", [
        { debater: "Amy Yang", classYear: "Junior" },
        { debater: "Blake Smith", classYear: "Senior" },
      ]),
    ).toEqual([
      { name: "Yang", classYear: "Junior" },
      { name: "Smith", classYear: "Senior" },
    ]);
  });

  it("leaves unmatched names without a class year", () => {
    expect(
      debaterClassYearParts("Yang & Smith", [{ debater: "Amy Yang", classYear: "Sophomore" }]),
    ).toEqual([
      { name: "Yang", classYear: "Sophomore" },
      { name: "Smith", classYear: null },
    ]);
  });
});
