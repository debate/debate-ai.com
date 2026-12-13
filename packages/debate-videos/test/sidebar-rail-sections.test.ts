/**
 * @fileoverview The icon rail's sections are the expanded sidebar's own
 * sections: derived from the same link data, in the same order, with the same
 * labels, so the two cannot drift.
 */

import { describe, expect, it } from "vitest";

import {
  LEARNING_SECTION_ID,
  RAIL_DOCS_HOME_HREF,
  getSidebarRailSections,
  railSectionForPath,
} from "../src/components/navigation/sidebar-nav/sidebar-rail-sections";
import {
  LEARNING_LINKS,
  SIDEBAR_TOOL_SECTIONS,
  VIDEOS_SECTION_DEBATE_LINKS,
} from "../src/components/navigation/sidebar-nav/sidebar-tool-sections";
import {
  VIDEO_GOAT_LINK,
  VIDEO_ROUNDS_LINK,
} from "../src/components/navigation/sidebar-nav/sidebar-video-links";

describe("getSidebarRailSections", () => {
  const sections = getSidebarRailSections();

  it("is Debates, then every tool section in its own order, then Learning", () => {
    expect(sections.map((section) => section.id)).toEqual([
      "videos",
      ...SIDEBAR_TOOL_SECTIONS.map((section) => section.id),
      LEARNING_SECTION_ID,
    ]);
  });

  it("gives every section a title, an icon and at least one link", () => {
    for (const section of sections) {
      expect(section.title).toBeTruthy();
      expect(section.icon).toBeTruthy();
      expect(section.links.length).toBeGreaterThan(0);
    }
  });

  it("lists each tool section's links exactly as the tree does", () => {
    for (const toolSection of SIDEBAR_TOOL_SECTIONS) {
      const section = sections.find((candidate) => candidate.id === toolSection.id)!;
      expect(section.title).toBe(toolSection.title);
      expect(section.icon).toBe(toolSection.icon);
      expect(section.links).toEqual(toolSection.tools);
    }
  });

  it("lists the rows under the tree's Debates node without Hall of Fame", () => {
    const videos = sections.find((section) => section.id === "videos")!;
    expect(videos.title).toBe("Debate");
    expect(videos.links.map((link) => [link.title, link.href])).toEqual([
      [VIDEO_ROUNDS_LINK.title, VIDEO_ROUNDS_LINK.href],
      ...VIDEOS_SECTION_DEBATE_LINKS.map((link) => [link.title, link.href]),
    ]);
    expect(videos.links.map((link) => link.href)).not.toContain(VIDEO_GOAT_LINK.href);
    expect(videos.links.map((link) => link.title)).not.toContain(VIDEO_GOAT_LINK.title);
  });

  it("lists Learning's pinned links and the docs home, opened with a page load", () => {
    const learning = sections.find((section) => section.id === LEARNING_SECTION_ID)!;
    expect(learning.links.slice(0, LEARNING_LINKS.length).map((link) => link.href)).toEqual(
      LEARNING_LINKS.map((link) => link.href),
    );
    expect(learning.links[0]).toMatchObject({ href: "/news", title: "Forums" });
    expect(learning.links[1]).toMatchObject({ href: "/lectures", title: "Lectures" });
    const docs = learning.links.at(-1)!;
    expect(docs.href).toBe(RAIL_DOCS_HOME_HREF);
    expect(docs.reloadDocument).toBe(true);
  });
});

describe("railSectionForPath", () => {
  it("follows the tree's own matching", () => {
    expect(railSectionForPath("/videos/rounds")).toBe("videos");
    expect(railSectionForPath("/lectures/wsd")).toBe("videos");
    // Former Debates tools now open the merged Debates section.
    expect(railSectionForPath("/debate")).toBe("videos");
    expect(railSectionForPath("/tournament")).toBe("videos");
    expect(railSectionForPath("/practice/debates")).toBe("videos");
    expect(railSectionForPath("/rank")).toBe("videos");
  });

  it("puts the docs and the pinned learning pages in Learning", () => {
    expect(railSectionForPath("/docs")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/docs/features/timers")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/lectures")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/lectures/topic_lectures")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/docs/debate-basics/formats-rules")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/practice/rules")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/docs/debate-basics/glossary")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/practice/glossary")).toBe(LEARNING_SECTION_ID);
  });

  it("puts My Outlines and Topics under Research and leaves topic-starter /docs unclaimed", () => {
    expect(railSectionForPath("/reason-editor")).toBe("research");
    expect(railSectionForPath("/topics")).toBe("research");
    expect(railSectionForPath("/docs/vcx27/neg/cp")).toBeNull();
    expect(railSectionForPath(null)).toBeNull();
  });

  it("puts Forums (/news) under Learning", () => {
    expect(railSectionForPath("/news")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/practice/forums/t1")).toBe(LEARNING_SECTION_ID);
  });
});
