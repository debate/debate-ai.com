/**
 * @fileoverview Watch Debates (`/videos/rounds`) lists recorded Parliamentary
 * rounds in Formats (`/videos/parli`). Parli lectures stay on `/lectures/parli`.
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
  default: ({ href, children }: { href: string; children?: unknown }) =>
    createElement("a", { href }, children as never),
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
  { key: "parli", label: "Parli", count: 6, maxViews: 10 },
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
    quickLinkCounts: { parli: 18, wsd: 25 },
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

describe("Parli shelves on the video library", () => {
  it("links Watch Debates Formats Parli to recorded rounds, not lectures", () => {
    nav.pathname = "/videos/rounds";
    nav.params = { category: "rounds" };
    const html = render();
    expect(html).toContain('href="/videos/parli"');
    expect(html).toContain(">18<");
    expect(html).not.toContain('href="/lectures/parli"');
    expect(html).not.toContain(">6<");
  });

  it("keeps Parli lectures on the Lectures gallery", () => {
    nav.pathname = "/lectures";
    nav.params = { category: "lectures" };
    const html = render();
    expect(html).toContain('href="/lectures/parli"');
    expect(html).toContain(">6<");
    expect(html).not.toContain('href="/videos/parli"');
  });
});
