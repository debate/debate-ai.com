/**
 * @fileoverview A win/loss alone counts as a decision, and the revealed
 * decision reads as who won plus the ballot count.
 */

import { describe, expect, it } from "vite-plus/test";
import { ballotCount, decisionSummary, hasDecision, judgesListedInDecision } from "../src/lib/decision-summary";

describe("hasDecision", () => {
  it("is true for a recorded winner even without decision text", () => {
    expect(hasDecision(true, null)).toBe(true);
    expect(hasDecision(false, undefined)).toBe(true);
    expect(hasDecision(null, "2-1")).toBe(true);
  });

  it("is false with neither a winner nor text", () => {
    expect(hasDecision(null, null)).toBe(false);
    expect(hasDecision(undefined, "  ")).toBe(false);
  });
});

describe("decisionSummary", () => {
  it("names the winner and the ballots, dropping a repeated side", () => {
    expect(decisionSummary(true, "3-0 Aff")).toBe("Aff  3-0");
    expect(decisionSummary(false, "Neg 2–1")).toBe("Neg  2-1");
  });

  it("names just the winner for a win/loss with no ballots", () => {
    expect(decisionSummary(false, null)).toBe("Neg");
    expect(decisionSummary(true, "W", { aff: "Harker LL (Aff)" })).toBe("Harker LL (Aff)");
  });

  it("falls back to the stored text without a recorded winner", () => {
    expect(decisionSummary(null, "2-1")).toBe("2-1");
    expect(decisionSummary(null, null)).toBeNull();
  });

  it("reads the ballot count", () => {
    expect(ballotCount("Aff on a 2-1")).toBe("2-1");
    expect(ballotCount("Aff")).toBeNull();
  });
});

describe("judgesListedInDecision", () => {
  it("reads YouTube-sync decision text with a leading squirrel star", () => {
    expect(judgesListedInDecision("2-1 (Smith, Jones, *Lee)")).toEqual({
      judges: "Smith, Jones, Lee",
      squirrels: "Lee",
    });
  });

  it("reads trailing CDR-style stars and unanimous panels", () => {
    expect(judgesListedInDecision("3-2 (Ann*, Bo, Cy, Dee*, Eve)")).toEqual({
      judges: "Ann, Bo, Cy, Dee, Eve",
      squirrels: "Ann, Dee",
    });
    expect(judgesListedInDecision("Unanimous (Smith, Lee)")).toEqual({
      judges: "Smith, Lee",
      squirrels: "",
    });
  });

  it("leaves squirrels unknown when stars don't match the minority", () => {
    expect(judgesListedInDecision("3-0 (A*, B, C)").squirrels).toBeNull();
    expect(judgesListedInDecision("2-1")).toEqual({ judges: null, squirrels: null });
    expect(judgesListedInDecision(null)).toEqual({ judges: null, squirrels: null });
  });
});
