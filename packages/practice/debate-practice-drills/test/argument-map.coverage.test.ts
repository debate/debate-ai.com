/**
 * @fileoverview Edge cases of `flow/argument-map.ts`: rounds with no pro-letter
 * side, rows and children that carry no entries, headings that belong to the
 * con side, and headings with nothing under them.
 */

import { describe, expect, it } from "vite-plus/test";

import type { ArgumentTreeNode } from "@debate-ai/round/src/flow/argument-tree";
import { buildArgumentMap, resolveProSideKey } from "../src/flow/argument-map";

function node(overrides: Partial<ArgumentTreeNode> & { id: string }): ArgumentTreeNode {
  return {
    rowIndex: 0,
    isHeading: false,
    content: overrides.id,
    originSpeech: "1AC",
    lastSpeech: "1AC",
    sideKey: "A",
    isUnanswered: false,
    entries: [{ speech: overrides.originSpeech ?? "1AC", content: overrides.id }],
    children: [],
    ...overrides,
  };
}

describe("resolveProSideKey edge cases", () => {
  it("is null when no speech has a side", () => {
    expect(resolveProSideKey([])).toBeNull();
    expect(resolveProSideKey([node({ id: "a", entries: [] })])).toBeNull();
    expect(resolveProSideKey([node({ id: "a", entries: [{ speech: "1", content: "x" }] })])).toBeNull();
  });

  it("falls back to the side that spoke first when neither is a pro letter", () => {
    const nodes = [
      node({ id: "a", entries: [{ speech: "1NC", content: "x" }, { speech: "1XR", content: "y" }] }),
    ];
    expect(resolveProSideKey(nodes)).toBe("N");
  });

  it("finds a pro letter nested under a heading even when another side spoke first", () => {
    const nodes = [
      node({
        id: "h",
        isHeading: true,
        entries: [{ speech: "1NC", content: "Heading" }],
        children: [node({ id: "c", entries: [{ speech: "1PC", content: "x" }] })],
      }),
    ];
    expect(resolveProSideKey(nodes)).toBe("P");
  });
});

describe("buildArgumentMap edge cases", () => {
  it("falls back to the row's own side and speech when it has no entries", () => {
    const map = buildArgumentMap([node({ id: "r", entries: [], sideKey: "N", originSpeech: "2NC" })], "Round");
    const child = map.children[0];
    expect(child.sideKey).toBe("N");
    expect(child.speech).toBe("2NC");
    expect(child.children).toEqual([]);
  });

  it("with no side anywhere, treats every row as the con side", () => {
    const map = buildArgumentMap([node({ id: "r", entries: [{ speech: "1", content: "x" }] })], "Round");
    expect(map.children[0].stance).toBe("con");
  });

  it("puts a heading whose rows are mostly the other side on the con side, taking that side's key", () => {
    const heading = node({
      id: "h",
      isHeading: true,
      entries: [{ speech: "1AC", content: "Off: Politics DA" }],
      children: [
        node({ id: "c1", entries: [{ speech: "1NC", content: "Link" }] }),
        node({ id: "c2", entries: [{ speech: "1NC", content: "Impact" }] }),
        node({ id: "c3", entries: [{ speech: "1AC", content: "Answer" }] }),
      ],
    });
    const map = buildArgumentMap([heading, node({ id: "aff", entries: [{ speech: "1AC", content: "Plan" }] })], "Round");
    const built = map.children[0];
    expect(built.stance).toBe("con");
    expect(built.sideKey).toBe("N");
    expect(built.children.map((c) => c.stance)).toEqual(["pro", "pro", "con"]);
  });

  it("keeps a heading with no rows on the pro side, without a side key", () => {
    const map = buildArgumentMap(
      [node({ id: "aff", entries: [{ speech: "1AC", content: "Plan" }] }), node({ id: "empty", isHeading: true })],
      "Round",
    );
    const heading = map.children[1];
    expect(heading.stance).toBe("pro");
    expect(heading.sideKey).toBe("A");
    expect(heading.children).toEqual([]);
  });

  it("reads a heading child's side from its origin speech when it has no entries", () => {
    const heading = node({
      id: "h",
      isHeading: true,
      children: [
        node({ id: "a", entries: [{ speech: "1AC", content: "Plan" }] }),
        node({ id: "n", entries: [], originSpeech: "1NC", sideKey: "N" }),
      ],
    });
    const map = buildArgumentMap([heading], "Round");
    expect(map.children[0].stance).toBe("pro");
    expect(map.children[0].children.map((c) => c.speech)).toEqual(["1AC", "1NC"]);
  });
});
