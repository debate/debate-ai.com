/**
 * @fileoverview Pins that a school's full official name, its " - Campus"
 * form, and common nicknames and typos resolve to the same logo as the short
 * name, while a different campus of a system does not borrow its logo.
 */

import { describe, it, expect } from "vite-plus/test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as schoolIcons from "@debate-ai/icons/schools";
import { WORDMARK_ROWS } from "../../school-rank/src/data/wordmarks";
import { getCollegeWordmark, getHighSchoolWordmark, getSchoolLogo, HIGH_SCHOOL_LOGO_KEYS, SCHOOL_LOGO_MAP } from "../src/leaderboard/lib/schoolLogos";

/** The `@handle` slug a school page lives at (`schoolSeasonKey` / `profileSlug`). */
const handleOf = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** College/HS wordmarks live in `@debate-ai/school-rank/wordmarks`; orgs stay in debate-icons. */
const SCHOOL_PNGS = ["colleges", "high-schools"].flatMap((folder) =>
  readdirSync(fileURLToPath(new URL(`../../school-rank/${folder}`, import.meta.url)))
    .filter((file) => file.endsWith(".png"))
    .map((file) => file.replace(/\.png$/, "")),
);

describe("getSchoolLogo", () => {
  it("lists exactly the high school pngs as high school wordmark keys", () => {
    const highSchoolPngs = readdirSync(fileURLToPath(new URL("../../school-rank/high-schools", import.meta.url)))
      .filter((file) => file.endsWith(".png"))
      .map((file) => file.replace(/\.png$/, ""));
    expect(highSchoolPngs.length).toBe(HIGH_SCHOOL_LOGO_KEYS.size);
    for (const key of HIGH_SCHOOL_LOGO_KEYS) expect(SCHOOL_LOGO_MAP[key], key).toBeTruthy();
    for (const png of highSchoolPngs) expect(getHighSchoolWordmark(png.replace(/-/g, " ")), png).toBeTruthy();
  });

  it("gives a bare league school name its high school wordmark, never a college's", () => {
    expect(getHighSchoolWordmark("Nueva")).toBe(getSchoolLogo("Nueva"));
    expect(getHighSchoolWordmark("Stuyvesant")).toBe(getSchoolLogo("Stuyvesant High School"));
    expect(getHighSchoolWordmark("Stuyvesant")).toBeTruthy();
    expect(getHighSchoolWordmark("Berkeley")).toBe(getSchoolLogo("Berkeley High School"));
    expect(getHighSchoolWordmark("Berkeley")).not.toBe(getSchoolLogo("Berkeley"));
    expect(getHighSchoolWordmark("Berkeley Prep")).toBe(getSchoolLogo("Berkeley Preparatory School"));
    expect(getHighSchoolWordmark("Berkeley Prep")).not.toBe(getSchoolLogo("Berkeley"));
    for (const college of ["Redlands", "Liberty", "Kansas", "Georgia", "Menlo-Atherton", ""]) {
      expect(getHighSchoolWordmark(college), college).toBeNull();
    }
    expect(getHighSchoolWordmark(null)).toBeNull();
  });

  it("gives a college its college wordmark, never a high school's", () => {
    expect(getCollegeWordmark("UC Berkeley")).toBe(getSchoolLogo("UC Berkeley"));
    expect(getCollegeWordmark("Macalester College")).toBe(getSchoolLogo("Macalester"));
    expect(getCollegeWordmark("California State University Long Beach")).toBe(getSchoolLogo("CSU Long Beach"));
    expect(getCollegeWordmark("University of Texas")).toBe(getSchoolLogo("Texas"));
    expect(getCollegeWordmark("Berkeley")).toBe(getSchoolLogo("UC Berkeley"));
    expect(getCollegeWordmark("Berkeley")).not.toBe(getHighSchoolWordmark("Berkeley"));
    for (const name of ["Nueva", "Stuyvesant", "Loyola", "Stanford University", ""]) {
      expect(getCollegeWordmark(name), name).toBeNull();
    }
    expect(getCollegeWordmark(null)).toBeNull();
  });

  it("gives Berkeley Preparatory School its own logo, not Cal's", () => {
    expect(getSchoolLogo("Berkeley Preparatory School")).toBeTruthy();
    expect(getSchoolLogo("Berkeley Prep")).toBe(getSchoolLogo("Berkeley Preparatory School"));
    expect(getSchoolLogo("Berkeley Preparatory School")).not.toBe(getSchoolLogo("Berkeley"));
    expect(getSchoolLogo("Berkeley")).not.toBeNull();
  });

  it("doesn't give Louisville High School the University of Louisville's logo", () => {
    expect(getSchoolLogo("Louisville High School")).toBeNull();
    expect(getSchoolLogo("University of Louisville")).toBe(getSchoolLogo("Louisville"));
    expect(getSchoolLogo("UofL")).toBe(getSchoolLogo("Louisville"));
  });

  it.each([
    ["Montgomery Bell Academy (TN)", "Montgomery Bell"],
    ["The Westminster Schools (GA)", "Westminster"],
    ["Greenhill School (TX)", "Greenhill"],
    ["Glenbrook North High School (IL)", "Glenbrook North"],
    ["St. Mark's School of Texas (TX)", "St. Marks"],
    ["New Trier High School (IL)", "New Trier"],
    ["Bronx High School of Science (NY)", "Bronx"],
    ["University of Kansas", "Kansas"],
    ["California State University - Long Beach", "CSU Long Beach"],
    ["CSULB", "CSU Long Beach"],
    ["University of California - Berkeley", "UC Berkeley"],
    ["Cal", "UC Berkeley"],
    ["Berkeley", "UC Berkeley"],
    ["Western Kentucky University", "Western Kentucky"],
    ["Michigan State University", "Michigan State"],
    ["University of Michigan", "Michigan"],
    ["Dartmouth College", "Dartmouth"],
    ["Emory University", "Emory"],
    ["Georgetown University", "Georgetown"],
    ["Harvard University", "Harvard"],
    ["Northwestern University", "Northwestern"],
    ["University of Iowa", "Iowa"],
    ["Kentcuky", "Kentucky"],
    ["Wake", "Wake Forest"],
    ["Wake Forest University", "Wake Forest"],
    ["University of Texas - Austin", "Texas"],
    ["University of Texas at Austin", "Texas"],
    ["University of Texas at Dallas", "UT Dallas"],
    ["OU", "Oklahoma"],
    ["St Mark's School of Texas", "St. Marks"],
    ["St. Mark’s School of Texas", "St. Marks"],
    ["Bronx Science", "Bronx"],
    ["Bronx High School of Science", "Bronx"],
    ["The Bronx HS of Science", "Bronx"],
    ["Liberty University", "Liberty"],
    ["Lynbrook High School", "Lynbrook"],
    ["Lynbrook HS", "Lynbrook"],
    ["Plano West Senior High School", "Plano West"],
    ["USC", "Southern California"],
    ["University of Southern California", "Southern California"],
    ["Walter Payton College Prep", "Walter Payton"],
    ["Payton", "Walter Payton"],
    ["Montgomery Bell Academy", "Montgomery Bell"],
    ["MBA", "Montgomery Bell"],
    ["Glenbrook North High School", "Glenbrook North"],
    ["GBS", "Glenbrook South"],
    ["Harvard-Westlake School", "Harvard Westlake"],
    ["The Harker School", "Harker"],
    ["The Blake School", "Blake"],
    ["The Westminster Schools", "Westminster"],
    ["New Trier Township High School", "New Trier"],
    ["Strake Jesuit College Preparatory", "Strake Jesuit"],
    ["The College Preparatory School", "College Prep"],
    ["Marlborough School", "Marlborough"],
    ["Greenhill School", "Greenhill"],
    ["University of KY", "Kentucky"],
    ["UK", "Kentucky"],
    ["WFU", "Wake Forest"],
    ["University of Redlands", "Redlands"],
    ["George Mason University", "George Mason"],
    ["GMU", "George Mason"],
    ["University of Houston", "Houston"],
    ["Macalester College", "Macalester"],
    ["University of North Texas", "North Texas"],
    ["UNT", "North Texas"],
    ["Loyola University Chicago", "Loyola Chicago"],
    ["Loyola University - Chicago (IL)", "Loyola Chicago"],
    ["Whitney Young Magnet High School", "Whitney Young"],
    ["Whitney M. Young Magnet High School", "Whitney Young"],
  ])("resolves %s like %s", (long, short) => {
    expect(getSchoolLogo(short)).toBeTruthy();
    expect(getSchoolLogo(long)).toBe(getSchoolLogo(short));
  });

  it.each(SCHOOL_PNGS)("maps the %s.png logo", (name) => {
    expect(Object.values(SCHOOL_LOGO_MAP).length).toBeGreaterThan(0);
    expect(getSchoolLogo(name.replace(/-/g, " "))).toBeTruthy();
  });

  it("gives every school png its own map entry", () => {
    const missing = SCHOOL_PNGS.filter((name) => !getSchoolLogo(name));
    expect(missing).toEqual([]);
  });

  it.each([
    ["st-mark-s-school-of-texas", "St. Marks"],
    ["st-mark-s-school-of-texas-tx", "St. Marks"],
    ["st-mark-s", "St. Marks"],
    ["st-marks", "St. Marks"],
  ])("resolves the @%s handle like %s", (handle, short) => {
    expect(getSchoolLogo(short)).toBeTruthy();
    expect(getSchoolLogo(handle)).toBe(getSchoolLogo(short));
  });

  it("finds a logo from the @handle of every wordmark school", () => {
    const missing = WORDMARK_ROWS.filter(([, , name]) => !getSchoolLogo(handleOf(name))).map(([, , name]) => name);
    expect(missing).toEqual([]);
  });

  it("keeps another campus of a system off the flagship's logo", () => {
    expect(getSchoolLogo("University of Texas - Dallas")).toBe(getSchoolLogo("UT Dallas"));
    expect(getSchoolLogo("University of Texas - Dallas")).not.toBe(getSchoolLogo("Texas"));
    expect(getSchoolLogo("Old School Swing")).toBeNull();
    expect(getSchoolLogo("Kansas State")).toBeNull();
    expect(getSchoolLogo("Boston College")).toBeNull();
    expect(getSchoolLogo("Liberty Christian")).toBeNull();
    // Georgetown Day (DC) must not borrow Georgetown University's logo.
    expect(getSchoolLogo("Georgetown Day School (DC)")).toBeNull();
    expect(getSchoolLogo("Pace Academy (GA)")).toBe(getSchoolLogo("Pace"));
    expect(getSchoolLogo("Pace Academy (GA)")).toBeTruthy();
  });

  it.each(["Loyola", "Loyola (CA)", "Loyola High School", "Loyola Marymount"])(
    "keeps %s off Loyola Chicago's logo",
    (name) => {
      expect(getSchoolLogo(name)).not.toBe(getSchoolLogo("Loyola Chicago"));
    },
  );

  it("shows Loyola High School's own logo for plain Loyola", () => {
    expect(getSchoolLogo("Loyola")).toBeTruthy();
    expect(getSchoolLogo("Loyola Marymount")).toBeNull();
  });
});

describe("@debate-ai/icons/schools", () => {
  const pascalCase = (slug: string) =>
    slug.replace(/(?:^|-)(\w)/g, (_, letter: string) => letter.toUpperCase());

  it("resolves every schools.ts png import from debate-icons' current folder", () => {
    const schoolsTs = fileURLToPath(
      new URL("../../../platform/debate-icons/schools.ts", import.meta.url),
    );
    const schoolsDir = dirname(schoolsTs);
    const imports = [
      ...readFileSync(schoolsTs, "utf8").matchAll(/from "([^"]+\.png)"/g),
    ].map((match) => match[1]!);
    expect(imports.length).toBeGreaterThan(0);
    for (const specifier of imports) {
      expect(existsSync(join(schoolsDir, specifier)), specifier).toBe(true);
    }
  });

  it.each([
    ...["colleges", "high-schools"].flatMap((folder) =>
      readdirSync(fileURLToPath(new URL(`../../school-rank/${folder}`, import.meta.url)))
        .filter((file) => file.endsWith(".png"))
        .map((file) => [folder, file.replace(/\.png$/, "")]),
    ),
    ...readdirSync(fileURLToPath(new URL(`../../../platform/debate-icons/organizations`, import.meta.url)))
      .filter((file) => file.endsWith(".png"))
      .map((file) => ["organizations", file.replace(/\.png$/, "")]),
  ])("exports %s/%s.png by name", (_folder, name) => {
    const exportName = name === "debate-ai" ? "IconOrgDebateAi" : `IconSchool${pascalCase(name)}`;
    expect(schoolIcons[exportName as keyof typeof schoolIcons]).toBeTruthy();
  });
});
