/** @vitest-environment jsdom */
/**
 * @fileoverview The `- Ln +` level stepper lives in the lectures toolbar, right
 * after the season dropdown, not in the grid header; it drives the round tree
 * below it. The toolbar and the grid's column header both stay pinned while
 * the page scrolls, stacked: the header sits directly under the toolbar.
 */

import { createElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { VideoType } from "../src/types/videos"
import { click, mount, type Mounted } from "./helpers/mount"

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: unknown; alt?: string }) =>
    createElement("img", { src: typeof src === "string" ? src : (src as { src: string })?.src, alt }),
}))
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: unknown }) => createElement("a", { href }, children as never),
}))
vi.mock("next/navigation", () => ({
  usePathname: () => "/videos",
  useParams: () => ({}),
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock("../src/components/navigation/sidebar-nav/DocsNavTree", () => ({ DocsNavTree: () => null }))
vi.mock("../src/components/navigation/sidebar-nav/ToolNavTree", () => ({
  ToolNavTree: () => null,
  // VideoSidebarTree imports isToolActive for the former Debates rows under Videos.
  isToolActive: () => false,
}))

const { LecturesVideoGridView } = await import("../src/panels/LecturesVideoGridView")

const noop = () => {}
const ref = { current: null }

const round: VideoType = [
  "vid-round",
  "Harvard Finals",
  "2025-02-14",
  "Debate Channel",
  1200,
  "",
  1,
  "Harvard",
  "Finals",
  "Team Aff",
  "Team Neg",
  true,
  "2-1",
  "Warming Advantage",
  "Cap K",
  false,
  null,
  2025,
]

function gridProps(overrides: Record<string, unknown> = {}) {
  return {
    searchTerm: "",
    sortOrder: "newest",
    selectedYear: "",
    isSearchFocused: false,
    showThumbnails: false,
    viewMode: "list",
    showFavoritesOnly: false,
    stackedPlaylists: false,
    currentCategory: "lectures",
    totalVideos: 1,
    facets: null,
    searchSuggestions: { keywords: [], tournaments: [] },
    isLoading: false,
    errorMessage: "",
    isLoadingMore: false,
    currentVideos: [round],
    favorites: new Set<string>(),
    hiddenVideos: new Set<string>(),
    topPicks: new Set<string>(),
    topics: undefined,
    lectureCategories: [],
    loadMoreTriggerRef: ref,
    videoContainerRef: ref,
    videosSectionRef: ref,
    quickLinkCounts: {},
    selectedCategory: "all",
    selectedStyle: 1,
    youtubeStats: null,
    statsModalOpen: false,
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
    onToggleFavorite: noop,
    onHideVideo: noop,
    onUnhideVideo: noop,
    onStatsModalOpenChange: noop,
    onStyleChange: noop,
    ...overrides,
  }
}

class FakeResizeObserver {
  static callbacks: ResizeObserverCallback[] = []
  constructor(callback: ResizeObserverCallback) {
    FakeResizeObserver.callbacks.push(callback)
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

let mounted: Mounted | undefined

beforeEach(() => {
  FakeResizeObserver.callbacks = []
  vi.stubGlobal("ResizeObserver", FakeResizeObserver)
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200 })))
  Element.prototype.scrollIntoView = () => {}
})

afterEach(async () => {
  await mounted?.unmount()
  mounted = undefined
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function render(overrides?: Record<string, unknown>) {
  mounted = await mount(createElement(LecturesVideoGridView, gridProps(overrides) as never))
  return mounted.container
}

const toolbarOf = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[class*="sticky"][class*="top-0"][class*="z-30"]')

describe("level stepper placement", () => {
  it("sits in the toolbar after the season dropdown, not in the grid header", async () => {
    const container = await render()
    const toolbar = toolbarOf(container)!
    expect(toolbar).not.toBeNull()

    const control = toolbar.querySelector('[data-testid="collapse-level-control"]')
    expect(control).not.toBeNull()
    expect(control!.textContent).toContain("L3")

    const season = toolbar.querySelector('[role="combobox"]')
    expect(season).not.toBeNull()
    expect(season!.compareDocumentPosition(control!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Directly after it: the control is the next sibling of the dropdown's wrapper.
    expect(season!.closest("div")!.parentElement!.contains(control!)).toBe(true)

    const thead = container.querySelector("thead")!
    expect(thead.querySelector('[aria-label="Collapse one level"]')).toBeNull()
    expect(thead.textContent).not.toMatch(/L\d/)
    expect([...thead.querySelectorAll("th")].map((th) => th.textContent?.trim())).toEqual([
      "Round",
      "Aff",
      "Neg",
      "Date",
      "Views",
    ])
  })

  it("steps the tree one level at a time, with real buttons that disable at the ends", async () => {
    const container = await render()
    const label = () => container.querySelector('[data-testid="collapse-level-control"]')!.textContent
    const minus = () => container.querySelector<HTMLButtonElement>('[aria-label="Collapse one level"]')!
    const plus = () => container.querySelector<HTMLButtonElement>('[aria-label="Expand one level"]')!

    expect(minus().tagName).toBe("BUTTON")
    expect(plus().disabled).toBe(true)
    expect(container.textContent).toContain("Team Aff")

    await click(minus())
    expect(label()).toContain("L2")
    expect(plus().disabled).toBe(false)

    await click(minus())
    expect(label()).toContain("L1")
    expect(minus().disabled).toBe(true)
    // Only the season row stands; the round's own row is gone.
    expect(container.textContent).not.toContain("Team Aff")

    await click(plus())
    await click(plus())
    expect(label()).toContain("L3")
    expect(container.textContent).toContain("Team Aff")
  })

  it("is absent when there is no tree to step through", async () => {
    const container = await render({ viewMode: "grid" })
    expect(container.querySelector('[data-testid="collapse-level-control"]')).toBeNull()
  })
})

describe("pinned toolbar and grid header", () => {
  it("keeps the toolbar's height constant when it turns compact, so nothing jumps", async () => {
    const container = await render()
    const classes = toolbarOf(container)!.className
    expect(classes).toContain("py-2")
    expect(classes).not.toContain("py-0")
    expect(classes).not.toMatch(/transition-\[padding/)
  })

  it("keeps the header in a sideways-scrolling table, which a sticky header cannot escape", async () => {
    // jsdom has no layout: the table is wider than its zero-width box.
    const container = await render()
    expect(container.querySelector("thead th")!.className).not.toContain("sticky")
    expect(container.querySelector("table")!.parentElement!.className).toContain("overflow-x-auto")
  })

  it("pins the column header directly under the toolbar once the table fits", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1600)
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(52)
    const container = await render()
    const header = container.querySelector<HTMLElement>("thead th")!
    expect(header.className).toContain("sticky")
    expect(header.style.top).toBe("52px")
    // Opaque, and stacked under the toolbar (z-30).
    expect(header.className).toContain("bg-muted")
    expect(header.className).toContain("z-20")
    // No scroll container between the header and the window.
    const wrapper = container.querySelector("table")!.parentElement!
    expect(wrapper.className).not.toContain("overflow-x-auto")
    expect(wrapper.className).toContain("overflow-clip")
  })
})
