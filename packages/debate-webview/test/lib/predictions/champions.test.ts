import { describe, expect, it } from "vitest";
import { findChampion, loadChampionResults } from "../../../src/lib/predictions/champions";

describe("champions", () => {
  const results = loadChampionResults();

  it("lists the NDT champion for college policy and the TOC winner for each high school division", () => {
    const latest = (tournament: string, dataset: string) =>
      results.filter((r) => r.tournament === tournament && r.dataset === dataset).sort((a, b) => b.year - a.year)[0];
    expect(latest("ndt", "cpd")?.champion).toMatch(/ - | – /);
    for (const dataset of ["hscx", "hsld", "hspf"]) expect(latest("toc", dataset)?.year).toBeGreaterThanOrEqual(2026);
    expect(results.every((r) => ["ndt", "toc"].includes(r.tournament))).toBe(true);
  });

  it("finds a champion by tournament, division and year, or null", () => {
    const sample = [{ tournament: "toc", dataset: "hspf", year: 2027, champion: "X - A & B" }];
    expect(findChampion(sample, "toc", "hspf", 2027)).toBe("X - A & B");
    expect(findChampion(sample, "toc", "hspf", 2026)).toBeNull();
    expect(findChampion(sample, "ndt", "cpd", 2027)).toBeNull();
  });
});
