/**
 * @fileoverview `isToolActive` — query-aware active state for rows that share
 * a path (e.g. Shared Cites vs a `?searchOutlines=1` deep-link).
 */

import { describe, expect, it } from "vite-plus/test";
import { isToolActive } from "../src/components/navigation/sidebar-nav/ToolNavTree";
import type { SidebarToolLink } from "../src/components/navigation/sidebar-nav/sidebar-tool-sections";

const sharedCites = { href: "/research/cards", title: "Shared Cites" } as SidebarToolLink;
const outlinesDeepLink = {
  href: "/research/cards?searchOutlines=1",
  title: "Outlines",
} as SidebarToolLink;
const topicStarters = { href: "/vcx27", title: "Topic Starters" } as SidebarToolLink;
const myOutline = { href: "/reason-editor", title: "My Outlines" } as SidebarToolLink;

describe("isToolActive", () => {
  it("lights a query deep-link when searchOutlines=1, not Shared Cites", () => {
    expect(isToolActive(outlinesDeepLink, "/research/cards", "searchOutlines=1")).toBe(true);
    expect(isToolActive(sharedCites, "/research/cards", "searchOutlines=1")).toBe(false);
  });

  it("lights Shared Cites on the bare cards path", () => {
    expect(isToolActive(sharedCites, "/research/cards", "")).toBe(true);
    expect(isToolActive(outlinesDeepLink, "/research/cards", "")).toBe(false);
    expect(isToolActive(sharedCites, "/research/cards", null)).toBe(true);
  });

  it("still matches plain paths and accepts a leading ?", () => {
    expect(isToolActive(topicStarters, "/vcx27", "")).toBe(true);
    expect(isToolActive(myOutline, "/reason-editor", "")).toBe(true);
    expect(isToolActive(outlinesDeepLink, "/research/cards", "?searchOutlines=1")).toBe(true);
  });
});
