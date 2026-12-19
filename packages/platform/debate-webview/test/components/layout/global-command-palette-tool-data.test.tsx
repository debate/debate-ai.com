/** @vitest-environment jsdom */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test"

const push = vi.fn()
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/tools",
}))

import {
  GlobalCommandPalette,
  PALETTE_RECENT_TOOL_RECORD_LIMIT,
  PALETTE_TOOL_RECORD_SEARCH_LIMIT,
  QUICK_ACTIONS_GROUP,
  SAVED_WORK_GROUP,
  TOOL_DATA_GROUP,
  openGlobalCommandPalette,
} from "../../../src/components/layout/command-palette/GlobalCommandPalette"
import type { ToolRecordSearchItem } from "../../../src/lib/ui/features/tool-record-search"
import { flush, mockFetch } from "../../helpers/dom"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const JUDGE: ToolRecordSearchItem = {
  collection: "judgeProfiles",
  label: "Judge Profiles",
  id: 12,
  title: "Smith",
  updatedAt: "2024-06-01T00:00:00.000Z",
  href: "/research",
}
const TEAM: ToolRecordSearchItem = {
  collection: "opponentTeamProfiles",
  label: "Opponent Team Profiles",
  id: 13,
  title: "Westlake AB · 5-3",
  updatedAt: "2024-05-01T00:00:00.000Z",
  href: null,
}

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

let root: Root | null = null
const realFetch = globalThis.fetch

afterEach(() => {
  if (root) act(() => root!.unmount())
  root = null
  document.body.innerHTML = ""
  localStorage.clear()
  push.mockReset()
  globalThis.fetch = realFetch
})

async function openPalette() {
  const host = document.createElement("div")
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root!.render(<GlobalCommandPalette />))
  act(() => openGlobalCommandPalette())
  await flush()
}

function type(text: string) {
  const input = document.querySelector<HTMLInputElement>("[cmdk-input]")!
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
  act(() => {
    setValue.call(input, text)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

const wait = (ms: number) => act(async () => new Promise((r) => setTimeout(r, ms)))
const headings = () => [...document.querySelectorAll("[cmdk-group-heading]")].map((h) => h.textContent)
const toolRows = () => [...document.querySelectorAll<HTMLElement>('[cmdk-item][data-value^="tool-record-"]')]
const toolCalls = (calls: Array<{ url: string }>) => calls.filter((c) => c.url.startsWith("/api/settings/saved-data/tools?q="))
const recentCalls = (calls: Array<{ url: string }>) => calls.filter((c) => c.url.startsWith("/api/settings/saved-data/tools?recent="))

describe("GlobalCommandPalette — tool data", () => {
  it("searches the account's tool records once typing pauses and lists them under Tool data", async () => {
    const { calls } = mockFetch([
      { match: "saved-data/tools?q=", respond: { items: [JUDGE, TEAM] } },
      { match: "saved-data/recent", respond: { items: [] } },
    ])
    await openPalette()
    expect(headings()).not.toContain(TOOL_DATA_GROUP)
    type("s")
    type("sm")
    expect(toolCalls(calls)).toHaveLength(0)
    await wait(260)
    await flush()
    expect(toolCalls(calls).map((c) => c.url)).toEqual([`/api/settings/saved-data/tools?q=sm&limit=${PALETTE_TOOL_RECORD_SEARCH_LIMIT}`])
    expect(headings()).toContain(TOOL_DATA_GROUP)
    expect(toolRows().map((r) => r.getAttribute("data-value"))).toEqual(["tool-record-judgeProfiles-12", "tool-record-opponentTeamProfiles-13"])
    expect(toolRows()[0].textContent).toContain("Smith")
    expect(toolRows()[0].textContent).toContain("Judge Profiles")
    // No tool matches "sm", so the first record is the default selection.
    expect(toolRows()[0].getAttribute("data-selected")).toBe("true")
  })

  it("opens the record's link, and only closes for a record without one", async () => {
    mockFetch([
      { match: "saved-data/tools?q=", respond: { items: [JUDGE, TEAM] } },
      { match: "saved-data/recent", respond: { items: [] } },
    ])
    await openPalette()
    type("westlake")
    await wait(260)
    await flush()
    act(() => toolRows()[0].click())
    expect(push).toHaveBeenCalledWith("/research")
    await openPalette()
    type("westlake")
    await wait(260)
    await flush()
    push.mockReset()
    act(() => toolRows()[1].click())
    expect(push).not.toHaveBeenCalled()
  })

  it("lists Tool data after Saved work", async () => {
    mockFetch([
      { match: "saved-data/tools?q=", respond: { items: [JUDGE] } },
      { match: "&q=", respond: { items: [{ id: 1, kind: "docs", title: "Smith case", updatedAt: "2024-06-08T12:00:00.000Z", href: "/reason-editor?doc=1" }] } },
      { match: "saved-data/recent", respond: { items: [] } },
    ])
    await openPalette()
    type("smith")
    await wait(260)
    await flush()
    expect(headings().indexOf(SAVED_WORK_GROUP)).toBeGreaterThan(-1)
    expect(headings().indexOf(TOOL_DATA_GROUP)).toBeGreaterThan(headings().indexOf(SAVED_WORK_GROUP))
  })

  it("drops an older query's records instead of showing them under a new one", async () => {
    mockFetch([
      { match: /tools\?q=smith&/, respond: { items: [JUDGE] } },
      { match: "saved-data/tools?q=", respond: new Promise(() => {}) },
      { match: "saved-data/recent", respond: { items: [] } },
    ])
    await openPalette()
    type("smith")
    await wait(260)
    await flush()
    expect(toolRows()).toHaveLength(1)
    type("smithe")
    expect(toolRows()).toHaveLength(0)
  })

  it("doesn't search signed out or after a failed opening read", async () => {
    for (const status of [401, 500]) {
      const { calls } = mockFetch([{ match: "saved-data/recent", respond: { error: "no" }, status }])
      await openPalette()
      type("smith")
      await wait(260)
      await flush()
      expect(toolCalls(calls)).toHaveLength(0)
      expect(headings()).not.toContain(TOOL_DATA_GROUP)
      act(() => root!.unmount())
      root = null
    }
  })

  it("leaves the group out when the search fails", async () => {
    mockFetch([
      { match: "saved-data/tools?q=", respond: { error: "boom" }, status: 500 },
      { match: "saved-data/recent", respond: { items: [] } },
    ])
    await openPalette()
    type("smith")
    await wait(260)
    await flush()
    expect(headings()).not.toContain(TOOL_DATA_GROUP)
  })

  it("lists the newest tool records under Tool data with the box empty, after Saved work", async () => {
    const { calls } = mockFetch([
      { match: "saved-data/tools?recent=1", respond: { items: [JUDGE, TEAM] } },
      { match: "saved-data/recent", respond: { items: [{ id: 1, kind: "docs", title: "Smith case", updatedAt: "2024-06-08T12:00:00.000Z", href: "/reason-editor?doc=1" }] } },
    ])
    await openPalette()
    await flush()
    expect(recentCalls(calls).map((c) => c.url)).toEqual([`/api/settings/saved-data/tools?recent=1&limit=${PALETTE_RECENT_TOOL_RECORD_LIMIT}`])
    expect(toolCalls(calls)).toHaveLength(0)
    expect(headings().indexOf(TOOL_DATA_GROUP)).toBeGreaterThan(headings().indexOf(SAVED_WORK_GROUP))
    expect(headings().indexOf(TOOL_DATA_GROUP)).toBeLessThan(headings().indexOf(QUICK_ACTIONS_GROUP))
    expect(toolRows().map((r) => r.getAttribute("data-value"))).toEqual(["tool-record-judgeProfiles-12", "tool-record-opponentTeamProfiles-13"])
    act(() => toolRows()[0].click())
    expect(push).toHaveBeenCalledWith("/research")
  })

  it("selects the newest tool record first when nothing else is there to browse", async () => {
    mockFetch([
      { match: "saved-data/tools?recent=1", respond: { items: [JUDGE] } },
      { match: "saved-data/recent", respond: { items: [] } },
    ])
    await openPalette()
    await flush()
    expect(toolRows()[0].getAttribute("data-selected")).toBe("true")
  })

  it("swaps the recent list for search results once something is typed", async () => {
    mockFetch([
      { match: "saved-data/tools?recent=1", respond: { items: [JUDGE, TEAM] } },
      { match: "saved-data/tools?q=", respond: { items: [TEAM] } },
      { match: "saved-data/recent", respond: { items: [] } },
    ])
    await openPalette()
    await flush()
    expect(toolRows()).toHaveLength(2)
    type("westlake")
    expect(toolRows()).toHaveLength(0)
    await wait(260)
    await flush()
    expect(toolRows().map((r) => r.getAttribute("data-value"))).toEqual(["tool-record-opponentTeamProfiles-13"])
  })

  it("doesn't ask for recent records signed out, and leaves the group out when the read fails", async () => {
    const signedOut = mockFetch([{ match: "saved-data/recent", respond: { error: "no" }, status: 401 }])
    await openPalette()
    await flush()
    expect(recentCalls(signedOut.calls)).toHaveLength(0)
    act(() => root!.unmount())
    root = null
    mockFetch([
      { match: "saved-data/tools?recent=1", respond: { error: "boom" }, status: 500 },
      { match: "saved-data/recent", respond: { items: [] } },
    ])
    await openPalette()
    await flush()
    expect(headings()).not.toContain(TOOL_DATA_GROUP)
    expect(headings()).toContain(QUICK_ACTIONS_GROUP)
  })
})
