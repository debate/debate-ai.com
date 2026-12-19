import { describe, expect, it } from "vite-plus/test";
import {
  MAX_REORGANIZE_ASSIGNMENTS,
  describeTopicStarterChange,
  parseTopicStarterChange,
  parseTopicStarterYear,
  planReorganize,
  sanitizeAssignments,
  type TopicTreeRow,
} from "../../../src/lib/topic-starters/changes";

describe("parseTopicStarterYear", () => {
  it("accepts numbers and numeric strings in range", () => {
    expect(parseTopicStarterYear(2026)).toBe(2026);
    expect(parseTopicStarterYear(" 1999 ")).toBe(1999);
  });

  it("rejects empties, non-integers and years out of range", () => {
    expect(parseTopicStarterYear(null)).toBeNull();
    expect(parseTopicStarterYear(undefined)).toBeNull();
    expect(parseTopicStarterYear("abc")).toBeNull();
    expect(parseTopicStarterYear(2026.5)).toBeNull();
    expect(parseTopicStarterYear(1899)).toBeNull();
    expect(parseTopicStarterYear(2101)).toBeNull();
  });
});

describe("parseTopicStarterChange validation", () => {
  it("rejects non-objects", () => {
    expect(parseTopicStarterChange(null)).toEqual({ ok: false, error: "Expected a change object." });
    expect(parseTopicStarterChange([])).toEqual({ ok: false, error: "Expected a change object." });
    expect(parseTopicStarterChange("move")).toEqual({ ok: false, error: "Expected a change object." });
  });

  it("explains each missing field", () => {
    expect(parseTopicStarterChange({ kind: "move" })).toEqual({ ok: false, error: "Name the item to move." });
    expect(parseTopicStarterChange({ kind: "rename", title: "x" })).toEqual({ ok: false, error: "Name the item to rename." });
    expect(parseTopicStarterChange({ kind: "rename", itemId: 3, title: "   " })).toEqual({ ok: false, error: "A name is required." });
    expect(parseTopicStarterChange({ kind: "delete" })).toEqual({ ok: false, error: "Name the item to delete." });
    expect(parseTopicStarterChange({ kind: "create-folder", title: 5 })).toEqual({ ok: false, error: "A folder name is required." });
    expect(parseTopicStarterChange({ kind: "submit", title: "" })).toEqual({ ok: false, error: "A title is required." });
    expect(parseTopicStarterChange({ kind: "reorganize", assignments: [] })).toEqual({ ok: false, error: "The reorganization moves no files." });
    expect(parseTopicStarterChange({ kind: "nope" })).toEqual({ ok: false, error: "Unknown change." });
  });

  it("rejects moving an item into itself and coerces string ids", () => {
    expect(parseTopicStarterChange({ kind: "move", itemId: 4, parentId: 4 })).toEqual({ ok: false, error: "An item cannot be moved into itself." });
    expect(parseTopicStarterChange({ kind: "move", itemId: "4", parentId: "9" })).toEqual({
      ok: true,
      change: { kind: "move", itemId: 4, parentId: 9 },
    });
    expect(parseTopicStarterChange({ kind: "move", itemId: 4, parentId: -1 })).toEqual({
      ok: true,
      change: { kind: "move", itemId: 4, parentId: null },
    });
  });

  it("normalizes titles and trims a created folder's name", () => {
    const parsed = parseTopicStarterChange({ kind: "create-folder", title: "  Neg   DAs \n", parentId: 2 });
    expect(parsed).toEqual({ ok: true, change: { kind: "create-folder", title: "Neg DAs", parentId: 2 } });
  });

  it("builds a submit with defaults, a trimmed author and a year", () => {
    expect(parseTopicStarterChange({ kind: "submit", title: "Case", content: 12, year: "2025", author: "  Ana  " })).toEqual({
      ok: true,
      change: { kind: "submit", title: "Case", content: "", format: "html", parentId: null, year: 2025, author: "Ana" },
    });
    expect(parseTopicStarterChange({ kind: "submit", title: "Case", format: " cmir ", author: "   " })).toEqual({
      ok: true,
      change: { kind: "submit", title: "Case", content: "", format: "cmir", parentId: null, year: null },
    });
  });

  it("clips an over-long author", () => {
    const parsed = parseTopicStarterChange({ kind: "submit", title: "Case", author: "a".repeat(300) });
    expect(parsed.ok && parsed.change.kind === "submit" && parsed.change.author).toHaveLength(200);
  });

  it("keeps a valid reorganize and drops its bad assignments", () => {
    const parsed = parseTopicStarterChange({
      kind: "reorganize",
      assignments: [{ itemId: 1, side: "AFF", type: "Case" }, { itemId: 2, side: "mid", type: "case" }],
    });
    expect(parsed).toEqual({ ok: true, change: { kind: "reorganize", assignments: [{ itemId: 1, side: "aff", type: "case" }] } });
  });
});

describe("sanitizeAssignments limits", () => {
  it("skips non-object entries, non-string sides/types and repeated files", () => {
    expect(
      sanitizeAssignments([
        null,
        "x",
        { id: 5, side: "neg", type: "da" },
        { itemId: 5, side: "aff", type: "case" },
        { itemId: 6, side: 1, type: "da" },
        { itemId: 7, side: "neg", type: 2 },
        { itemId: 8, side: "neg", type: "zzz" },
      ]),
    ).toEqual([{ itemId: 5, side: "neg", type: "da" }]);
  });

  it("stops at the maximum number of assignments", () => {
    const many = Array.from({ length: MAX_REORGANIZE_ASSIGNMENTS + 50 }, (_, index) => ({ itemId: index + 1, side: "aff", type: "case" }));
    expect(sanitizeAssignments(many)).toHaveLength(MAX_REORGANIZE_ASSIGNMENTS);
  });
});

describe("describeTopicStarterChange wording", () => {
  const titles = new Map([[1, "Warming"], [2, "Impacts"]]);
  it("describes rename, create-folder and submit", () => {
    expect(describeTopicStarterChange({ kind: "rename", itemId: 1, title: "Heat" }, titles)).toBe("Rename Warming to Heat");
    expect(describeTopicStarterChange({ kind: "create-folder", title: "DAs", parentId: 2 }, titles)).toBe("New folder DAs in Impacts");
    expect(describeTopicStarterChange({ kind: "create-folder", title: "DAs", parentId: null })).toBe("New folder DAs in the top level");
    expect(describeTopicStarterChange({ kind: "submit", title: "Case", content: "", format: "html", parentId: 9, year: null })).toBe("Add Case to #9");
  });

  it("uses the singular for one file", () => {
    expect(describeTopicStarterChange({ kind: "reorganize", assignments: [{ itemId: 1, side: "aff", type: "case" }] })).toBe(
      "Organize 1 file by argument (Aff/Case 1)",
    );
  });
});

describe("planReorganize edge cases", () => {
  const row = (id: number, title: string, parentId: number | null, isFolder = false): TopicTreeRow => ({ id, title, parentId, isFolder });

  it("ignores assignments for missing files and folders, and skips files already in place", () => {
    const rows = [row(1, "aff", null, true), row(2, "Case", 1, true), row(3, "In place", 2), row(4, "Elsewhere", null)];
    const plan = planReorganize(rows, [
      { itemId: 3, side: "aff", type: "case" },
      { itemId: 4, side: "aff", type: "case" },
      { itemId: 1, side: "aff", type: "case" },
      { itemId: 99, side: "aff", type: "case" },
    ]);
    expect(plan.moves).toEqual([{ itemId: 4, path: ["Aff", "Case"] }]);
    expect(plan.folders).toEqual([
      { path: ["Aff"], existingId: 1 },
      { path: ["Aff", "Case"], existingId: 2 },
    ]);
  });
});
