import { describe, expect, it } from "vite-plus/test";
import { countFallaciesByKind, detectFallacies, type FallacyFinding } from "../src/analysis/detect-fallacies";

const kinds = (text: string) => detectFallacies(text).map((f) => f.kind);

describe("detectFallacies: ad hominem edge cases", () => {
  it("is case-insensitive and keeps the original casing in the excerpt", () => {
    const [f] = detectFallacies("YOU ARE A LIAR");
    expect(f.kind).toBe("ad-hominem");
    expect(f.excerpt).toBe("YOU ARE A LIAR");
  });

  it.each([
    ["My opponent is clueless", "My opponent is clueless"],
    ["my opponent's biased", "my opponent's biased"],
    ["They're hypocrites", "They're hypocrites"],
    ["He's a fool.", "He's a fool"],
    ["You're just an idiot", "You're just an idiot"],
    ["She is clearly incompetent", "She is clearly incompetent"],
  ])("flags %j", (text, excerpt) => {
    const found = detectFallacies(text);
    expect(found).toHaveLength(1);
    expect(found[0].kind).toBe("ad-hominem");
    expect(found[0].excerpt).toBe(excerpt);
  });

  it("does not flag negated or inflected words (word boundary)", () => {
    expect(detectFallacies("You are not stupid, but the card is.")).toEqual([]);
    expect(detectFallacies("You are stupider than that argument.")).toEqual([]);
    expect(detectFallacies("The evidence is biased.")).toEqual([]);
  });

  it("does not flag the insult words without a person as the subject", () => {
    expect(detectFallacies("Idiots exist in every field.")).toEqual([]);
    expect(detectFallacies("It is a stupid policy.")).toEqual([]);
  });

  it("reports the offset of a match that is not at the start, and trims the excerpt", () => {
    const text = "  Coming from someone who";
    const [f] = detectFallacies(text);
    expect(f.index).toBe(2);
    expect(f.excerpt).toBe("Coming from someone who");
    expect(text.slice(f.index, f.index + f.excerpt.length)).toBe(f.excerpt);
  });
});

describe("detectFallacies: straw man edge cases", () => {
  it.each([
    "So you're essentially saying nobody cares.",
    "my opponents are saying all workers lose.",
    "They're saying that we must abandon the plan.",
    "What my opponents actually mean is surrender.",
    "what they actually want is control.",
  ])("flags %j", (text) => {
    expect(kinds(text)).toEqual(["straw-man"]);
  });

  it("does not flag 'saying' followed by an ordinary claim", () => {
    expect(detectFallacies("You are saying the study is old.")).toEqual([]);
  });
});

describe("detectFallacies: false dichotomy edge cases", () => {
  it("flags every phrasing of 'only options'", () => {
    for (const text of ["The only choices are bad ones.", "There is no other way.", "There are only two alternatives."]) {
      expect(kinds(text)).toEqual(["false-dichotomy"]);
    }
  });

  it("flags 'either … or' within a sentence, including a third item", () => {
    expect(detectFallacies("Either a or b or c")[0].excerpt).toBe("Either a or b or c");
  });

  it("does not match 'either … or' across a sentence boundary", () => {
    expect(detectFallacies("Either we go. Or we stay.")).toEqual([]);
    expect(detectFallacies("Either this? Or that.")).toEqual([]);
    expect(detectFallacies("either this? or that")).toEqual([]);
  });

  it("gives up when 'or' is more than 120 characters after 'either'", () => {
    expect(detectFallacies(`Either ${"x".repeat(130)} or y`)).toEqual([]);
  });

  it("reports two separate sentences as two findings with correct offsets", () => {
    const text = "Either A or B. Either C or D.";
    const found = detectFallacies(text);
    expect(found.map((f) => [f.excerpt, f.index])).toEqual([
      ["Either A or B", 0],
      ["Either C or D", 15],
    ]);
  });
});

describe("detectFallacies: invariants", () => {
  const mixed =
    "Either we act or we fail. You are an idiot. So you're saying we should ban everything. Coming from someone who lost. There are only two options.";

  it("returns findings sorted by index with plain-language explanations", () => {
    const found = detectFallacies(mixed);
    expect(found.length).toBeGreaterThanOrEqual(5);
    const indexes = found.map((f) => f.index);
    expect([...indexes].sort((a, b) => a - b)).toEqual(indexes);
    for (const f of found) {
      expect(f.explanation.length).toBeGreaterThan(10);
      expect(f.excerpt).toBe(f.excerpt.trim());
      expect(mixed.slice(f.index).startsWith(f.excerpt)).toBe(true);
    }
  });

  it("is repeatable: global regexes keep no state between calls", () => {
    expect(detectFallacies(mixed)).toEqual(detectFallacies(mixed));
  });

  it("returns [] for an empty kinds filter and for kinds absent from the text", () => {
    expect(detectFallacies(mixed, [])).toEqual([]);
    expect(detectFallacies("You are an idiot.", ["straw-man", "false-dichotomy"])).toEqual([]);
  });

  it("returns only the requested kinds when several are given", () => {
    const found = detectFallacies(mixed, ["ad-hominem", "straw-man"]);
    expect(new Set(found.map((f) => f.kind))).toEqual(new Set(["ad-hominem", "straw-man"]));
  });

  it("keeps overlapping matches of different kinds", () => {
    const text = "Either you are a liar or I am wrong.";
    const found = detectFallacies(text);
    expect(found.map((f) => f.kind).sort()).toEqual(["ad-hominem", "false-dichotomy"]);
    expect(found.find((f) => f.kind === "ad-hominem")?.excerpt).toBe("you are a liar");
    expect(found.find((f) => f.kind === "false-dichotomy")?.index).toBe(0);
  });

  it("finds several same-kind matches that do not overlap", () => {
    const found = detectFallacies("Coming from someone who is saying they are an idiot, you are a liar.");
    expect(found.filter((f) => f.kind === "ad-hominem").map((f) => f.excerpt)).toEqual([
      "Coming from someone who",
      "they are an idiot",
      "you are a liar",
    ]);
  });

  it("handles very long input without throwing", () => {
    const text = "The evidence is clear. ".repeat(5_000) + "You are a liar.";
    const found = detectFallacies(text);
    expect(found).toHaveLength(1);
    expect(found[0].index).toBe(text.length - "You are a liar.".length);
  });
});

describe("countFallaciesByKind: edge cases", () => {
  const finding = (kind: FallacyFinding["kind"]): FallacyFinding => ({ kind, excerpt: "x", index: 0, explanation: "y" });

  it("tallies hand-built findings without needing the detector", () => {
    expect(countFallaciesByKind([finding("straw-man"), finding("straw-man"), finding("ad-hominem")])).toEqual({
      "ad-hominem": 1,
      "straw-man": 2,
      "false-dichotomy": 0,
    });
  });

  it("returns a fresh object each call", () => {
    const a = countFallaciesByKind([]);
    a["ad-hominem"] = 99;
    expect(countFallaciesByKind([])["ad-hominem"]).toBe(0);
  });
});
