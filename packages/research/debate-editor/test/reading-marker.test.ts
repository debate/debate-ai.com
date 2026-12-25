/**
 * @fileoverview Reading-position markers: the red `Marked h:mm` run is a
 * marker only when `font_color.role` is `marker`. Color alone is not enough,
 * and load-time normalize puts the role on legacy red runs and strips it
 * from a mangled one.
 */
import { describe, expect, it } from "vite-plus/test";
import { Fragment } from "prosemirror-model";
import { schema } from "../src/schema/index.js";
import {
  containsReadingMarker,
  isMarkerText,
  isReadingMarker,
  isReadingMarkerColor,
  normalizeReadingMarkers,
  readingMarkerNodeText,
  readingMarkerRangesIn,
} from "../src/schema/reading-marker.js";

const markerMark = () => schema.marks["font_color"]!.create({ color: "FF0000", role: "marker" });
const redMark = () => schema.marks["font_color"]!.create({ color: "FF0000" });

function para(...nodes: Parameters<NonNullable<(typeof schema.nodes)["paragraph"]>["create"]>[1][]) {
  return schema.nodes["paragraph"]!.create(null, Fragment.fromArray(nodes as never));
}

function doc(...blocks: ReturnType<typeof para>[]) {
  return schema.nodes["doc"]!.create(null, Fragment.fromArray(blocks));
}

describe("reading-marker detectors", () => {
  it("treats only the marker role as a marker, not every red run", () => {
    const marked = schema.text("Marked 7:32", [markerMark()]);
    const red = schema.text("Marked 7:32", [redMark()]);
    expect(isMarkerText(marked)).toBe(true);
    expect(isMarkerText(red)).toBe(false);
    expect(isReadingMarker(marked)).toBe(true);
    expect(isReadingMarkerColor("ff0000")).toBe(true);
    expect(isReadingMarkerColor("0000ff")).toBe(false);
  });

  it("finds a dormant reading_marker atom and its export text", () => {
    const node = schema.nodes["reading_marker"]!.create({ time: "7:32" });
    expect(isReadingMarker(node)).toBe(true);
    expect(readingMarkerNodeText(node)).toBe("Marked 7:32");
    const tree = doc(para(schema.text("before "), node, schema.text(" after")));
    expect(containsReadingMarker(tree)).toBe(true);
    expect(readingMarkerRangesIn(tree, 0, tree.content.size)).toEqual([
      expect.objectContaining({ from: expect.any(Number) }),
    ]);
  });
});

describe("normalizeReadingMarkers", () => {
  it("puts the marker role on a legacy red Marked run", () => {
    const tree = doc(para(schema.text("Marked 7:32", [redMark()])));
    const next = normalizeReadingMarkers(tree);
    expect(next).not.toBe(tree);
    expect(isMarkerText(next.firstChild!.firstChild!)).toBe(true);
  });

  it("strips the role from a mangled marker and leaves intact markers alone", () => {
    const mangled = doc(para(schema.text("Stopped here", [markerMark()])));
    const stripped = normalizeReadingMarkers(mangled);
    expect(isMarkerText(stripped.firstChild!.firstChild!)).toBe(false);

    const intact = doc(para(schema.text("Marked 7:32", [markerMark()])));
    expect(normalizeReadingMarkers(intact)).toBe(intact);
  });
});
