/**
 * @fileoverview The icon rail's sections are the expanded sidebar's own
 * sections: derived from the same link data, in the same order, with the same
 * labels, so the two cannot drift. Learn apps join Debate + Research on the
 * half-collapsed rail.
 */

import { describe, expect, it } from "vite-plus/test";
import {
  IconCollectiveMind,
  IconDoc,
  IconFlowFlower,
  IconRoundsYoutube,
} from "@debate-ai/icons/app-icons";

import {
  LEARNING_SECTION_ID,
  RAIL_DOCS_HOME_HREF,
  RAIL_JOURNAL_HOME_HREF,
  getSidebarRailAppGroups,
  getSidebarRailApps,
  getSidebarRailSections,
  isSidebarRailAppActive,
  railSectionForPath,
} from "../src/components/navigation/sidebar-nav/sidebar-rail-sections";
import { isImageIconSource } from "../src/components/navigation/sidebar-nav/icon-kind";
import {
  LEARNING_LINKS,
  SIDEBAR_TOOL_SECTIONS,
  VIDEOS_SECTION_DEBATE_LINKS,
} from "../src/components/navigation/sidebar-nav/sidebar-tool-sections";
import {
  VIDEO_GOAT_LINK,
  VIDEO_ROUNDS_LINK,
} from "../src/components/navigation/sidebar-nav/sidebar-video-links";

describe("getSidebarRailApps", () => {
  const apps = getSidebarRailApps();

  it("is Debate + Research + Learn apps in tree order", () => {
    expect(apps.map((app) => [app.title, app.href])).toEqual([
      [VIDEO_ROUNDS_LINK.title, VIDEO_ROUNDS_LINK.href],
      ...VIDEOS_SECTION_DEBATE_LINKS.map((link) => [link.title, link.href]),
      ...SIDEBAR_TOOL_SECTIONS.flatMap((section) =>
        section.tools.map((tool) => [tool.title, tool.href]),
      ),
      ["Lectures", "/lectures"],
      ["Forums", "/news"],
      ["AI Journal", RAIL_JOURNAL_HOME_HREF],
      ["Learn to Debate", RAIL_DOCS_HOME_HREF],
    ]);
    expect(apps).toHaveLength(14);
  });

  it("gives every app a short label, description and icon", () => {
    for (const app of apps) {
      expect(app.shortTitle).toBeTruthy();
      expect(app.description.length).toBeGreaterThan(10);
      expect(app.icon).toBeTruthy();
    }
  });

  it("labels the /debate rail app Round and keeps its href", () => {
    const debate = apps.find((app) => app.href === "/debate")!;
    expect(debate.href).toBe("/debate");
    expect(debate.shortTitle).toBe("Round");
    expect(debate.title).toBe("Live Debate");
  });

  it("labels the /tournament rail app Tournament, keeps its href, and uses a compact label", () => {
    const tournament = apps.find((app) => app.href === "/tournament")!;
    expect(tournament.href).toBe("/tournament");
    expect(tournament.shortTitle).toBe("Tournament");
    expect(tournament.title).toBe("Tournaments");
    expect(tournament.compactLabel).toBe(true);
    expect(
      apps.filter((app) => app.compactLabel).map((app) => app.href),
    ).toEqual(["/tournament"]);
  });

  it("prefers colored Debate app icons where a dock/tile asset maps", () => {
    const byHref = (href: string) => apps.find((app) => app.href === href)!;
    expect(byHref("/videos/rounds").icon).toBe(IconRoundsYoutube);
    expect(byHref("/debate").icon).toBe(IconFlowFlower);
    expect(byHref("/research/agents").icon).toBe(IconDoc);
    expect(byHref("/research/cards").icon).toBe(IconCollectiveMind);
    expect(isImageIconSource(byHref("/lectures").icon)).toBe(true);
    expect(isImageIconSource(byHref("/rank").icon)).toBe(true);
    // No colored Forums asset — Lucide stays.
    expect(isImageIconSource(byHref("/news").icon)).toBe(false);
    expect(apps.map((app) => app.href)).not.toContain("/topics");
  });

  it("puts Lectures, Forums, AI Journal and Docs on the Learn stack", () => {
    const learn = apps.filter((app) => app.group === "learn");
    expect(learn.map((app) => app.href)).toEqual([
      "/lectures",
      "/news",
      RAIL_JOURNAL_HOME_HREF,
      RAIL_DOCS_HOME_HREF,
    ]);
    expect(learn.find((app) => app.href === "/lectures")).toMatchObject({
      title: "Lectures",
      shortTitle: "Lectures",
    });
    expect(learn.find((app) => app.href === "/news")).toMatchObject({
      title: "Forums",
      shortTitle: "Forums",
    });
    expect(learn.find((app) => app.href === RAIL_JOURNAL_HOME_HREF)).toMatchObject({
      title: "AI Journal",
      shortTitle: "Journal",
      reloadDocument: true,
    });
    expect(learn.find((app) => app.href === RAIL_DOCS_HOME_HREF)).toMatchObject({
      title: "Learn to Debate",
      shortTitle: "Docs",
      reloadDocument: true,
    });
    expect(apps.map((app) => app.href)).not.toContain(VIDEO_GOAT_LINK.href);
  });

  it("groups Debate, Research, then Learn stacks", () => {
    const groups = getSidebarRailAppGroups();
    expect(groups.map((group) => group.id)).toEqual(["debate", "research", "learn"]);
    expect(groups[0].apps).toHaveLength(6);
    expect(groups[1].apps).toHaveLength(4);
    expect(groups[2].apps).toHaveLength(4);
    expect(groups[0].apps.every((app) => app.group === "debate")).toBe(true);
    expect(groups[1].apps.every((app) => app.group === "research")).toBe(true);
    expect(groups[2].apps.every((app) => app.group === "learn")).toBe(true);
  });
});

describe("isSidebarRailAppActive", () => {
  const apps = getSidebarRailApps();
  const byHref = (href: string) => apps.find((app) => app.href === href)!;

  it("keeps Debate / Research exact matching and Teamwork aliases", () => {
    expect(isSidebarRailAppActive(byHref("/research"), "/research")).toBe(true);
    expect(isSidebarRailAppActive(byHref("/research"), "/research/market")).toBe(true);
    expect(isSidebarRailAppActive(byHref("/research"), "/research/market/listing-1")).toBe(true);
    expect(isSidebarRailAppActive(byHref("/research"), "/research/cards")).toBe(false);
  });

  it("lights Forums on /news and forum thread aliases", () => {
    expect(isSidebarRailAppActive(byHref("/news"), "/news")).toBe(true);
    expect(isSidebarRailAppActive(byHref("/news"), "/practice/forums/t1")).toBe(true);
  });

  it("lights Lectures on the lecture library, not Formats under /lectures", () => {
    expect(isSidebarRailAppActive(byHref("/lectures"), "/lectures")).toBe(true);
    expect(isSidebarRailAppActive(byHref("/lectures"), "/lectures/topic_lectures")).toBe(true);
    expect(isSidebarRailAppActive(byHref("/lectures"), "/lectures/wsd")).toBe(false);
    expect(isSidebarRailAppActive(byHref("/lectures"), "/lectures/mock_trial")).toBe(true);
    expect(isSidebarRailAppActive(byHref("/lectures"), "/lectures/parli")).toBe(true);
  });

  it("lights AI Journal under /journal and Docs under any help /docs path", () => {
    expect(isSidebarRailAppActive(byHref(RAIL_JOURNAL_HOME_HREF), "/journal")).toBe(true);
    expect(isSidebarRailAppActive(byHref(RAIL_JOURNAL_HOME_HREF), "/journal/critiques")).toBe(true);
    expect(RAIL_DOCS_HOME_HREF).toBe("/docs/features");
    expect(isSidebarRailAppActive(byHref(RAIL_DOCS_HOME_HREF), "/docs")).toBe(true);
    expect(isSidebarRailAppActive(byHref(RAIL_DOCS_HOME_HREF), "/docs/features")).toBe(true);
    expect(isSidebarRailAppActive(byHref(RAIL_DOCS_HOME_HREF), "/docs/debate-basics")).toBe(true);
    expect(isSidebarRailAppActive(byHref(RAIL_DOCS_HOME_HREF), "/docs/features/timers")).toBe(true);
    expect(isSidebarRailAppActive(byHref(RAIL_DOCS_HOME_HREF), "/docs/vcx27/neg/cp")).toBe(false);
  });
});

describe("getSidebarRailSections", () => {
  const sections = getSidebarRailSections();

  it("is Debates, then every tool section in its own order, then Learning", () => {
    expect(sections.map((section) => section.id)).toEqual([
      "videos",
      ...SIDEBAR_TOOL_SECTIONS.map((section) => section.id),
      LEARNING_SECTION_ID,
    ]);
  });

  it("lists Learning's pinned links and the docs home for the expanded tree", () => {
    const learning = sections.find((section) => section.id === LEARNING_SECTION_ID)!;
    expect(learning.links.slice(0, LEARNING_LINKS.length).map((link) => link.href)).toEqual(
      LEARNING_LINKS.map((link) => link.href),
    );
    expect(learning.links[0]).toMatchObject({ href: "/lectures", title: "Lectures" });
    expect(learning.links[1]).toMatchObject({ href: "/news", title: "Forums" });
    const docs = learning.links.at(-1)!;
    expect(docs.href).toBe(RAIL_DOCS_HOME_HREF);
    expect(docs.reloadDocument).toBe(true);
  });
});

describe("railSectionForPath", () => {
  it("follows the tree's own matching", () => {
    expect(railSectionForPath("/videos/rounds")).toBe("videos");
    expect(railSectionForPath("/lectures/wsd")).toBe("videos");
    expect(railSectionForPath("/lectures/mock_trial")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/lectures/parli")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/videos/parli")).toBe("videos");
    // Former Debates tools now open the merged Debates section.
    expect(railSectionForPath("/debate")).toBe("videos");
    expect(railSectionForPath("/tournament")).toBe("videos");
    expect(railSectionForPath("/practice/debates")).toBe("videos");
    expect(railSectionForPath("/rank")).toBe("videos");
  });

  it("puts the docs, journal and the pinned learning pages in Learning", () => {
    expect(railSectionForPath("/docs")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/docs/features/timers")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/journal")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/journal/critiques")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/lectures")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/lectures/topic_lectures")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/docs/debate-basics/formats-rules")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/practice/rules")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/docs/debate-basics/glossary")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/practice/glossary")).toBe(LEARNING_SECTION_ID);
  });

  it("puts My Outlines under Research, Topics under Debates via Practice, and leaves topic-starter /docs unclaimed", () => {
    expect(railSectionForPath("/reason-editor")).toBe("research");
    expect(railSectionForPath("/topics")).toBe("videos");
    expect(railSectionForPath("/practice/statistics")).toBe("videos");
    expect(railSectionForPath("/docs/vcx27/neg/cp")).toBeNull();
    expect(railSectionForPath(null)).toBeNull();
  });

  it("puts Forums (/news) under Learning", () => {
    expect(railSectionForPath("/news")).toBe(LEARNING_SECTION_ID);
    expect(railSectionForPath("/practice/forums/t1")).toBe(LEARNING_SECTION_ID);
  });
});
