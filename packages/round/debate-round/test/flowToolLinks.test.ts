import { describe, expect, it } from "vite-plus/test";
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

  it("never links to an address next.config.mjs only 308-redirects", () => {
    // The "folded into a tab of another page" redirects in
    // apps/debate-web/next.config.mjs. Each link must open the tool's own page.
    const redirectOnly = [
      "/practice",
      "/practice/briefings",
      "/practice/challenges",
      "/practice/drills",
      "/practice/forums",
      "/practice/judges",
      "/practice/level",
      "/practice/opponents",
      "/practice/partners",
      "/practice/prep-notes",
      "/practice/strategy",
      "/coaching/ai-coach",
      "/coaching/calendar",
      "/coaching/laptopless",
      "/coaching/materials",
      "/coaching/programs",
      "/coaching/institute",
    ];
    for (const link of FLOW_TOOL_LINKS) {
      expect(redirectOnly, `${link.label} → ${link.href}`).not.toContain(link.href.split(/[?#]/)[0]);
    }
  });

  it("links Practice Drills to the Drills tab of /practice/debates", () => {
    const drills = FLOW_TOOL_LINKS.find((link) => link.label === "Practice Drills");
    expect(drills?.href).toBe("/practice/debates?section=drills");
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

  it("hides only Practice Drills on the Drills tab, keeping the Rebuttal Redos anchor", () => {
    const labels = buildCrossLinks("/practice/debates?section=drills").map((link) => link.label);
    expect(labels).not.toContain("Practice Drills");
    expect(labels).toContain("Rebuttal Redos");
    expect(labels).toHaveLength(FLOW_TOOL_LINKS.length - 1);
  });

  it("returns a distinct result for each of the four target pages", () => {
    for (const link of FLOW_TOOL_LINKS) {
      const links = buildCrossLinks(link.href);
      expect(links).toHaveLength(FLOW_TOOL_LINKS.length - 1);
      expect(links.every((l) => l.href !== link.href)).toBe(true);
    }
  });
});
