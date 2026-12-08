import { describe, expect, it } from "vitest";
import { buildCrossLinks, FLOW_TOOL_LINKS } from "../src/round/flow-tool-links";

describe("FLOW_TOOL_LINKS", () => {
  it("is non-empty and every entry has a non-empty href, label, and description", () => {
    expect(FLOW_TOOL_LINKS.length).toBeGreaterThan(0);
    for (const link of FLOW_TOOL_LINKS) {
      expect(link.href.startsWith("/")).toBe(true);
      expect(link.label.trim().length).toBeGreaterThan(0);
      expect(link.description.trim().length).toBeGreaterThan(0);
    }
  });

  it("has no duplicate hrefs", () => {
    const hrefs = FLOW_TOOL_LINKS.map((link) => link.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});

describe("buildCrossLinks", () => {
  it("excludes the current page's own href", () => {
    const links = buildCrossLinks("/outline");
    expect(links.some((link) => link.href === "/outline")).toBe(false);
  });

  it("returns every other FLOW_TOOL_LINKS entry, preserving order", () => {
    const links = buildCrossLinks("/outline");
    const expected = FLOW_TOOL_LINKS.filter((link) => link.href !== "/outline");
    expect(links).toEqual(expected);
  });

  it("returns the full list unchanged when currentHref matches nothing", () => {
    const links = buildCrossLinks("/not-a-flow-tool");
    expect(links).toEqual(FLOW_TOOL_LINKS);
  });

  it("returns a distinct result for each of the four target pages", () => {
    for (const link of FLOW_TOOL_LINKS) {
      const links = buildCrossLinks(link.href);
      expect(links).toHaveLength(FLOW_TOOL_LINKS.length - 1);
      expect(links.every((l) => l.href !== link.href)).toBe(true);
    }
  });
});
