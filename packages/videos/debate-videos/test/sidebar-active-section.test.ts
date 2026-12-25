/**
 * @fileoverview Pins which sidebar section a route opens.
 *
 * Every section starts expanded now, so this mapping no longer decides which
 * links exist in the DOM. What it still decides is which section a navigation
 * *re-opens*: follow a link into a section you had collapsed by hand and that
 * section expands again, rather than leaving you on a page whose nav is shut.
 * Getting it wrong means exactly that — a collapsed section stays collapsed
 * under the page it holds.
 */

import { describe, it, expect } from "vite-plus/test";
import {
  VIDEOS_SECTION_ID,
  sidebarSectionForPath,
} from "../src/components/navigation/sidebar-nav/sidebar-active-section";

describe("sidebarSectionForPath", () => {
  it("puts every videos route in the Debates section", () => {
    expect(sidebarSectionForPath("/videos")).toBe(VIDEOS_SECTION_ID);
    expect(sidebarSectionForPath("/videos/pf")).toBe(VIDEOS_SECTION_ID);
    // Formats-section `/lectures/...` pages still reopen Debates; bare
    // `/lectures` is a Learning row (`railSectionForPath` / DocsNavTree).
    expect(sidebarSectionForPath("/lectures")).toBe(VIDEOS_SECTION_ID);
    expect(sidebarSectionForPath("/lectures/wsd")).toBe(VIDEOS_SECTION_ID);
    expect(sidebarSectionForPath("/videos/philosophy___ir_theory")).toBe(VIDEOS_SECTION_ID);
  });

  it("opens nothing for a dock destination no tool section lists", () => {
    // These used to open an "Apps" node that restated the dock as text. The
    // tree no longer renders one, so nothing claims them. `/research/cards` is no
    // longer one of them — see the next case. `/doc` lost its Research row to
    // the dock's Docs icon; `/reason-editor` is claimed again as My Outlines;
    // `/debate` is claimed again as Live Debate under Debates.
    for (const href of ["/tools", "/doc"]) {
      expect(sidebarSectionForPath(href)).toBeNull();
    }
  });

  it("opens Debates for Live Debate at /debate", () => {
    expect(sidebarSectionForPath("/debate")).toBe(VIDEOS_SECTION_ID);
    expect(sidebarSectionForPath("/debate/glenbrooks")).toBe(VIDEOS_SECTION_ID);
  });

  it("opens Research for the dock's research tab, which sits under /research", () => {
    expect(sidebarSectionForPath("/research/docs")).toBe("research");
    expect(sidebarSectionForPath("/research/docs/cp-answer-to-states")).toBe("research");
  });

  it("opens Research for My Outlines at /reason-editor", () => {
    expect(sidebarSectionForPath("/reason-editor")).toBe("research");
    expect(sidebarSectionForPath("/reason-editor/warming-1ac")).toBe("research");
  });

  it("resolves a dock destination to the section that lists it", () => {
    // `/practice/debates` is a dock button and Videos' "Practice vs AI" row
    // (which also covers `/practice/versus-ai`); `/research/cards` is the dock's
    // Shared button and Research's "Shared Cites". With Debates merged into
    // Debates, the Debates section holds the practice row.
    expect(sidebarSectionForPath("/practice/debates")).toBe(VIDEOS_SECTION_ID);
    expect(sidebarSectionForPath("/practice/versus-ai")).toBe(VIDEOS_SECTION_ID);
    expect(sidebarSectionForPath("/research/cards")).toBe("research");
  });

  it("finds the section holding a tool route", () => {
    expect(sidebarSectionForPath("/coaching/progress")).toBe("research");
    expect(sidebarSectionForPath("/research/cards/library")).toBe("research");
    // Former Debates tools now open Videos. Practice vs AI aliases and the
    // former Prep Workspace's addresses stay under Research.
    expect(sidebarSectionForPath("/practice/debates")).toBe(VIDEOS_SECTION_ID);
    expect(sidebarSectionForPath("/practice/challenges")).toBe(VIDEOS_SECTION_ID);
    expect(sidebarSectionForPath("/practice/drills")).toBe(VIDEOS_SECTION_ID);
    expect(sidebarSectionForPath("/practice/prep")).toBe("research");
    expect(sidebarSectionForPath("/research/agents")).toBe("research");
    expect(sidebarSectionForPath("/practice/judge-decision")).toBeNull();
    // Teamwork (including former Coaching) ride with Research. Topics is a
    // Practice alias, so it opens Debates.
    expect(sidebarSectionForPath("/coaching")).toBe("research");
    expect(sidebarSectionForPath("/topics")).toBe(VIDEOS_SECTION_ID);
    expect(sidebarSectionForPath("/practice/statistics")).toBe(VIDEOS_SECTION_ID);
    expect(sidebarSectionForPath("/research/topics")).toBe(VIDEOS_SECTION_ID);
    // Forums, Rules & Glossary and Homepage sit in Learning, which
    // is the docs tree rather than a tool section, so this map does not claim
    // them (`DocsNavTree` / `railSectionForPath` open Learning instead).
    expect(sidebarSectionForPath("/news")).toBeNull();
    expect(sidebarSectionForPath("/practice/forums/t1")).toBeNull();
    // Team & School Rank and the other former Debates links open Videos.
    expect(sidebarSectionForPath("/rank")).toBe(VIDEOS_SECTION_ID);
    expect(sidebarSectionForPath("/rank/VCX")).toBe(VIDEOS_SECTION_ID);
    // Prediction Markets left the Debates tree; the standalone page aliases
    // Teamwork aliases under Research.
    expect(sidebarSectionForPath("/practice/predictions")).toBe("research");
    expect(sidebarSectionForPath("/tournament")).toBe(VIDEOS_SECTION_ID);
    expect(sidebarSectionForPath("/practice/rules")).toBeNull();
    expect(sidebarSectionForPath("/practice/features")).toBeNull();
  });

  it("matches nested paths under a link", () => {
    expect(sidebarSectionForPath("/practice/partners/setup")).toBe(VIDEOS_SECTION_ID);
  });

  it("returns null for a route the tree does not cover", () => {
    expect(sidebarSectionForPath("/settings")).toBeNull();
    expect(sidebarSectionForPath("")).toBeNull();
    expect(sidebarSectionForPath(null)).toBeNull();
    expect(sidebarSectionForPath(undefined)).toBeNull();
  });

  it("does not treat a prefix collision as a match", () => {
    // `/videostore` is not a videos route.
    expect(sidebarSectionForPath("/videostore")).toBeNull();
  });
});
