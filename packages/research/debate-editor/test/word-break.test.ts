/**
 * @fileoverview Word-boundary helpers in `word-break.ts`.
 *
 * Quote folding / normalizeForMatch live in `quote-fold.test.ts`. This file
 * pins the character classifier and the Layer 1 / Layer 3 unit-boundary
 * reference implementations (kept for the selection model even when live
 * keymap code walks `classifyChar` directly).
 */

import { describe, expect, it } from "vite-plus/test";
import {
  bareUnitAtIndex,
  classifyChar,
  isWordChar,
  nextUnitBoundary,
  prevUnitBoundary,
  queryUnitAtIndex,
  trimTrailingSpace,
} from "../src/editor/word-break";

describe("classifyChar / isWordChar", () => {
  it("classifies letters, digits, spaces, tabs, and punctuation", () => {
    expect(classifyChar("A")).toBe("word");
    expect(classifyChar("7")).toBe("word");
    expect(classifyChar(" ")).toBe("space");
    expect(classifyChar("\u00A0")).toBe("space");
    expect(classifyChar("\t")).toBe("tab");
    expect(classifyChar(".")).toBe("punct");
    expect(classifyChar("")).toBe("punct");
  });

  it("treats straight and curly apostrophes as word characters", () => {
    expect(classifyChar("'")).toBe("word");
    expect(classifyChar("\u2019")).toBe("word");
    expect(isWordChar("'")).toBe(true);
    expect(isWordChar(".")).toBe(false);
  });
});

describe("bareUnitAtIndex / queryUnitAtIndex", () => {
  it("groups maximal same-class runs; tabs stay single-character", () => {
    const text = "ab  cd\te";
    expect(bareUnitAtIndex(text, 0)).toEqual({ from: 0, to: 2 }); // ab
    expect(bareUnitAtIndex(text, 2)).toEqual({ from: 2, to: 4 }); // spaces
    expect(bareUnitAtIndex(text, 6)).toEqual({ from: 6, to: 7 }); // tab
  });

  it("absorbs trailing spaces into a word/punct query unit, not a space unit", () => {
    const text = "word  next";
    expect(queryUnitAtIndex(text, 0)).toEqual({ from: 0, to: 6 }); // word + spaces
    expect(queryUnitAtIndex(text, 4)).toEqual({ from: 4, to: 6 }); // spaces alone
  });
});

describe("nextUnitBoundary / prevUnitBoundary", () => {
  it("moves to the next and previous unit starts", () => {
    const text = "ab cd";
    expect(nextUnitBoundary(text, 0)).toBe(2); // after ab
    expect(nextUnitBoundary(text, 2)).toBe(3); // after space
    expect(nextUnitBoundary(text, 5)).toBe(5); // end
    expect(prevUnitBoundary(text, 5)).toBe(3); // start of cd
    expect(prevUnitBoundary(text, 3)).toBe(2); // space
    expect(prevUnitBoundary(text, 0)).toBe(0);
  });

  it("treats a tab as its own boundary on both sides", () => {
    expect(nextUnitBoundary("a\tb", 1)).toBe(2);
    expect(prevUnitBoundary("a\tb", 2)).toBe(1);
  });
});

describe("trimTrailingSpace", () => {
  it("strips one trailing space and leaves other ranges alone", () => {
    expect(trimTrailingSpace("word ", 0, 5)).toEqual({ from: 0, to: 4 });
    expect(trimTrailingSpace("word", 0, 4)).toEqual({ from: 0, to: 4 });
    expect(trimTrailingSpace("ab", 2, 2)).toEqual({ from: 2, to: 2 });
  });
});
