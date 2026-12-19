import { describe, expect, it, vi } from "vite-plus/test";

// rating-offset pulls in generated sync-data JSON; a linear stand-in keeps this a pure-math test.
vi.mock("../src/rating-offset", () => ({ eloFromSiteRating: (site: number) => 1000 + site * 10 }));

import {
  majorityProbability,
  simulateMatchup,
  simulateRounds,
  upstreamRating,
  winProbability,
} from "../src/match-simulation";

const team = (rating: number, deviation = 100) => ({ rating, deviation });

describe("winProbability", () => {
  it("is 0.5 for identical teams", () => {
    expect(winProbability(team(50), team(50))).toBeCloseTo(0.5, 12);
  });

  it("favours the higher rating and is bounded in (0, 1)", () => {
    const p = winProbability(team(80), team(40));
    expect(p).toBeGreaterThan(0.5);
    expect(p).toBeLessThan(1);
    expect(winProbability(team(40), team(80))).toBeLessThan(0.5);
  });

  it("is monotonic in the rating gap", () => {
    const small = winProbability(team(55), team(50));
    const big = winProbability(team(70), team(50));
    expect(big).toBeGreaterThan(small);
  });

  it("flattens toward 0.5 when the opponent is more uncertain", () => {
    const sure = winProbability(team(80), team(40, 30));
    const unsure = winProbability(team(80), team(40, 350));
    expect(unsure).toBeLessThan(sure);
    expect(unsure).toBeGreaterThan(0.5);
  });

  it("matches the closed form", () => {
    const a = team(70);
    const b = team(45, 200);
    const gap = (upstreamRating(a.rating) - upstreamRating(b.rating)) / 173.7178;
    const phi = 200 / 173.7178;
    const g = 1 / Math.sqrt(1 + (3 * phi * phi) / Math.PI ** 2);
    expect(winProbability(a, b)).toBeCloseTo(1 / (1 + Math.exp(-g * gap)), 12);
  });
});

describe("majorityProbability", () => {
  it("is p for a single ballot", () => {
    expect(majorityProbability(0.7, 1)).toBeCloseTo(0.7, 12);
  });

  it("matches the hand-computed best-of-3 and best-of-5", () => {
    expect(majorityProbability(0.6, 3)).toBeCloseTo(0.648, 10);
    expect(majorityProbability(0.6, 5)).toBeCloseTo(0.68256, 10);
  });

  it("rounds an even panel up to the next odd number", () => {
    expect(majorityProbability(0.6, 2)).toBeCloseTo(majorityProbability(0.6, 3), 12);
    expect(majorityProbability(0.6, 4)).toBeCloseTo(majorityProbability(0.6, 5), 12);
  });

  it("treats zero, negative and fractional panels as a single ballot", () => {
    expect(majorityProbability(0.3, 0)).toBeCloseTo(0.3, 12);
    expect(majorityProbability(0.3, -7)).toBeCloseTo(0.3, 12);
    expect(majorityProbability(0.3, 1.9)).toBeCloseTo(0.3, 12);
  });

  it("handles the certain and impossible extremes", () => {
    expect(majorityProbability(0, 5)).toBe(0);
    expect(majorityProbability(1, 5)).toBe(1);
  });

  it("is symmetric: p and 1-p sum to 1", () => {
    expect(majorityProbability(0.35, 7) + majorityProbability(0.65, 7)).toBeCloseTo(1, 12);
  });

  it("amplifies an edge as the panel grows", () => {
    expect(majorityProbability(0.6, 5)).toBeGreaterThan(majorityProbability(0.6, 3));
    expect(majorityProbability(0.4, 5)).toBeLessThan(majorityProbability(0.4, 3));
  });
});

describe("simulateRounds", () => {
  it("counts wins from the injected random source", () => {
    const seq = [0.1, 0.9, 0.4, 0.5];
    let i = 0;
    const r = simulateRounds(0.5, 4, () => seq[i++]);
    expect(r).toEqual({ rounds: 4, aWins: 2, bWins: 2 });
  });

  it("never lets a draw equal to p count as an a win", () => {
    expect(simulateRounds(0.5, 3, () => 0.5).aWins).toBe(0);
  });

  it("handles p of 0 and 1", () => {
    expect(simulateRounds(0, 10, () => 0).aWins).toBe(0);
    expect(simulateRounds(1, 10, () => 0.999999).aWins).toBe(10);
  });

  it("clamps negative rounds to zero and floors fractions", () => {
    expect(simulateRounds(0.5, -3)).toEqual({ rounds: 0, aWins: 0, bWins: 0 });
    expect(simulateRounds(1, 2.9, () => 0).rounds).toBe(2);
  });

  it("always has aWins + bWins === rounds", () => {
    const r = simulateRounds(0.37, 101);
    expect(r.aWins + r.bWins).toBe(101);
  });
});

describe("simulateMatchup", () => {
  it("is internally consistent", () => {
    const m = simulateMatchup(team(75), team(55));
    expect(m.aWin + m.bWin).toBeCloseTo(1, 12);
    expect(m.aPanel5).toBeGreaterThan(m.aPanel3);
    expect(m.aPanel3).toBeGreaterThan(m.aWin);
    expect(m.ratingGap).toBeGreaterThan(0);
  });

  it("gives an even matchup 0.5 everywhere and a zero gap", () => {
    const m = simulateMatchup(team(60), team(60));
    expect(m.aWin).toBeCloseTo(0.5, 12);
    expect(m.aPanel3).toBeCloseTo(0.5, 12);
    expect(m.aPanel5).toBeCloseTo(0.5, 12);
    expect(m.ratingGap).toBe(0);
  });

  it("negates the gap when the teams swap", () => {
    const ab = simulateMatchup(team(80), team(50));
    const ba = simulateMatchup(team(50), team(80));
    expect(ab.ratingGap).toBeCloseTo(-ba.ratingGap, 9);
  });
});
