/**
 * @fileoverview Per-visit caches for school logos, normalized school names,
 * and team display parts — the metadata the rankings table looks up per row.
 */
import { afterEach, describe, expect, it } from "vite-plus/test";
import { getSchoolLogo } from "../src/leaderboard/lib/schoolLogos";
import { teamDisplayParts } from "../src/team-display";
import { normalizeSchool } from "../src/team-lookup";
import {
  clearTeamMetadataCache,
  readCachedNormalizedSchool,
  readCachedSchoolLogo,
  readCachedTeamDisplayParts,
  teamDisplayPartsCacheKey,
} from "../src/team-metadata-cache";

afterEach(() => {
  clearTeamMetadataCache();
});

describe("team metadata cache", () => {
  it("caches normalizeSchool results", () => {
    expect(readCachedNormalizedSchool("Glenbrook North")).toBeUndefined();
    expect(normalizeSchool("Glenbrook North")).toBe("glenbrook north");
    expect(readCachedNormalizedSchool("Glenbrook North")).toBe("glenbrook north");
    expect(normalizeSchool("Glenbrook North")).toBe("glenbrook north");
  });

  it("caches getSchoolLogo hits and misses", () => {
    expect(readCachedSchoolLogo("Harker")).toBeUndefined();
    const logo = getSchoolLogo("Harker");
    expect(logo).not.toBeNull();
    expect(readCachedSchoolLogo("Harker")).toBe(logo);
    expect(getSchoolLogo("Harker")).toBe(logo);

    expect(getSchoolLogo("Definitely Not A Real School XYZ")).toBeNull();
    expect(readCachedSchoolLogo("Definitely Not A Real School XYZ")).toBeNull();
  });

  it("caches teamDisplayParts by school, name and label", () => {
    const input = { school: "Harker", name: "Le & Luo" };
    const key = teamDisplayPartsCacheKey(input);
    expect(readCachedTeamDisplayParts(key)).toBeUndefined();
    const parts = teamDisplayParts(input);
    expect(parts).toEqual({ school: "Harker", debaters: "Le & Luo" });
    expect(readCachedTeamDisplayParts(key)).toEqual(parts);
    expect(teamDisplayParts(input)).toBe(parts);
  });
});
