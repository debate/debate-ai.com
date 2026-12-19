/**
 * @fileoverview Pins the Videos half of the sidebar to one list.
 *
 * The sidebar is `md+` only, so every one of these destinations reaches a
 * phone through some other surface — the quick-link tiles on `/videos`, and
 * the app dock's Settings menu everywhere else. Each surface used to restate
 * the links, which is how the glossary/rankings pair ended up in the sidebar
 * and in no mobile menu at all. These tests hold the two in-package surfaces
 * to `SIDEBAR_VIDEO_LINKS`; the app's
 * `lib/nav/__tests__/dock-menu-sections.test.ts` holds the menu to it.
 */

import { describe, it, expect, vi } from "vite-plus/test";
import { isVideoLibraryPath } from "../src/components/navigation/sidebar-nav/sidebar-routes";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import {
  SIDEBAR_VIDEO_LINKS,
  SIDEBAR_VIDEO_LINKS_BY_ID,
  VIDEO_ROUNDS_LINK,
  VIDEO_STRATEGY_LECTURES_LINK,
  VIDEO_GOAT_LINK,
  VIDEO_LIBRARY_LINKS,
  VIDEO_LIBRARY_QUICK_LINKS,
  VIDEO_REFERENCE_LINKS,
  VIDEO_ALL_VIDEOS_FILTER_LINKS,
  VIDEO_COLLEGE_FILTER_LINKS,
} from "../src/components/navigation/sidebar-nav/sidebar-video-links";

vi.mock("next/image", () => ({
  default: ({ src, alt, className }: { src: unknown; alt?: string; className?: string }) =>
    createElement("img", {
      src: typeof src === "string" ? src : (src as { src: string }).src,
      alt,
      className,
    }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children?: unknown; className?: string }) =>
    createElement("a", { href, className }, children as never),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/videos",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@debate-ai/rankings/src/leaderboard/hooks/useSeasonRankingsSidebarCount", () => ({
  useSeasonRankingsSidebarCount: () => undefined,
}));

const { VideoSidebarTree } = await import("../src/components/navigation/sidebar-nav/VideoSidebarTree");
const { QuickLinksGrid } = await import("../src/components/navigation/category-gallery/QuickLinksGrid");
const { VIDEOS_SECTION_DEBATE_LINKS } = await import(
  "../src/components/navigation/sidebar-nav/sidebar-tool-sections"
);

function sidebarHtml(): string {
  return renderToStaticMarkup(
    createElement(VideoSidebarTree, {}),
  );
}

function hrefsIn(html: string): string[] {
  return [...html.matchAll(/<a[^>]*\shref="([^"]*)"/g)].map(([, href]) => href);
}

/** A title as React's own static-markup renderer would escape it into HTML
 *  text — `&` becomes `&amp;`, so a raw `html.toContain(link.title)` check
 *  would never find titles that contain ampersands. */
function htmlEscaped(title: string): string {
  return title.replace(/&/g, "&amp;");
}

describe("SIDEBAR_VIDEO_LINKS", () => {
  it("is the library rows under Debates, Watch Debates first", () => {
    // Lectures moved under Learning; My Playlists / Watch History are
    // toolbar controls, not sidebar rows. Hall of Fame is videos-page only.
    // Former Debates tools follow these library rows via VIDEOS_SECTION_DEBATE_LINKS.
    expect(SIDEBAR_VIDEO_LINKS).toEqual([
      VIDEO_ROUNDS_LINK,
    ]);
    expect(SIDEBAR_VIDEO_LINKS.map((link) => link.href)).not.toContain(VIDEO_GOAT_LINK.href);
    expect(VIDEO_LIBRARY_QUICK_LINKS).toContainEqual(VIDEO_GOAT_LINK);
    expect(VIDEO_LIBRARY_LINKS.map((link) => link.id)).toEqual(["favorites", "history"]);
  });

  it("leads with Watch Debates, and keeps Lectures for the library tiles", () => {
    expect(SIDEBAR_VIDEO_LINKS[0]).toMatchObject({ href: "/videos/rounds", title: "Watch Debates" });
    expect(SIDEBAR_VIDEO_LINKS.map((link) => link.href)).not.toContain("/lectures");
    expect(VIDEO_STRATEGY_LECTURES_LINK).toMatchObject({ href: "/lectures", title: "Lectures" });
  });

  it("no longer lists All Videos, Lectures or the per-format pages", () => {
    const hrefs = SIDEBAR_VIDEO_LINKS.map((link) => link.href);
    for (const gone of ["/videos", "/videos/college", "/videos/policy", "/videos/ld", "/videos/pf"]) {
      expect(hrefs).not.toContain(gone);
    }
    const html = sidebarHtml();
    for (const title of ["All Videos", "NDT", "College Policy", "HS Policy", "HS Individual", "HS Forum"]) {
      expect(html).not.toContain(title);
    }
  });

  it("carries no duplicate id or destination", () => {
    const ids = SIDEBAR_VIDEO_LINKS.map((link) => link.id);
    const hrefs = SIDEBAR_VIDEO_LINKS.map((link) => link.href);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("points every link at a video library route", () => {
    for (const link of SIDEBAR_VIDEO_LINKS) {
      expect(isVideoLibraryPath(link.href)).toBe(true);
      expect(link.title.length).toBeGreaterThan(0);
    }
  });

  it("indexes the same links by id", () => {
    for (const link of SIDEBAR_VIDEO_LINKS) {
      expect(SIDEBAR_VIDEO_LINKS_BY_ID[link.id]).toEqual(link);
    }
  });
});

describe("the surfaces that render them", () => {
  it("gives the sidebar tree a link for every video destination", () => {
    // Lectures is under Learning; former Debates tools follow the
    // library rows under Videos.
    const html = sidebarHtml();
    const hrefs = hrefsIn(html);
    for (const link of SIDEBAR_VIDEO_LINKS) {
      expect(hrefs).toContain(link.href);
      expect(html).toContain(htmlEscaped(link.title));
    }
    expect(hrefs).toContain("/lectures");
    expect(html).toContain("Lectures");
  });

  it("gives the mobile quick-link tiles one per library destination", () => {
    // The tiles are the sidebar's stand-in on `/videos` below `md`, and still
    // include Lectures even though Learning owns that sidebar row.
    const html = renderToStaticMarkup(createElement(QuickLinksGrid, {}));
    const hrefs = hrefsIn(html);
    expect(hrefs).toHaveLength(VIDEO_LIBRARY_QUICK_LINKS.length);
    for (const link of VIDEO_LIBRARY_QUICK_LINKS) {
      expect(hrefs).toContain(link.href);
      expect(html).toContain(htmlEscaped(link.title));
    }
  });

  it("lists the former Debates rows under Debates, not as tiles", () => {
    const html = sidebarHtml();
    const hrefs = hrefsIn(html);
    const tiles = hrefsIn(renderToStaticMarkup(createElement(QuickLinksGrid, {})));
    for (const link of VIDEOS_SECTION_DEBATE_LINKS) {
      expect(hrefs).toContain(link.href);
      expect(html).toContain(htmlEscaped(link.title));
    }
    // Topics is a Research row now, still rendered by VideoSidebarTree via
    // ToolNavTree; library tiles keep filtering the reference pair out.
    for (const link of VIDEO_REFERENCE_LINKS) {
      expect(hrefs).toContain(link.href);
      expect(VIDEOS_SECTION_DEBATE_LINKS.some((row) => row.href === link.href)).toBe(false);
      expect(tiles).not.toContain(link.href);
    }
    expect(html).not.toContain(">Hall of Fame<");
    expect(html.indexOf(">Watch Debates<")).toBeLessThan(html.indexOf(">Live Debate<"));
    expect(html.indexOf(">Live Debate<")).toBeLessThan(html.indexOf(">Practice<"));
    expect(html.indexOf(">Practice<")).toBeLessThan(html.indexOf(">Tournaments<"));
  });
});

describe("the WSD, ACC, Parli, Congress, Speech and Mock Trial collections", () => {
  it("offer ACC and Parli on College Team Debate", () => {
    expect(VIDEO_COLLEGE_FILTER_LINKS.map((link) => link.href)).toEqual(["/videos/acc", "/videos/parli"]);
  });

  it("are not sidebar destinations", () => {
    const sidebarHrefs = new Set(SIDEBAR_VIDEO_LINKS.map((link) => link.href));
    expect(VIDEO_ALL_VIDEOS_FILTER_LINKS.map((link) => link.id)).toEqual([
      "wsd",
      "acc",
      "parli",
      "congress",
      "speech",
      "mock_trial",
    ]);
    for (const link of VIDEO_ALL_VIDEOS_FILTER_LINKS) {
      expect(sidebarHrefs).not.toContain(link.href);
    }
  });

  it("appear in neither the sidebar tree nor the mobile tiles", () => {
    const sidebar = hrefsIn(sidebarHtml());
    const tiles = hrefsIn(renderToStaticMarkup(createElement(QuickLinksGrid, {})));
    for (const link of VIDEO_ALL_VIDEOS_FILTER_LINKS) {
      expect(sidebar).not.toContain(link.href);
      expect(tiles).not.toContain(link.href);
    }
  });
});
