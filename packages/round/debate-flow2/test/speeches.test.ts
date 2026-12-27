import { describe, expect, it } from "vite-plus/test";
import {
  SPEECHES,
  cellPlaceholder,
  constructiveSpeechIndex,
  getStepGuide,
  getStepsForOrder,
  oppositeSide,
  stepIndexForSpeech,
  visibleSpeechIndices,
} from "../src/speeches";

describe("PF speeches and speaking orders", () => {
  it("defines all 8 Public Forum speeches in canonical indices", () => {
    expect(SPEECHES).toHaveLength(8);
    expect(SPEECHES.map((s) => s.shortName)).toEqual([
      "Pro C",
      "Con C",
      "Pro Reb",
      "Con Reb",
      "Pro Sum",
      "Con Sum",
      "Pro FF",
      "Con FF",
    ]);
    expect(SPEECHES.map((s) => s.seconds)).toEqual([
      240, 240, 240, 240, 180, 180, 120, 120,
    ]);
  });

  it("provides 11 chronological guide steps for both ProFirst and ConFirst", () => {
    const proSteps = getStepsForOrder("ProFirst");
    const conSteps = getStepsForOrder("ConFirst");
    expect(proSteps).toHaveLength(11);
    expect(conSteps).toHaveLength(11);

    // First speaker opens with their case; second speaker's constructive follows.
    expect(proSteps[0]?.speechIndex).toBe(0);
    expect(proSteps[1]?.speechIndex).toBe(1);
    expect(conSteps[0]?.speechIndex).toBe(1);
    expect(conSteps[1]?.speechIndex).toBe(0);

    // Step 11 (index 10) is the final focus / last scored speech or decision guide.
    expect(getStepGuide("ProFirst", 10).step).toBe(10);
    expect(getStepGuide("ConFirst", 10).step).toBe(10);
    // Clamping out-of-range steps safely.
    expect(getStepGuide("ProFirst", -5).step).toBe(0);
    expect(getStepGuide("ProFirst", 99).step).toBe(10);
  });

  it("hides the first speaker's rebuttal on their own sheet (6 cols vs 7 cols)", () => {
    // ProFirst: Pro's sheet omits Pro Rebuttal (index 2) -> 6 columns; Con's sheet keeps all 7.
    expect(visibleSpeechIndices("Pro", "ProFirst")).toEqual([0, 3, 4, 5, 6, 7]);
    expect(visibleSpeechIndices("Con", "ProFirst")).toEqual([1, 2, 3, 4, 5, 6, 7]);

    // ConFirst: Con's sheet omits Con Rebuttal (index 3) and places Con speeches before Pro -> 6 columns.
    expect(visibleSpeechIndices("Con", "ConFirst")).toEqual([1, 2, 5, 4, 7, 6]);
    // ConFirst: Pro's sheet keeps Con Reb, then Pro Reb, then Con Sum -> Pro Sum -> Con FF -> Pro FF -> 7 columns.
    expect(visibleSpeechIndices("Pro", "ConFirst")).toEqual([0, 3, 2, 5, 4, 7, 6]);
  });

  it("maps speech indices back to chronological guide steps and side helpers", () => {
    expect(stepIndexForSpeech("ProFirst", 0)).toBe(0);
    expect(stepIndexForSpeech("ProFirst", 3)).toBe(4);
    expect(stepIndexForSpeech("ConFirst", 1)).toBe(0);
    expect(stepIndexForSpeech("ConFirst", 0)).toBe(1);

    expect(constructiveSpeechIndex("Pro")).toBe(0);
    expect(constructiveSpeechIndex("Con")).toBe(1);
    expect(oppositeSide("Pro")).toBe("Con");
    expect(oppositeSide("Con")).toBe("Pro");
  });

  it("returns contextual placeholders for constructive, rebuttal, frontline, summary, and final focus cells", () => {
    expect(cellPlaceholder("Pro", 0, "ProFirst")).toContain("Contention");
    expect(cellPlaceholder("Pro", 3, "ProFirst")).toContain("Attack");
    expect(cellPlaceholder("Con", 3, "ProFirst")).toContain("Frontline");
    expect(cellPlaceholder("Pro", 4, "ProFirst")).toContain("Extend");
    expect(cellPlaceholder("Con", 7, "ProFirst")).toContain("Voters");
  });
});
