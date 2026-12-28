/**
 * @fileoverview Watch Debates (`/videos/rounds`) lists competitive Extemp
 * rounds in Formats linking to `/videos/extemp`, while Extemp lectures stay on
 * Lectures under Speech events as `Extemp lectures` (`/lectures/extemporaneous`).
 */

import { describe, it, expect, vi } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";

const nav = vi.hoisted(() => ({
  pathname: "/videos/rounds",
  params: { category: "rounds" } as Record<string, string>,
}));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: unknown; alt?: string }) =>
    createElement("img", { src: typeof src === "string" ? src : (src as { src: string })?.src, alt }),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
    "aria-current": ariaCurrent,
  }: {
    href: string;
    children?: unknown;
    className?: string;
    "aria-current"?: string;
  }) =>
    createElement("a", { href, className, "aria-current": ariaCurrent }, children as never),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useParams: () => nav.params,
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

const { LecturesVideoGridView } = await import("../src/panels/LecturesVideoGridView");

const noop = () => {};
const ref = { current: null };

const lectureCategories = [
  { key: "wsd", label: "WSD", count: 25, maxViews: 10 },
  { key: "extemporaneous", label: "Extemporaneous", count: 26, maxViews: 10 },
  { key: "demo_debates", label: "Demo Debates", count: 5, maxViews: 10 },
];

function render(overrides: Record<string, unknown> = {}): string {
  const props = {
    searchTerm: "",
    sortOrder: "newest",
    selectedYear: "all",
    isSearchFocused: false,
    showThumbnails: true,
    viewMode: "list",
    showFavoritesOnly: false,
    stackedPlaylists: false,
    currentCategory: "lectures",
    totalVideos: 0,
    facets: null,
    searchSuggestions: { keywords: [], tournaments: [] },
    isLoading: false,
    errorMessage: "",
    isLoadingMore: false,
    currentVideos: [],
    favorites: new Set<string>(),
    hiddenVideos: new Set<string>(),
    topPicks: new Set<string>(),
    topics: undefined,
    lectureCategories,
    loadMoreTriggerRef: ref,
    videoContainerRef: ref,
    videosSectionRef: ref,
    quickLinkCounts: { extemp: 33, wsd: 25, mock_trial: 37 },
    selectedCategory: "all",
    onSearchChange: noop,
    onSearchFocus: noop,
    onSearchBlur: noop,
    onClearSearch: noop,
    onSortChange: noop,
    onYearChange: noop,
    onToggleThumbnails: noop,
    onViewModeChange: noop,
    onToggleFavoritesOnly: noop,
    onHideVideo: noop,
    onUnhideVideo: noop,
    onStyleChange: noop,
    ...overrides,
  };
  return renderToStaticMarkup(createElement(LecturesVideoGridView, props as never));
}

describe("Extemp rounds and Extemp lectures shelves on the video library", () => {
  it("lists Extemp rounds in Watch Debates Formats with the style-11 count, not lectures", () => {
    nav.pathname = "/videos/rounds";
    nav.params = { category: "rounds" };
    const html = render();
    expect(html).toContain('href="/videos/extemp"');
    expect(html).toContain("Extemp rounds");
    expect(html).toContain(">33<");
    expect(html).not.toContain('href="/lectures/extemporaneous"');
    expect(html).not.toContain("Extemp lectures");
    expect(html).not.toContain(">26<");
  });

  it("keeps the Watch Formats bar visible with Extemp rounds selected on /videos/extemp", () => {
    nav.pathname = "/videos/extemp";
    nav.params = { category: "extemp" };
    const html = render({ selectedStyle: 11 });
    expect(html).toContain('href="/videos/extemp"');
    expect(html).toContain("Extemp rounds");
    expect(html).toContain(">33<");
    expect(html).not.toContain('href="/lectures/extemporaneous"');
  });

  it("keeps Extemp lectures under Speech events on the Lectures gallery", () => {
    nav.pathname = "/lectures";
    nav.params = { category: "lectures" };
    const html = render();
    expect(html).toContain('href="/lectures/extemporaneous"');
    expect(html).toContain("Extemp lectures");
    expect(html).toContain(">26<");
    expect(html).not.toContain('href="/videos/extemp"');
    expect(html).not.toContain("Extemp rounds");
  });
});
