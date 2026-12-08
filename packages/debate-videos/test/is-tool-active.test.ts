/**
 * @fileoverview `isToolActive` — query-aware active state for Research rows that
 * share a path (Shared Cites vs Team Outlines).
 */

import { describe, expect, it } from "vitest";
import { isToolActive } from "../src/components/navigation/sidebar-nav/ToolNavTree";
import type { SidebarToolLink } from "../src/components/navigation/sidebar-nav/sidebar-tool-sections";

const sharedCites = { href: "/research/cards", title: "Shared Cites" } as SidebarToolLink;
const teamOutlines = {
  href: "/research/cards?searchOutlines=1",
  title: "Team Outlines",
} as SidebarToolLink;
const topicStarters = { href: "/vcx27", title: "Topic Starters" } as SidebarToolLink;

describe("isToolActive", () => {
  it("lights Team Outlines when searchOutlines=1, not Shared Cites", () => {
    expect(isToolActive(teamOutlines, "/research/cards", "searchOutlines=1")).toBe(true);
    expect(isToolActive(sharedCites, "/research/cards", "searchOutlines=1")).toBe(false);
  });

  it("lights Shared Cites on the bare cards path", () => {
    expect(isToolActive(sharedCites, "/research/cards", "")).toBe(true);
    expect(isToolActive(teamOutlines, "/research/cards", "")).toBe(false);
    expect(isToolActive(sharedCites, "/research/cards", null)).toBe(true);
  });

  it("still matches plain paths and accepts a leading ?", () => {
    expect(isToolActive(topicStarters, "/vcx27", "")).toBe(true);
    expect(isToolActive(teamOutlines, "/research/cards", "?searchOutlines=1")).toBe(true);
  });
});
