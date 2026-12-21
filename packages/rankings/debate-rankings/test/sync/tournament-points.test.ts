import { describe, expect, it } from "vite-plus/test";
import {
  diversityMultiplier,
  entryCapForDivision,
  prelimWinsMultiplier,
  roundTournamentPoints,
  schoolPointsForPerformance,
  scoreTournamentPoints,
} from "../../src/sync/tournament-points";

describe("tournament points formula", () => {
  it("matches the published Glenbrooks example and rounds 517.5 to 518", () => {
    const score = scoreTournamentPoints({
      division: "PF",
      entries: 125,
      schoolCount: 16,
      prelimWins: 5,
      finish: "champion",
      level: "high-school",
    });
    expect(score).toMatchObject({
      cappedEntries: 125,
      dtm: 2,
      pwm: 0.9,
      esm: 2.3,
      weight: 250,
      points: 518,
      unpublished: [],
    });
    expect(roundTournamentPoints(517.5)).toBe(518);
    expect(schoolPointsForPerformance({
      division: "Public Forum",
      entries: 200,
      schoolCount: 20,
      prelimWins: 5,
      finish: "champion",
    })).toBe(518);
  });

  it("caps Policy at 80, LD at 100 and PF at 125, and leaves other formats uncapped", () => {
    expect(entryCapForDivision("College Policy")).toBe(80);
    expect(entryCapForDivision("LD")).toBe(100);
    expect(entryCapForDivision("PF")).toBe(125);
    expect(entryCapForDivision("World Schools")).toBeNull();
    expect(
      scoreTournamentPoints({
        division: "Policy",
        entries: 120,
        schoolCount: 16,
        prelimWins: 6,
        finish: "prelims",
        level: "college",
      }).points,
    ).toBe(160);
  });

  it("uses only the confirmed DTM and PWM tiers", () => {
    expect(diversityMultiplier(1)).toBe(1);
    expect(diversityMultiplier(2)).toBe(1);
    expect(diversityMultiplier(3)).toBeNull();
    expect(diversityMultiplier(15)).toBeNull();
    expect(diversityMultiplier(16)).toBe(2);
    expect(prelimWinsMultiplier(1)).toBe(0.2);
    expect(prelimWinsMultiplier(5)).toBe(0.9);
    expect(prelimWinsMultiplier(6)).toBe(1);
    expect(prelimWinsMultiplier(0)).toBeNull();
    expect(prelimWinsMultiplier(4)).toBeNull();
  });

  it("leaves a result unscored when a multiplier is unpublished", () => {
    expect(
      scoreTournamentPoints({
        division: "LD",
        entries: 40,
        schoolCount: 8,
        prelimWins: 5,
        finish: "finalist",
      }),
    ).toMatchObject({ points: null, unpublished: ["DTM for 3–15 schools"] });
    expect(
      scoreTournamentPoints({
        division: "LD",
        entries: 40,
        schoolCount: 16,
        prelimWins: 4,
        finish: "finalist",
      }).points,
    ).toBeNull();
    expect(
      scoreTournamentPoints({
        division: "LD",
        entries: 40,
        schoolCount: 16,
        prelimWins: 5,
        finish: "doubleOctofinalist",
      }).unpublished,
    ).toEqual(["ESM for doubleOctofinalist"]);
  });

  it("scores the confirmed ESM values, including a clear with no elim win", () => {
    const base = { division: "Novice", entries: 10, schoolCount: 2, prelimWins: 6 };
    expect(scoreTournamentPoints({ ...base, finish: "prelims" }).points).toBe(10);
    expect(scoreTournamentPoints({ ...base, finish: "cleared" }).points).toBe(11);
    expect(scoreTournamentPoints({ ...base, finish: "octofinalist" }).points).toBe(12);
    expect(scoreTournamentPoints({ ...base, finish: "quarterfinalist" }).points).toBe(14);
    expect(scoreTournamentPoints({ ...base, finish: "semifinalist" }).points).toBe(16);
    expect(scoreTournamentPoints({ ...base, finish: "finalist" }).points).toBe(18);
    expect(scoreTournamentPoints({ ...base, finish: "champion" }).points).toBe(23);
  });
});
