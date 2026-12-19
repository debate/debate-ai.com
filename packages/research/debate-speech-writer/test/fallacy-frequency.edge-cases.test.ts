import { describe, expect, it } from "vite-plus/test";
import { buildFallacyFrequency } from "../src/analysis/fallacy-frequency";

describe("buildFallacyFrequency: edge cases", () => {
  it("skips null and undefined speech entries instead of throwing", () => {
    const stats = buildFallacyFrequency([
      null as never,
      undefined as never,
      { label: "ok", text: "Either we act or we fail." },
    ]);
    expect(stats.speechesScanned).toBe(1);
    expect(stats.totalHints).toBe(1);
    expect(stats.speechesWithHints).toEqual([{ label: "ok", hints: 1 }]);
  });

  it("counts words across any whitespace, including newlines and tabs", () => {
    const stats = buildFallacyFrequency([{ label: "a", text: "  one\ttwo\n\nthree   four  " }]);
    expect(stats.wordsScanned).toBe(4);
  });

  it("does not let blank speeches dilute the per-1,000-words rate", () => {
    const withBlank = buildFallacyFrequency([
      { label: "a", text: "You are a liar." },
      { label: "b", text: "     " },
    ]);
    const without = buildFallacyFrequency([{ label: "a", text: "You are a liar." }]);
    expect(withBlank.per1000Words).toBe(without.per1000Words);
    expect(withBlank.speechesScanned).toBe(1);
  });

  it("rounds the rate to one decimal and gives 0 for a clean speech", () => {
    // 1 hint in 3 words = 333.333… per 1,000 → 333.3
    expect(buildFallacyFrequency([{ label: "a", text: "You are liars" }]).per1000Words).toBe(333.3);
    expect(buildFallacyFrequency([{ label: "a", text: "Nothing to see here." }]).per1000Words).toBe(0);
  });

  it("picks the strictly largest kind as most common, not the first one seen", () => {
    const stats = buildFallacyFrequency([
      { label: "a", text: "You are a liar." },
      { label: "b", text: "Either we act or we fail. Either we win or we lose." },
    ]);
    expect(stats.byKind["false-dichotomy"]).toBe(2);
    expect(stats.mostCommon).toBe("false-dichotomy");
  });

  it("keeps duplicate labels as separate rows, ordered by hint count then input order", () => {
    const stats = buildFallacyFrequency([
      { label: "AC", text: "You are a liar." },
      { label: "AC", text: "You are a liar. They are fools. Either a or b." },
      { label: "NC", text: "He is a liar." },
    ]);
    expect(stats.speechesWithHints).toEqual([
      { label: "AC", hints: 3 },
      { label: "AC", hints: 1 },
      { label: "NC", hints: 1 },
    ]);
  });

  it("does not mutate its input", () => {
    const input = Object.freeze([Object.freeze({ label: "a", text: "You are a liar." })]);
    expect(() => buildFallacyFrequency(input)).not.toThrow();
  });

  it("makes every kind present in byKind even when only one fires", () => {
    const { byKind } = buildFallacyFrequency([{ label: "a", text: "You are a liar." }]);
    expect(Object.keys(byKind).sort()).toEqual(["ad-hominem", "false-dichotomy", "straw-man"]);
  });
});
