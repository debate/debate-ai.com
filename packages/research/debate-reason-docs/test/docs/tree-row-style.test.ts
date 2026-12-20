/**
 * @fileoverview Shared Topic Starters / My Personal Documents row chrome:
 * tighter indent, a guide aligned with the chevron, and folder type that
 * shrinks as folders nest.
 */
import { describe, expect, it } from "vite-plus/test";

import {
  FILE_NAME_CLASS,
  TREE_INDENT_PX,
  TREE_ROW_PAD_PX,
  folderNameClass,
  treeGuideLeft,
  treeRowPaddingLeft,
} from "../../src/docs/tree-row-style";

describe("tree row style", () => {
  it("indents nested rows by a shorter step than the old 14–16px trees", () => {
    expect(TREE_INDENT_PX).toBeLessThan(14);
    expect(treeRowPaddingLeft(0)).toBe(TREE_ROW_PAD_PX);
    expect(treeRowPaddingLeft(2)).toBe(TREE_ROW_PAD_PX + 2 * TREE_INDENT_PX);
  });

  it("places the guide on the parent chevron", () => {
    expect(treeGuideLeft(0)).toBe(treeRowPaddingLeft(0) + 7);
    expect(treeGuideLeft(1)).toBe(treeRowPaddingLeft(1) + 7);
  });

  it("makes folder names bold small caps and larger at higher levels", () => {
    expect(folderNameClass(0)).toContain("font-bold");
    expect(folderNameClass(0)).toContain("small-caps");
    expect(folderNameClass(0)).toContain("text-[15px]");
    expect(folderNameClass(1)).toContain("text-[13px]");
    expect(folderNameClass(2)).toContain("text-xs");
    expect(folderNameClass(1)).not.toContain("text-[15px]");
  });

  it("keeps file names at normal weight and case", () => {
    expect(FILE_NAME_CLASS).toContain("font-normal");
    expect(FILE_NAME_CLASS).not.toContain("small-caps");
    expect(FILE_NAME_CLASS).not.toContain("font-bold");
  });
});
