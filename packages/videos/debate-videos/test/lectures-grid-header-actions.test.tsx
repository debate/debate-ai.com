/**
 * @fileoverview The video grid renders host-supplied header actions (the app's
 * account-sync badge / Save now) beside the search bar, and renders nothing
 * extra when the host passes none.
 */

import { describe, it, expect, vi } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: unknown; alt?: string }) =>
    createElement("img", { src: typeof src === "string" ? src : (src as { src: string })?.src, alt }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: unknown }) =>
    createElement("a", { href, ...rest }, children as never),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/videos",
  useParams: () => ({}),
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

// LibraryToolbarControls reads playlist localStorage through useSyncExternalStore.
vi.mock("../src/hooks/useVideoPlaylists", () => ({
  useVideoPlaylists: () => ({
    userPlaylists: [],
    premade: [],
    favoriteIds: [],
    selected: { kind: "favorites", id: "favorites", name: "Favorites" },
    atLimit: false,
    select: () => {},
    create: () => ({ ok: false, error: "unused" }),
    rename: () => ({ ok: false, error: "unused" }),
    remove: () => {},
    setMembership: () => {},
    setPublic: async () => ({ ok: true }),
  }),
}));

// The rankings adapter re-exports a git submodule that is absent from some
// checkouts; the grid view never touches it, so stub it out.
vi.mock("@debate-ai/rankings", () => ({
  RANKING_DATASETS: [],
  loadRankingDataset: async () => null,
  normalizeSchool: (name: string) => name,
  // Read at import time by `leaderboardUtils.ts` (via the package index).
  RATING_TOOLTIP_SUMMARY: "",
  RATING_METHOD_DOCS_HREF: "",
}));
vi.mock("@debate-ai/rankings/src/format-count", () => ({
  formatCount: (n: number) => String(n),
}));

const { LecturesVideoGridView } = await import("../src/panels/LecturesVideoGridView");

const noop = () => {};
const ref = { current: null };

function render(
  headerActionsSlot?: React.ReactNode,
  overrides: { currentCategory?: string } = {},
): string {
  const props = {
    searchTerm: "",
    sortOrder: "newest",
    selectedYear: "all",
    isSearchFocused: false,
    showThumbnails: true,
    viewMode: "grid",
    showFavoritesOnly: false,
    stackedPlaylists: false,
    currentCategory: overrides.currentCategory ?? "lectures",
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
    lectureCategories: [],
    loadMoreTriggerRef: ref,
    videoContainerRef: ref,
    videosSectionRef: ref,
    quickLinkCounts: {},
    showLectureCategories: false,
    selectedCategory: "all",
    youtubeStats: null,
    onSearchChange: noop,
    onSearchFocus: noop,
    onSearchBlur: noop,
    onClearSearch: noop,
    onSortChange: noop,
    onYearChange: noop,
    onToggleThumbnails: noop,
    onViewModeChange: noop,
    onToggleFavoritesOnly: noop,
    onToggleStackedPlaylists: noop,
    onToggleLectureCategories: noop,
    onHideVideo: noop,
    onUnhideVideo: noop,
    onStyleChange: noop,
    headerActionsSlot,
  };
  return renderToStaticMarkup(createElement(LecturesVideoGridView, props as never));
}

describe("LecturesVideoGridView headerActionsSlot", () => {
  it("renders the host's header actions", () => {
    expect(render(createElement("span", { "data-testid": "sync-badge" }, "Saved"))).toContain('data-testid="sync-badge"');
  });

  it("renders without header actions", () => {
    expect(render()).not.toContain("sync-badge");
  });
});

describe("LecturesVideoGridView Hall of Fame", () => {
  it("does not show the All Time Greatest Legends banner (that lives on rankings All time)", () => {
    const html = render(undefined, { currentCategory: "topPicks" });
    expect(html).not.toContain("All Time Greatest Legends");
    expect(html).not.toContain("goat-dots-title");
  });
});

describe("LecturesVideoGridView sticky search row", () => {
  it("pins the search row to the top, starting expanded", () => {
    const html = render(createElement("span", { "data-testid": "sync-badge" }, "Saved"));
    const row = html.match(/<div[^>]*class="[^"]*sticky top-0[^"]*"[^>]*>/)?.[0];
    expect(row).toBeDefined();
    // Not compact until the page has scrolled past it.
    expect(row).not.toContain("data-compact");
    expect(row).toContain("border-transparent");
    // The search box and host actions live inside the sticky row.
    const tail = html.slice(html.indexOf(row!));
    expect(tail.indexOf('placeholder="Search..."')).toBeGreaterThan(-1);
  });

  it("puts icon-only Watch history, Playlists and results controls on the sticky row", () => {
    const html = render();
    expect(html).not.toContain('aria-label="Submit a video or channel"');
    expect(html).toContain('data-testid="watch-history-toolbar"');
    expect(html).toContain('aria-label="Watch history"');
    expect(html).toContain('data-testid="playlists-toolbar-select"');
    expect(html).toContain('aria-label="Playlists"');
    expect(html).toContain('data-testid="library-results-controls"');
    expect(html).not.toMatch(/>Watch history</);
    // Search flexes so these stay on the sticky row with the other controls.
    expect(html).toContain("min-w-0 flex-1 max-w-2xl");
    // Order in the sticky row: history, playlists, then results controls.
    expect(html.indexOf('data-testid="watch-history-toolbar"')).toBeLessThan(
      html.indexOf('data-testid="playlists-toolbar-select"'),
    );
    expect(html.indexOf('data-testid="playlists-toolbar-select"')).toBeLessThan(
      html.indexOf('data-testid="library-results-controls"'),
    );
    // Grid/row switching lives in the results controls menu, not the search bar.
    expect(html).not.toContain("lucide-layout-grid");
    expect(html).not.toContain("lucide-rows-3");
  });
});
