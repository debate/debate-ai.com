// @vitest-environment jsdom
/**
 * @fileoverview The related videos under the player, and the queue beside
 * them.
 *
 * Related videos are rows, not cards: a short list to pick the next video
 * from reads better as a sortable table than as a wall of thumbnails. The
 * list opens newest-first — nothing else ranks it, and the feed's own order
 * is meaningless for a related set. Category labels sit above the list so
 * the reader can jump tournament / format / more, and scrolling asks
 * `/api/videos/related` for the next page. The queue is on the page at all:
 * the watch page stands the floating player down on mount, and that player
 * was the only thing that ever showed what was queued. And the ← / → step
 * wraps rather than dead-ending, and keeps its hands off the keyboard while
 * a field has focus.
 */

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vite-plus/test";
import { createElement, act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

// The page's sidebar is a `react-resizable-panels` group, which observes its
// panels' sizes; jsdom has no ResizeObserver, so give it an inert one.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

type ObserverCallback = IntersectionObserverCallback
const intersectionObservers: Array<{
  callback: ObserverCallback
  targets: Element[]
  observe: (target: Element) => void
}> = []

globalThis.IntersectionObserver = class {
  callback: ObserverCallback
  targets: Element[] = []
  observe = vi.fn((target: Element) => {
    this.targets.push(target)
  })
  unobserve = vi.fn()
  disconnect = vi.fn()
  constructor(callback: ObserverCallback) {
    this.callback = callback
    intersectionObservers.push(this)
  }
} as unknown as typeof IntersectionObserver

const push: Mock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useParams: () => ({}),
  usePathname: () => "/videos/watch/round-3-OXdffJy8HIs",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children?: ReactNode; className?: string }) =>
    createElement("a", { href, className }, children),
}));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: unknown; alt?: string }) =>
    createElement("img", { src: typeof src === "string" ? src : (src as { src: string }).src, alt }),
}));

const searchHit = [
  "hit-1", "Semis — Harvard vs Northwestern", "2023-04-01", "NDT", 30, "", 1,
  "2023 NDT", "Semis", "Harvard", "Northwestern", true, "3-0", null, null, false, null, 2023,
]

const relatedPageHit = [
  "rel-page", "Quarters — Kansas vs Wake", "2022-03-01", "NDT", 15, "", 1,
  "2022 Harvard", "Quarters", "Kansas", "Wake", true, "2-1", null, null, false, null, 2022,
]

const grabMock = vi.fn(async (path: string, params?: Record<string, string | number>) => {
  if (path === "transcript") return { videoId: "x", snippets: [] }
  if (path === "videos" && params?.q) {
    return { videos: [searchHit], total: 1, hasMore: false }
  }
  if (path === "videos/related") {
    return {
      videos: [{ video: relatedPageHit, category: "format" }],
      categories: [
        { key: "tournament", label: "Harvard" },
        { key: "format", label: "Policy" },
        { key: "more", label: "More videos" },
      ],
      hasMore: false,
      offset: Number(params?.offset ?? 0),
      limit: Number(params?.limit ?? 12),
    }
  }
  return {}
})

vi.mock("grab-url", () => ({
  default: (path: string, params?: Record<string, string | number>) => grabMock(path, params),
}));

// Stored lengths for the page's video and both related rounds. Stubbed for
// the whole file: the lengths are cached per page load, so the first mount
// decides what every later test sees.
const realFetch = globalThis.fetch
vi.stubGlobal(
  "fetch",
  vi.fn((url: RequestInfo | URL, init?: RequestInit) =>
    String(url).startsWith("/api/videos/durations")
      ? Promise.resolve(
          new Response(
            JSON.stringify({
              durations: {
                OXdffJy8HIs: 5400,
                "rel-old": 3600,
                "rel-new": 1800,
                "rel-page": 2400,
              },
            }),
            { status: 200 },
          ),
        )
      : realFetch(url, init),
  ),
)

const { VideoWatchPage } = await import("../src/panels/watch/VideoWatchPage")
const { useVideoPlayerStore } = await import("../src/state/videoPlayerStore")
import type { VideoType } from "../src/types/videos"

const video = [
  "OXdffJy8HIs",
  "Round 3 — Dartmouth vs Michigan",
  "2022-03-25",
  "NDT",
  1234,
  "A debate round.",
  1,
  "2022 NDT",
] as unknown as VideoType

/** Two related rounds, deliberately oldest-first in the feed. */
const related = [
  [
    "rel-old", "Octas — Emory vs Kentucky", "2022-01-05", "NDT", 10, "", 1,
    "2022 Harvard", "Octas", "Emory", "Kentucky", true, "2-1", null, null, false, null, 2022,
  ],
  [
    "rel-new", "Finals — Texas vs Georgetown", "2022-04-18", "NDT", 20, "", 1,
    "2022 Harvard", "Finals", "Texas", "Georgetown", true, "3-0", null, null, false, null, 2022,
  ],
] as unknown as VideoType[]

const relatedCategories = [
  { key: "tournament" as const, label: "Harvard" },
  { key: "format" as const, label: "Policy" },
  { key: "more" as const, label: "More videos" },
]

const relatedCategoryByVideoId = {
  "rel-old": "tournament" as const,
  "rel-new": "tournament" as const,
}

let container: HTMLDivElement
let root: Root

function mount(props: Record<string, unknown> = {}) {
  act(() => {
    root.render(
      createElement(VideoWatchPage, {
        video,
        related,
        relatedCategories,
        relatedCategoryByVideoId,
        relatedHasMore: false,
        ...props,
      }),
    )
  })
}

beforeEach(() => {
  push.mockClear()
  grabMock.mockClear()
  intersectionObservers.length = 0
  useVideoPlayerStore.setState({ queue: [] })
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useVideoPlayerStore.setState({ queue: [] })
})

/** Text of each body row's first cell, in render order. */
function rowTitles(): string[] {
  const table = container.querySelector("table")
  expect(table).not.toBeNull()
  return [...(table as HTMLTableElement).querySelectorAll("tbody tr")].map(
    (row) => row.textContent ?? "",
  )
}

describe("the related videos under the player", () => {
  it("lists them as table rows rather than cards", () => {
    mount()
    const headers = [...container.querySelectorAll("thead th")].map((th) => th.textContent?.trim())
    expect(headers).toContain("Date")
    expect(headers).toContain("Views")
    expect(rowTitles()).toHaveLength(related.length)
  })

  it("opens newest first, whatever order the feed returned", () => {
    mount()
    const [first, second] = rowTitles()
    expect(first).toContain("Texas")
    expect(second).toContain("Emory")
  })

  it("keeps the Date header sortable, so the order can be flipped", () => {
    mount()
    const dateHeader = [...container.querySelectorAll("thead th button")].find(
      (button) => button.textContent?.trim().startsWith("Date"),
    )
    expect(dateHeader).toBeDefined()
    act(() => {
      ;(dateHeader as HTMLButtonElement).click()
    })
    expect(rowTitles()[0]).toContain("Emory")
  })

  it("shows category labels above the list so the reader can jump", () => {
    mount()
    const tabs = container.querySelector('[aria-label="Related video categories"]')
    expect(tabs?.textContent).toContain("All")
    expect(tabs?.textContent).toContain("Harvard")
    expect(tabs?.textContent).toContain("Policy")
    expect(tabs?.textContent).toContain("More videos")
  })

  it("keeps a load-more sentinel under the related rows when more pages exist", () => {
    mount({ relatedHasMore: true })
    expect(container.querySelector("[data-related-load-more]")).not.toBeNull()
  })

  it("fetches a single category when its label is picked", async () => {
    mount()
    const policy = [...container.querySelectorAll('[role="tab"]')].find(
      (tab) => tab.textContent?.trim() === "Policy",
    )
    expect(policy).toBeDefined()
    await act(async () => {
      ;(policy as HTMLButtonElement).click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(grabMock).toHaveBeenCalledWith(
      "videos/related",
      expect.objectContaining({ videoId: "OXdffJy8HIs", category: "format", offset: 0 }),
    )
    expect(rowTitles().some((row) => row.includes("Kansas"))).toBe(true)
  })
})

describe("video lengths", () => {
  it("keeps related-row lengths and omits the page title duration and related total", async () => {
    mount()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    expect(container.querySelector('[title="Duration"]')).toBeNull()
    expect(container.textContent).not.toContain("Related videos")
    expect(container.textContent).not.toMatch(/Queue all/)
    expect(rowTitles().find((row) => row.includes("Emory"))).toContain("1:00")
  })
})

describe("the queue beside them", () => {
  it("says how to fill an empty queue", () => {
    mount()
    const panel = container.querySelector('[aria-label="Play queue"]')
    expect(panel?.textContent).toContain("Nothing queued")
  })

  it("lists what is queued, in order", () => {
    useVideoPlayerStore.setState({
      queue: [
        { videoId: "rel-new", title: "Finals — Texas vs Georgetown" },
        { videoId: "rel-old", title: "Octas — Emory vs Kentucky" },
      ],
    })
    mount()
    const items = [
      ...(container.querySelector('[aria-label="Play queue"]')?.querySelectorAll("li") ?? []),
    ].map((item) => item.textContent ?? "")
    expect(items).toHaveLength(2)
    expect(items[0]).toContain("Texas")
    expect(items[1]).toContain("Emory")
  })

  it("plays a queued video, which the page turns into a navigation", () => {
    useVideoPlayerStore.setState({
      queue: [{ videoId: "rel-new", title: "Finals — Texas vs Georgetown" }],
    })
    mount()
    push.mockClear()
    const play = container.querySelector<HTMLButtonElement>(
      '[aria-label="Play Finals — Texas vs Georgetown now"]',
    )
    expect(play).not.toBeNull()
    act(() => {
      play?.click()
    })
    expect(useVideoPlayerStore.getState().activeVideoId).toBe("rel-new")
    expect(push).toHaveBeenCalled()
  })

  it("drops a video from the queue", () => {
    useVideoPlayerStore.setState({
      queue: [{ videoId: "rel-new", title: "Finals — Texas vs Georgetown" }],
    })
    mount()
    const remove = container.querySelector<HTMLButtonElement>(
      '[aria-label="Remove Finals — Texas vs Georgetown from the queue"]',
    )
    act(() => {
      remove?.click()
    })
    expect(useVideoPlayerStore.getState().queue).toHaveLength(0)
  })
})

describe("a related row", () => {
  it("opens the video's watch page when clicked", () => {
    mount()
    push.mockClear()
    const row = [...container.querySelectorAll<HTMLTableRowElement>("tbody tr")].find((tr) =>
      tr.textContent?.includes("Texas"),
    )
    act(() => {
      row?.click()
    })
    expect(push).toHaveBeenCalledTimes(1)
    // Round watch pages live at the short `/<topic code><yy>/…` address.
    expect(String(push.mock.calls[0][0])).toBe("/vcx22/harvard/finals/texas-georgetown")
  })

  it("offers the popout player in place of the transcript link", () => {
    mount()
    expect(container.querySelector('[aria-label="Open the watch page with transcript"]')).toBeNull()
    // On a watch page the icon lines the video up for when the reader leaves,
    // rather than taking over from the page's player — see watch-popout-next.
    expect(
      container.querySelectorAll('[aria-label="Play in popout player when you leave this page"]').length,
    ).toBe(related.length)
  })
})

describe("the search above the related videos", () => {
  async function search(text: string) {
    const input = container.querySelector<HTMLInputElement>('[aria-label="Search videos"]')
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set
    await act(async () => {
      setValue?.call(input, text)
      input?.dispatchEvent(new Event("input", { bubbles: true }))
    })
    await act(async () => {
      container.querySelector("form[role=search]")?.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      )
    })
    // Let the feed's request settle.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  it("swaps the list for the matches without leaving the page", async () => {
    mount()
    push.mockClear()
    await search("Harvard")
    expect(push).not.toHaveBeenCalled()
    expect(container.textContent).toContain("Results for “Harvard”")
    const titles = rowTitles()
    expect(titles).toHaveLength(1)
    expect(titles[0]).toContain("Northwestern")
  })

  it("clears search back to the related category list", async () => {
    mount()
    await search("Harvard")
    expect(container.textContent).toContain("Results for “Harvard”")
    expect(container.textContent).not.toMatch(/Queue all/)

    const clear = [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Clear" && b.closest("form"))
    act(() => {
      clear?.click()
    })
    expect(container.textContent).not.toContain("Related videos")
    expect(container.querySelector('[aria-label="Related video categories"]')).not.toBeNull()
    expect(rowTitles()).toHaveLength(related.length)
  })
})
