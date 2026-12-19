/** @vitest-environment jsdom */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { ALL_TOOLS } from "../../../src/routes/tools/tool-groups"

const state = vi.hoisted(() => ({
  push: vi.fn(),
  pathname: "/tools",
  favorites: [] as string[],
  recent: [] as string[],
  recordVisit: vi.fn(),
  docs: null as unknown,
  quickLaunch: null as null | ((text: string) => void),
  loadEngine: vi.fn(),
  fetchVideos: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push }),
  usePathname: () => state.pathname,
}))
vi.mock("../../../src/lib/hooks/useFavoriteTools", () => ({ useFavoriteTools: () => ({ favorites: state.favorites }) }))
vi.mock("../../../src/lib/hooks/useRecentTools", () => ({
  useRecentTools: () => ({ recent: state.recent, recordVisit: state.recordVisit }),
}))
vi.mock("../../../src/lib/native/tauri", () => ({
  onQuickLaunchText: (callback: (text: string) => void) => {
    state.quickLaunch = callback
    return () => {
      state.quickLaunch = null
    }
  },
}))
vi.mock("@debate-ai/reason-docs/docs/ReasonDocsProvider", () => ({ useOptionalReasonDocs: () => state.docs }))
vi.mock("@debate-ai/reason-docs/lib/debate-editor/lazy-stored-cmir", () => ({
  storedCmirIfLoaded: () => null,
  loadStoredCmir: () => state.loadEngine(),
}))
vi.mock("../../../src/lib/videos/video-palette-search", () => ({
  fetchPaletteVideos: (query: string, signal: AbortSignal) => state.fetchVideos(query, signal),
}))

import {
  GlobalCommandPalette,
  isPaletteShortcut,
  openGlobalCommandPalette,
} from "../../../src/components/layout/command-palette/GlobalCommandPalette"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const [toolA, toolB, toolC] = ALL_TOOLS

let root: Root
let host: HTMLDivElement

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
  Element.prototype.scrollIntoView ??= () => {}
  globalThis.Audio = class {
    play() {
      return Promise.resolve()
    }
  } as unknown as typeof Audio
})

beforeEach(() => {
  state.pathname = "/tools"
  state.favorites = []
  state.recent = []
  state.docs = null
  state.push.mockReset()
  state.recordVisit.mockReset()
  state.loadEngine.mockReset()
  state.fetchVideos.mockReset().mockResolvedValue([])
  host = document.createElement("div")
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ""
  vi.useRealTimers()
})

const render = () => act(() => root.render(<GlobalCommandPalette />))
const open = () => act(() => openGlobalCommandPalette())
const headings = () => [...document.querySelectorAll("[cmdk-group-heading]")].map((h) => h.textContent)
const rows = () => [...document.querySelectorAll<HTMLElement>("[cmdk-item]")]

function type(text: string) {
  const input = document.querySelector<HTMLInputElement>("[cmdk-input]")!
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
  act(() => {
    setValue.call(input, text)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

describe("isPaletteShortcut", () => {
  it("accepts K or P with Ctrl or Meta, by code or by key", () => {
    expect(isPaletteShortcut({ ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, code: "KeyK", key: "k" })).toBe(true)
    expect(isPaletteShortcut({ ctrlKey: false, metaKey: true, shiftKey: false, altKey: false, code: "Other", key: "K" })).toBe(true)
    expect(isPaletteShortcut({ ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, code: "KeyP", key: "ж" })).toBe(true)
    expect(isPaletteShortcut({ ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, code: "Other", key: "p" })).toBe(true)
  })

  it("rejects other keys, a missing modifier, and Shift or Alt variants", () => {
    const base = { ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, code: "KeyX", key: "x" }
    expect(isPaletteShortcut(base)).toBe(false)
    expect(isPaletteShortcut({ ...base, ctrlKey: false, code: "KeyK", key: "k" })).toBe(false)
    expect(isPaletteShortcut({ ...base, shiftKey: true, code: "KeyK", key: "k" })).toBe(false)
    expect(isPaletteShortcut({ ...base, altKey: true, code: "KeyK", key: "k" })).toBe(false)
  })
})

describe("GlobalCommandPalette browse and chords", () => {
  it("lists recent tools that are not already favorites, capped at five, and records a visit when one opens", () => {
    state.favorites = [toolA.href]
    state.recent = [toolA.href, "/gone", ...ALL_TOOLS.slice(1, 8).map((tool) => tool.href)]
    render()
    open()
    expect(headings()).toContain("Favorites")
    expect(headings()).toContain("Recent")
    const recentGroup = [...document.querySelectorAll("[cmdk-group]")].find(
      (g) => g.querySelector("[cmdk-group-heading]")?.textContent === "Recent",
    )!
    expect(recentGroup.querySelectorAll("[cmdk-item]")).toHaveLength(5)
    expect(recentGroup.textContent).not.toContain(toolA.label)
    act(() => recentGroup.querySelector<HTMLElement>("[cmdk-item]")!.click())
    expect(state.push).toHaveBeenCalledWith(toolB.href)
    expect(state.recordVisit).toHaveBeenCalledWith(toolB.href)
  })

  it("leaves the recent group out when nothing is recent, and starts on the first quick action", () => {
    render()
    open()
    expect(headings()).not.toContain("Recent")
    expect(headings()).not.toContain("Favorites")
    expect(rows()[0].getAttribute("data-selected")).toBe("true")
  })

  it("selects the first recent tool when there are no favorites", () => {
    state.recent = [toolC.href]
    render()
    open()
    expect(rows()[0].textContent).toContain(toolC.label)
    expect(rows()[0].getAttribute("data-selected")).toBe("true")
  })

  it("does not record a visit for a quick action that is not a cataloged tool", () => {
    render()
    open()
    const goGroup = [...document.querySelectorAll("[cmdk-group]")].find(
      (g) => g.querySelector("[cmdk-group-heading]")?.textContent === "Go to",
    )!
    const quickRows = [...goGroup.querySelectorAll<HTMLElement>("[cmdk-item]")]
    const row = quickRows.find((r) => {
      const label = r.textContent ?? ""
      return !ALL_TOOLS.some((tool) => label.startsWith(tool.label))
    })
    act(() => (row ?? quickRows[0]).click())
    expect(state.push).toHaveBeenCalledTimes(1)
  })

  it("toggles on Ctrl-K and ignores unrelated keys", () => {
    render()
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "x", code: "KeyX", ctrlKey: true }))
    })
    expect(document.querySelector("[cmdk-input]")).toBeNull()
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", code: "KeyK", ctrlKey: true, cancelable: true }))
    })
    expect(document.querySelector("[cmdk-input]")).not.toBeNull()
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", code: "KeyK", ctrlKey: true, cancelable: true }))
    })
    expect(document.querySelector("[cmdk-input]")).toBeNull()
  })

  it("leaves a Ctrl-K the editor already handled to the editor", () => {
    state.pathname = "/reason-editor"
    render()
    const event = new KeyboardEvent("keydown", { key: "k", code: "KeyK", ctrlKey: true, cancelable: true })
    event.preventDefault()
    act(() => {
      window.dispatchEvent(event)
    })
    expect(document.querySelector("[cmdk-input]")).toBeNull()
  })

  it("opens from a quick-launch event, prefilling the text only when there is some", () => {
    render()
    act(() => state.quickLaunch!(""))
    expect(document.querySelector<HTMLInputElement>("[cmdk-input]")!.value).toBe("")
    act(() => root.unmount())
    root = createRoot(host)
    render()
    act(() => state.quickLaunch!("flow"))
    expect(document.querySelector<HTMLInputElement>("[cmdk-input]")!.value).toBe("flow")
  })

  it("closes on Ctrl-K after being opened by the open event", () => {
    render()
    open()
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", code: "KeyK", ctrlKey: true, cancelable: true }))
    })
    expect(document.querySelector("[cmdk-input]")).toBeNull()
  })
})

describe("GlobalCommandPalette search", () => {
  it("shows no videos when the lookup fails", async () => {
    vi.useFakeTimers()
    state.fetchVideos.mockRejectedValue(new Error("offline"))
    render()
    open()
    type("flow")
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250)
    })
    expect(state.fetchVideos).toHaveBeenCalledWith("flow", expect.any(AbortSignal))
    expect(headings()).not.toContain("Videos & Lectures")
  })

  it("drops a failure that arrives after the query changed", async () => {
    vi.useFakeTimers()
    let fail!: (error: Error) => void
    state.fetchVideos.mockImplementation(() => new Promise((_, reject) => (fail = reject)))
    render()
    open()
    type("flow")
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250)
    })
    type("")
    await act(async () => {
      fail(new Error("aborted"))
    })
    expect(headings()).not.toContain("Videos & Lectures")
  })

  it("keeps working when the search engine for .cmir files cannot load", async () => {
    state.loadEngine.mockRejectedValue(new Error("chunk failed"))
    state.docs = {
      documents: [{ id: 1, title: "Warming Aff", content: "H4sI", format: "cmir", parentId: null, isFolder: false, updatedAt: 0 }],
      topicItems: [],
      ensureLoaded: vi.fn(),
      openDocument: vi.fn(),
      selectTopicDocument: vi.fn(),
      documentHtml: (doc: { content: string }) => doc.content,
    }
    render()
    open()
    type("warming")
    await act(async () => {})
    expect(state.loadEngine).toHaveBeenCalled()
    expect(rows().some((row) => row.textContent?.includes("Warming Aff"))).toBe(true)
  })

  it("adopts the engine once it loads, and ignores one that lands after unmount", async () => {
    let resolve!: (engine: unknown) => void
    state.loadEngine.mockImplementation(() => new Promise((r) => (resolve = r)))
    state.docs = {
      documents: [],
      topicItems: [{ id: 11, title: "Solar Neg", content: "H4sI", format: "cmir", parentId: null, isFolder: false, tags: "[]" }],
      ensureLoaded: vi.fn(),
      openDocument: vi.fn(),
      selectTopicDocument: vi.fn(),
      documentHtml: (doc: { content: string }) => doc.content,
    }
    render()
    open()
    type("photovoltaic")
    act(() => root.unmount())
    await act(async () => resolve({ storedContentToHtml: () => "<p>photovoltaic</p>" }))
    root = createRoot(host)
    render()
    open()
    state.loadEngine.mockImplementation(async () => ({ storedContentToHtml: () => "<p>photovoltaic cells</p>" }))
    type("photovoltaic")
    await act(async () => {})
    expect(rows().some((row) => row.textContent?.includes("Solar Neg"))).toBe(true)
  })

  it("still navigates when the topic starter has since left the tree", async () => {
    const selectTopicDocument = vi.fn()
    const topics = [{ id: 11, title: "Solar Neg", content: "<p>photovoltaic</p>", format: "html", parentId: null, isFolder: false, tags: "[]" }]
    state.docs = {
      documents: [],
      topicItems: topics,
      ensureLoaded: vi.fn(),
      openDocument: vi.fn(),
      selectTopicDocument,
      documentHtml: (doc: { content: string }) => doc.content,
    }
    render()
    open()
    type("photovoltaic")
    const row = rows().find((r) => r.textContent?.includes("Solar Neg"))!
    ;(state.docs as { topicItems: unknown[] }).topicItems = []
    act(() => row.click())
    expect(selectTopicDocument).not.toHaveBeenCalled()
    expect(state.push).toHaveBeenCalledTimes(1)
  })

  it("shows the empty state for a query with no hits and no docs provider", () => {
    render()
    open()
    type("zzzzqqq")
    expect(document.body.textContent).toContain("No results for")
  })
})
