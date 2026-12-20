/** Unit tests for `round/judge-rubric` — scoring math and scorecard text. */

import { describe, expect, it } from "vite-plus/test";

import {
  JUDGE_CATEGORIES,
  clampScore,
  defaultJudgeScores,
  judgeDisplayName,
  judgeRadarPoints,
  judgeScorecardText,
  listedJudges,
  normalizeJudgeScores,
  totalJudgeLabel,
  totalJudgeScore,
} from "../src/round/judge-rubric";

describe("judge rubric", () => {
  it("has three categories and defaults every one to 3 (9/15)", () => {
    expect(JUDGE_CATEGORIES.map((c) => c.title)).toEqual(["Flowing", "Decision", "Feedback"]);
    expect(totalJudgeScore(defaultJudgeScores())).toBe(9);
  });

  it("clamps and rounds scores, defaulting garbage to 3", () => {
    expect(clampScore(9)).toBe(5);
    expect(clampScore(0)).toBe(1);
    expect(clampScore("4")).toBe(4);
    expect(clampScore(2.6)).toBe(3);
    expect(clampScore("x")).toBe(3);
    expect(clampScore(undefined)).toBe(3);
  });

  it("repairs partial or corrupt stored scores", () => {
    expect(normalizeJudgeScores(undefined)).toEqual(defaultJudgeScores());
    expect(normalizeJudgeScores({ flowing: 5, decision: "nope", feedback: 99 })).toEqual({
      ...defaultJudgeScores(),
      flowing: 5,
      decision: 3,
      feedback: 5,
    });
  });

  it("labels totals at the documented thresholds", () => {
    expect(totalJudgeLabel(15)).toBe("Exceptional");
    expect(totalJudgeLabel(14)).toBe("Exceptional");
    expect(totalJudgeLabel(13)).toBe("Strong");
    expect(totalJudgeLabel(11)).toBe("Strong");
    expect(totalJudgeLabel(10)).toBe("Competent");
    expect(totalJudgeLabel(8)).toBe("Competent");
    expect(totalJudgeLabel(7)).toBe("Weak");
    expect(totalJudgeLabel(5)).toBe("Weak");
    expect(totalJudgeLabel(4)).toBe("Deficient");
    expect(totalJudgeLabel(3)).toBe("Deficient");
  });

  it("scores categories independently — a 5 in Flowing and 2 in Feedback", () => {
    const scores = { ...defaultJudgeScores(), flowing: 5, feedback: 2 };
    expect(judgeRadarPoints(scores).map((p) => p.score)).toEqual([5, 3, 2]);
    expect(totalJudgeScore(scores)).toBe(10);
  });

  it("lists non-blank judges and shortens emails for display", () => {
    expect(listedJudges([" judy@x.com ", "", "Pat Lee"])).toEqual(["judy@x.com", "Pat Lee"]);
    expect(listedJudges(undefined)).toEqual([]);
    expect(judgeDisplayName("judy@x.com")).toBe("judy");
    expect(judgeDisplayName("Pat Lee")).toBe("Pat Lee");
  });

  it("writes a copyable scorecard with optional notes", () => {
    const text = judgeScorecardText("judy", { ...defaultJudgeScores(), flowing: 5 }, "  Caught the drop  ");
    expect(text).toContain("Debate Judge Rubric — judy");
    expect(text).toContain("Total: 11/15 — Strong");
    expect(text).toContain("Flowing: 5/5 — Exceptional");
    expect(text).toContain("Notes: Caught the drop");
    expect(judgeScorecardText("judy", defaultJudgeScores())).not.toContain("Notes:");
  });
});
