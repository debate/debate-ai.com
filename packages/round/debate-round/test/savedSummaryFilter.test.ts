import { describe, expect, it } from "vite-plus/test";

import {
  describeSavedLoadFailure,
  describeSavedRoundRemoval,
  filterSavedSummaries,
  savedFlowRemovalPrompt,
  savedRoundFlowsPrompt,
  SAVED_SUMMARY_SORT_OPTIONS,
  savedSummaryCountLabel,
  savedSummaryQueryTerms,
  sortSavedSummaries,
  toSavedSummarySort,
} from "../src/state/savedSummaryFilter";

const ISO = "2026-11-16T00:00:00.000Z";
const flows = [
  { clientId: 1, label: "1AC — Hegemony", updatedAt: ISO },
  { clientId: 2, label: "1NC Case Turns", updatedAt: ISO },
  { clientId: 3, label: "Speech 4", updatedAt: ISO },
];

describe("savedSummaryQueryTerms", () => {
  it("lowercases and splits on whitespace, dropping blanks", () => {
    expect(savedSummaryQueryTerms("  Case   TURNS ")).toEqual(["case", "turns"]);
    expect(savedSummaryQueryTerms("   ")).toEqual([]);
    expect(savedSummaryQueryTerms("")).toEqual([]);
  });
});

describe("filterSavedSummaries", () => {
  it("returns the same list for a blank query", () => {
    expect(filterSavedSummaries(flows, "")).toBe(flows);
    expect(filterSavedSummaries(flows, "  \t ")).toBe(flows);
  });

  it("matches the label case-insensitively", () => {
    expect(filterSavedSummaries(flows, "HEG").map((f) => f.clientId)).toEqual([1]);
  });

  it("needs every word, in any order", () => {
    expect(filterSavedSummaries(flows, "turns case").map((f) => f.clientId)).toEqual([2]);
    expect(filterSavedSummaries(flows, "case hegemony")).toEqual([]);
  });

  it("keeps the original order", () => {
    expect(filterSavedSummaries(flows, "1").map((f) => f.clientId)).toEqual([1, 2]);
  });

  it("also searches the caller's extra text for a row", () => {
    const roundNames = new Map([[3, "Glenbrooks Octafinals"]]);
    const found = filterSavedSummaries(flows, "glenbrooks", (f) => roundNames.get(f.clientId));
    expect(found.map((f) => f.clientId)).toEqual([3]);
    // A word from the label and one from the extra text together still match.
    expect(filterSavedSummaries(flows, "speech octafinals", (f) => roundNames.get(f.clientId)).map((f) => f.clientId)).toEqual([3]);
  });

  it("treats regex characters as plain text", () => {
    const odd = [{ clientId: 9, label: "K (cap) [v2]" }];
    expect(filterSavedSummaries(odd, "(cap)")).toHaveLength(1);
    expect(filterSavedSummaries(odd, ".*")).toEqual([]);
  });
});

describe("sortSavedSummaries", () => {
  const items = [
    { clientId: 1, label: "Speech 10", updatedAt: "2026-01-02T00:00:00.000Z" },
    { clientId: 2, label: "speech 2", updatedAt: "2026-01-03T00:00:00.000Z" },
    { clientId: 3, label: "Alpha", updatedAt: "2026-01-01T00:00:00.000Z" },
  ];
  const ids = (list: { clientId: number }[]) => list.map((item) => item.clientId);

  it("orders newest saved first", () => {
    expect(ids(sortSavedSummaries(items, "newest"))).toEqual([2, 1, 3]);
  });

  it("orders oldest saved first", () => {
    expect(ids(sortSavedSummaries(items, "oldest"))).toEqual([3, 1, 2]);
  });

  it("orders by name case-insensitively with numbers in natural order", () => {
    expect(ids(sortSavedSummaries(items, "name"))).toEqual([3, 2, 1]);
  });

  it("never mutates the input", () => {
    const before = ids(items);
    sortSavedSummaries(items, "name");
    expect(ids(items)).toEqual(before);
  });

  it("breaks ties by clientId and sorts an unparsable date as the oldest", () => {
    const tied = [
      { clientId: 9, label: "Same", updatedAt: ISO },
      { clientId: 4, label: "same", updatedAt: ISO },
      { clientId: 5, label: "Broken", updatedAt: "not a date" },
    ];
    expect(ids(sortSavedSummaries(tied, "newest"))).toEqual([4, 9, 5]);
    expect(ids(sortSavedSummaries(tied, "oldest"))).toEqual([5, 4, 9]);
    expect(ids(sortSavedSummaries(tied, "name"))).toEqual([5, 4, 9]);
  });

  it("handles an empty list", () => {
    expect(sortSavedSummaries([], "newest")).toEqual([]);
  });
});

describe("toSavedSummarySort", () => {
  it("keeps a known sort and falls back to newest otherwise", () => {
    expect(toSavedSummarySort("oldest")).toBe("oldest");
    expect(toSavedSummarySort("name")).toBe("name");
    expect(toSavedSummarySort("newest")).toBe("newest");
    expect(toSavedSummarySort("size")).toBe("newest");
    expect(toSavedSummarySort(undefined)).toBe("newest");
  });

  it("accepts every offered option", () => {
    for (const option of SAVED_SUMMARY_SORT_OPTIONS) expect(toSavedSummarySort(option.value)).toBe(option.value);
  });
});

describe("savedSummaryCountLabel", () => {
  it("shows the total when nothing is filtered out", () => {
    expect(savedSummaryCountLabel(3, 3)).toBe("3");
  });

  it("shows 'N of M' while a search narrows the list", () => {
    expect(savedSummaryCountLabel(1, 5)).toBe("1 of 5");
    expect(savedSummaryCountLabel(0, 2)).toBe("0 of 2");
  });
});

describe("describeSavedLoadFailure", () => {
  it("says a missing flow or round is no longer in the account", () => {
    expect(describeSavedLoadFailure("flow", "missing")).toMatch(/^This flow is no longer in your account\./);
    expect(describeSavedLoadFailure("round", "missing")).toMatch(/^This round is no longer in your account\./);
  });

  it("passes the server's own message through, trimmed", () => {
    const damaged = "This saved flow is damaged and can't be opened. You can remove it from your account.";
    expect(describeSavedLoadFailure("flow", new Error(`  ${damaged} `))).toBe(damaged);
  });

  it("falls back to a generic line for a blank Error or a non-Error", () => {
    expect(describeSavedLoadFailure("flow", new Error("   "))).toBe("Couldn't open this flow. Try again.");
    expect(describeSavedLoadFailure("round", "boom")).toBe("Couldn't open this round. Try again.");
    expect(describeSavedLoadFailure("round", undefined)).toBe("Couldn't open this round. Try again.");
  });
});

describe("savedRoundFlowsPrompt", () => {
  it("names the round and how many saved flows would go", () => {
    const one = savedRoundFlowsPrompt("Octas", 1);
    expect(one).toContain("Also remove its saved flow from your account?");
    expect(one).toContain('OK removes "Octas" with its saved flow.');
    expect(one).toContain("A flow another saved round uses is always kept.");
    expect(savedRoundFlowsPrompt("Octas", 3)).toContain("Also remove its 3 saved flows from your account?");
  });
});

describe("describeSavedRoundRemoval", () => {
  const outcome = (removed: number[], kept: number[], flowsUnreadable = false) => ({
    removedFlowIds: removed,
    keptFlowIds: kept,
    flowsUnreadable,
  });

  it("says only the round went when nothing was asked", () => {
    expect(describeSavedRoundRemoval("Octas", outcome([], []), "none")).toBe('Removed "Octas" from your account.');
  });

  it("says the flows stayed when the user kept them", () => {
    expect(describeSavedRoundRemoval("Octas", outcome([], []), "kept")).toBe(
      'Removed "Octas" from your account. Its saved flows are still there.',
    );
  });

  it("counts removed and kept flows", () => {
    expect(describeSavedRoundRemoval("Octas", outcome([1, 2], []), "removed")).toBe(
      'Removed "Octas" and 2 flows from your account.',
    );
    expect(describeSavedRoundRemoval("Octas", outcome([1], [2, 3]), "removed")).toBe(
      'Removed "Octas" and 1 flow from your account. Kept 2 flows another saved round uses.',
    );
    expect(describeSavedRoundRemoval("Octas", outcome([], [2]), "removed")).toBe(
      'Removed "Octas" from your account. Kept 1 flow another saved round uses.',
    );
  });

  it("explains flows kept because the round couldn't be read", () => {
    expect(describeSavedRoundRemoval("Octas", outcome([], [], true), "removed")).toBe(
      'Removed "Octas" from your account. Its saved flows were kept because the round couldn\'t be read.',
    );
  });
});

describe("savedFlowRemovalPrompt", () => {
  const plain = 'Remove "1AC" from your account? The copy in this browser is not affected.';

  it("is the plain prompt when no saved round uses the flow, or the check failed", () => {
    expect(savedFlowRemovalPrompt("1AC", [])).toBe(plain);
    expect(savedFlowRemovalPrompt("1AC", null)).toBe(plain);
  });

  it("names one round in the singular", () => {
    expect(savedFlowRemovalPrompt("1AC", ["TOC Finals"])).toBe(
      `${plain}\n\n1 saved round uses this flow: "TOC Finals". That round opens without it on other devices until you save the flow again.`,
    );
  });

  it("names up to three rounds, then says how many more, and labels blank ones", () => {
    const prompt = savedFlowRemovalPrompt("1AC", ["A", "  ", "C", "D", "E"]);
    expect(prompt).toContain('5 saved rounds use this flow: "A", "Untitled round", "C" and 2 more.');
    expect(prompt).toContain("Those rounds open without it");
    expect(savedFlowRemovalPrompt("1AC", ["A", "B"])).toContain('2 saved rounds use this flow: "A", "B".');
  });
});
