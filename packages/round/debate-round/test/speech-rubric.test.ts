/** Unit tests for `round/speech-rubric` — scoring math and scorecard text. */

import { describe, expect, it } from "vite-plus/test";

import {
  RUBRIC_CATEGORIES,
  categoryScoreLabel,
  clampScore,
  defaultScores,
  formatScore,
  isValidSpeechScore,
  normalizeScores,
  radarPoints,
  scorecardText,
  totalLabel,
  totalScore,
} from "../src/round/speech-rubric";

describe("speech scorecard", () => {
  it("has four categories and defaults every one to 3.0 (12.0/20)", () => {
    expect(RUBRIC_CATEGORIES.map((c) => c.title)).toEqual([
      "Structure & Flowability",
      "Evidence & Research",
      "Reasoning & Impact",
      "Clash & Strategy",
    ]);
    expect(totalScore(defaultScores())).toBe(12);
    expect(formatScore(totalScore(defaultScores()))).toBe("12.0");
  });

  it("clamps to tenths from 1.0 to 5.0, defaulting garbage to 3.0", () => {
    expect(clampScore(9)).toBe(5);
    expect(clampScore(0)).toBe(1);
    expect(clampScore("4.3")).toBe(4.3);
    expect(clampScore(2.64)).toBe(2.6);
    expect(clampScore(2.65)).toBe(2.7);
    expect(clampScore("x")).toBe(3);
    expect(clampScore(undefined)).toBe(3);
  });

  it("accepts tenths and rejects scores off the tenth grid", () => {
    expect(isValidSpeechScore(4)).toBe(true);
    expect(isValidSpeechScore(4.3)).toBe(true);
    expect(isValidSpeechScore(2.5)).toBe(true);
    expect(isValidSpeechScore(2.55)).toBe(false);
    expect(isValidSpeechScore(0.9)).toBe(false);
    expect(isValidSpeechScore(5.1)).toBe(false);
    expect(isValidSpeechScore("4")).toBe(false);
  });

  it("repairs partial or corrupt stored scores and maps the old five-category keys", () => {
    expect(normalizeScores(undefined)).toEqual(defaultScores());
    expect(normalizeScores({ evidence: 5, clash: "nope", reasoning: 99 })).toEqual({
      ...defaultScores(),
      evidence: 5,
      clash: 3,
      reasoning: 5,
    });
    expect(
      normalizeScores({ organization: 5, evidence: 4, analysis: 2, clash: 3, presentation: 1 }),
    ).toEqual({ structure: 5, evidence: 4, reasoning: 2, clash: 3 });
  });

  it("labels totals at the documented band edges, including tenths", () => {
    expect(totalLabel(20)).toBe("Outstanding");
    expect(totalLabel(19)).toBe("Outstanding");
    expect(totalLabel(18.9)).toBe("Strong");
    expect(totalLabel(16)).toBe("Strong");
    expect(totalLabel(15.9)).toBe("Competent");
    expect(totalLabel(15.1)).toBe("Competent");
    expect(totalLabel(12)).toBe("Competent");
    expect(totalLabel(11.9)).toBe("Developing");
    expect(totalLabel(8)).toBe("Developing");
    expect(totalLabel(7.9)).toBe("Needs work");
    expect(totalLabel(4)).toBe("Needs work");
    expect(totalLabel(3.9)).toBe("Needs work");
  });

  it("keeps a category label on the floor rung until the next whole number", () => {
    const evidence = RUBRIC_CATEGORIES[1];
    expect(categoryScoreLabel(evidence, 3)).toBe("Competent");
    expect(categoryScoreLabel(evidence, 3.9)).toBe("Competent");
    expect(categoryScoreLabel(evidence, 4)).toBe("Strong");
    expect(categoryScoreLabel(evidence, 5)).toBe("Excellent");
  });

  it("scores categories independently — a 5 in Evidence and 2 in Reasoning", () => {
    const scores = { ...defaultScores(), evidence: 5, reasoning: 2 };
    expect(radarPoints(scores).map((p) => p.score)).toEqual([3, 5, 2, 3]);
    expect(totalScore(scores)).toBe(13);
  });

  it("writes a copyable scorecard with optional notes and tenth totals", () => {
    const text = scorecardText("1AC", { ...defaultScores(), evidence: 4.4 }, "  Slow down on tags  ");
    expect(text).toContain("Debate Speech Scorecard — 1AC");
    expect(text).toContain("Total: 13.4/20 — Competent");
    expect(text).toContain("Evidence & Research: 4.4/5 — Strong");
    expect(text).toContain("Judge notes: Slow down on tags");
    expect(scorecardText("1AC", defaultScores())).not.toContain("Judge notes");
  });
});
