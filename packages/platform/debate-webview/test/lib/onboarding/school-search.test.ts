import { describe, expect, it } from "vite-plus/test";
import { searchOnboardingSchools } from "../../../src/lib/onboarding/school-search";

describe("searchOnboardingSchools", () => {
  it("returns nothing for blank queries", () => {
    expect(searchOnboardingSchools("")).toEqual([]);
    expect(searchOnboardingSchools("   ")).toEqual([]);
  });

  it("finds academic schools via school-rank", () => {
    const hits = searchOnboardingSchools("harvard", 8);
    expect(hits.some((h) => /harvard/i.test(h.name) && h.source === "academic")).toBe(true);
  });

  it("includes debate ranking school names", () => {
    const hits = searchOnboardingSchools("northwestern", 20);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.name.length > 0)).toBe(true);
  });

  it("respects the limit", () => {
    expect(searchOnboardingSchools("university", 3)).toHaveLength(3);
  });
});
