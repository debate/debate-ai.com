/**
 * @fileoverview The watch history as a listing of its own.
 *
 * Two things worth pinning. The route: `/videos/history` has to resolve
 * through `SLUG_MAP` to the history view — an unmapped slug is treated as a
 * *lecture category id*, so a missing entry there does not 404, it silently
 * renders an empty category page named "history".
 *
 * And its place in the chrome: Watch History used to be a Videos-sidebar
 * row after My Playlists; both now live beside the library search bar
 * (`LibraryToolbarControls`). The destination metadata stays in
 * `VIDEO_LIBRARY_LINKS` so other surfaces can name the routes without
 * putting them back in the tree.
 */

import { describe, it, expect, vi } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { SLUG_MAP } from "../src/panels/lectureRouteConfig";
import {
  SIDEBAR_VIDEO_LINKS,
  VIDEO_LIBRARY_LINKS,
} from "../src/components/navigation/sidebar-nav/sidebar-video-links";

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: unknown; alt?: string }) =>
    createElement("img", {
      src: typeof src === "string" ? src : (src as { src: string }).src,
      alt,
    }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: unknown }) =>
    createElement("a", { href, ...rest }, children as never),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/videos/history",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

vi.mock("@debate-ai/rankings/src/leaderboard/hooks/useSeasonRankingsSidebarCount", () => ({
  useSeasonRankingsSidebarCount: () => undefined,
}));

const { VideoSidebarTree } = await import(
  "../src/components/navigation/sidebar-nav/VideoSidebarTree"
);
const { LibraryToolbarControls } = await import(
  "../src/components/videos/search/LibraryToolbarControls"
);

/** The tree, with the lecture categories loaded as the live page has them. */
function sidebarHtml(): string {
  return renderToStaticMarkup(
    createElement(VideoSidebarTree, {
      activeId: "history",
      counts: { history: 7 },
    }),
  );
}

describe("the watch history's route", () => {
  it("maps /videos/history onto the history view", () => {
    expect(SLUG_MAP.history).toEqual({ view: "history" });
    expect(SLUG_MAP.watchhistory).toEqual({ view: "history" });
  });
});

describe("the watch history's place in the chrome", () => {
  it("stays named in VIDEO_LIBRARY_LINKS, right after My Playlists", () => {
    const ids = VIDEO_LIBRARY_LINKS.map((link) => link.id);
    expect(ids.indexOf("history")).toBe(ids.indexOf("favorites") + 1);

    const link = VIDEO_LIBRARY_LINKS.find((entry) => entry.id === "history");
    expect(link).toMatchObject({
      id: "history",
      href: "/videos/history",
      title: "Watch History",
    });
    expect(SIDEBAR_VIDEO_LINKS.some((entry) => entry.id === "history")).toBe(false);
  });

  it("is not a Videos-sidebar row", () => {
    const html = sidebarHtml();
    expect(html).not.toContain("Watch History");
    expect(html).not.toContain('href="/videos/history"');
    expect(html).not.toContain("My Playlists");
    expect(html).not.toContain('href="/videos/favorites"');
  });

  it("renders beside the library search bar as icon-only Watch history + Playlists", () => {
    const html = renderToStaticMarkup(createElement(LibraryToolbarControls));
    expect(html).toContain('aria-label="Watch history"');
    expect(html).toContain('href="/videos/history"');
    expect(html).toContain('data-testid="watch-history-toolbar"');
    expect(html).toContain('data-testid="playlists-toolbar-select"');
    expect(html).toContain('aria-label="Playlists"');
    // Visible trigger copy stays off the icon buttons (labels are aria/tooltip).
    expect(html).not.toMatch(/>Watch history</);
    expect(html).not.toMatch(/w-\[11\.5rem\]|sm:w-52/);
  });
});
