/**
 * @fileoverview School → debate-format inference from the rankings lists.
 */
import { describe, expect, it } from "vite-plus/test";
import {
  formatsForSchool,
  inferStyleFromSchools,
  schoolFromTeamLabel,
} from "../../../src/lib/videos/school-format";

describe("schoolFromTeamLabel", () => {
  it("strips a trailing entry code", () => {
    expect(schoolFromTeamLabel("Harker AB")).toBe("Harker");
    expect(schoolFromTeamLabel("Michigan BS")).toBe("Michigan");
  });

  it("reads a long name ahead of debaters", () => {
    expect(schoolFromTeamLabel("Michigan Barrett & Song")).toBe("Michigan");
  });

  it("returns null for empty input", () => {
    expect(schoolFromTeamLabel("")).toBeNull();
    expect(schoolFromTeamLabel(null)).toBeNull();
  });
});

describe("formatsForSchool", () => {
  it("finds college policy schools on the NDT list", () => {
    expect(formatsForSchool("Michigan")).toContain("ndt");
    expect(formatsForSchool("Northwestern")).toContain("ndt");
  });

  it("finds high-school Policy / PF / LD schools", () => {
    expect(formatsForSchool("Greenhill")).toEqual(expect.arrayContaining(["vcx"]));
  });
});

describe("inferStyleFromSchools", () => {
  it("infers college policy when both teams are NDT schools", () => {
    const result = inferStyleFromSchools("Michigan BS", "Emory GY");
    expect(result.confidence).toBe("unique");
    expect(result.style).toBe(4);
    expect(result.formats).toContain("ndt");
  });

  it("infers high-school Policy for VCX-only pairings when unique", () => {
    // Greenhill is a well-known CX school on the VCX list.
    const result = inferStyleFromSchools("Greenhill AB", "Greenhill CD");
    expect(result.schools[0]?.formats).toContain("vcx");
  });

  it("returns none when no school can be read", () => {
    expect(inferStyleFromSchools(null, null)).toMatchObject({
      style: null,
      confidence: "none",
      schools: [],
    });
  });
});
