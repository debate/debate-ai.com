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
  PALETTE_RECENT_WORK_LIMIT,
  PALETTE_SAVED_WORK_SEARCH_LIMIT,
  SAVED_WORK_GROUP,
  openGlobalCommandPalette,
} from "../../../src/components/layout/command-palette/GlobalCommandPalette"
import type { RecentWorkItem } from "../../../src/lib/ui/features/recent-work"
import { flush, mockFetch } from "../../helpers/dom"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ITEMS: RecentWorkItem[] = [
  { id: 7, kind: "flows", title: "Octas flow vs Lexington", updatedAt: "2024-06-10T11:55:00.000Z", href: "/debate?flowId=7" },
  { id: 3, kind: "docs", title: "Aff case", updatedAt: "2024-06-08T12:00:00.000Z", href: "/reason-editor?doc=3" },
]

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

const headings = () => [...document.querySelectorAll("[cmdk-group-heading]")].map((h) => h.textContent)
const savedRows = () => [...document.querySelectorAll<HTMLElement>('[cmdk-item][data-value^="saved-"]')]

describe("GlobalCommandPalette — saved work", () => {
  it("fetches the reader's newest saved work on open and lists it in the browse view", async () => {
    const { calls } = mockFetch([{ match: "saved-data/recent", respond: { items: ITEMS } }])
    await openPalette()
    expect(calls.some((c) => c.url === `/api/settings/saved-data/recent?limit=${PALETTE_RECENT_WORK_LIMIT}`)).toBe(true)
    expect(headings()).toContain(SAVED_WORK_GROUP)
    // After Recent/Favorites, before "Go to".
    expect(headings().indexOf(SAVED_WORK_GROUP)).toBeLessThan(headings().indexOf("Go to"))
    expect(savedRows().map((r) => r.textContent)).toEqual([
      expect.stringContaining("Octas flow vs Lexington"),
      expect.stringContaining("Aff case"),
    ])
    expect(savedRows()[0].textContent).toContain("Flow")
    expect(savedRows()[1].textContent).toContain("Doc")
    // Nothing starred or recent, so the newest saved item is the default selection.
    expect(savedRows()[0].getAttribute("data-selected")).toBe("true")
  })

  it("opens the chosen item's deep link", async () => {
    mockFetch([{ match: "saved-data/recent", respond: { items: ITEMS } }])
    await openPalette()
    act(() => savedRows()[1].click())
    expect(push).toHaveBeenCalledWith("/reason-editor?doc=3")
  })

  it("filters saved work by title once something is typed", async () => {
    mockFetch([{ match: "saved-data/recent", respond: { items: ITEMS } }])
    await openPalette()
    type("lexington")
    expect(headings()).toContain(SAVED_WORK_GROUP)
    expect(savedRows()).toHaveLength(1)
    expect(savedRows()[0].textContent).toContain("Octas flow vs Lexington")
    expect(savedRows()[0].getAttribute("data-selected")).toBe("true")
    type("zzzqx")
    expect(savedRows()).toHaveLength(0)
  })

  it("leaves the group out when signed out", async () => {
    mockFetch([{ match: "saved-data/recent", respond: { error: "Sign in" }, status: 401 }])
    await openPalette()
    expect(headings()).not.toContain(SAVED_WORK_GROUP)
    expect(headings()).toContain("Go to")
  })

  it("leaves the group out when the fetch fails", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error("offline")
    }) as unknown as typeof fetch
    await openPalette()
    expect(headings()).not.toContain(SAVED_WORK_GROUP)
  })

  describe("searching past the newest items", () => {
    const FULL: RecentWorkItem[] = Array.from({ length: PALETTE_RECENT_WORK_LIMIT }, (_, i) => ({
      id: 100 + i,
      kind: "docs" as const,
      title: `Newest doc ${i}`,
      updatedAt: `2024-06-${String(20 - i).padStart(2, "0")}T00:00:00.000Z`,
      href: `/reason-editor?doc=${100 + i}`,
    }))
    const OLD_DOC: RecentWorkItem = { id: 4, kind: "docs", title: "Old Lexington doc", updatedAt: "2023-01-01T00:00:00.000Z", href: "/reason-editor?doc=4" }
    const searchCalls = (calls: Array<{ url: string }>) => calls.filter((c) => c.url.includes("&q="))
    const wait = (ms: number) => act(async () => new Promise((r) => setTimeout(r, ms)))
    /** The route's title search over the reader's whole account. */
    const accountSearch = ({ url }: { url: string }) => {
      const q = new URL(url, "https://x.test").searchParams.get("q")!.toLowerCase()
      return { items: [...FULL, OLD_DOC].filter((i) => i.title.toLowerCase().includes(q)) }
    }

    it("asks the account for every matching title once typing pauses, and lists the matches after the newest ones", async () => {
      const { calls } = mockFetch([
        { match: "&q=", respond: accountSearch },
        { match: "saved-data/recent", respond: { items: FULL } },
      ])
      await openPalette()
      type("l")
      type("le")
      type("lex")
      expect(searchCalls(calls)).toHaveLength(0)
      await wait(260)
      await flush()
      expect(searchCalls(calls).map((c) => c.url)).toEqual([`/api/settings/saved-data/recent?limit=${PALETTE_SAVED_WORK_SEARCH_LIMIT}&q=lex`])
      expect(savedRows().map((r) => r.getAttribute("data-value"))).toEqual(["saved-docs-4"])

      type("doc")
      await wait(260)
      await flush()
      // The newest list's matches come first; the account's copies of them aren't repeated.
      expect(savedRows().map((r) => r.getAttribute("data-value"))).toEqual([...FULL.map((i) => `saved-docs-${i.id}`), "saved-docs-4"])
      act(() => savedRows()[PALETTE_RECENT_WORK_LIMIT].click())
      expect(push).toHaveBeenCalledWith("/reason-editor?doc=4")
    })

    it("drops an older query's account results instead of showing them under a new one", async () => {
      mockFetch([
        { match: /&q=lex$/, respond: accountSearch },
        { match: "&q=", respond: new Promise(() => {}) },
        { match: "saved-data/recent", respond: { items: FULL } },
      ])
      await openPalette()
      type("lex")
      await wait(260)
      await flush()
      expect(savedRows()).toHaveLength(1)
      type("lexi")
      expect(savedRows()).toHaveLength(0)
    })

    const DECISION: RecentWorkItem = {
      id: 31,
      kind: "judgeDecisions",
      title: "Lexington wins · Tabula Rasa",
      updatedAt: "2024-05-01T00:00:00.000Z",
      href: "/practice/judge-decision?decision=jd-31",
    }

    it("searches the account even when the newest list is short, finding tool results that list never holds", async () => {
      const { calls } = mockFetch([
        { match: "&q=", respond: { items: [ITEMS[0], DECISION] } },
        { match: "saved-data/recent", respond: { items: ITEMS } },
      ])
      await openPalette()
      type("lexington")
      await wait(260)
      await flush()
      expect(searchCalls(calls)).toHaveLength(1)
      // The local match first, then the decision; the flow isn't listed twice.
      expect(savedRows().map((r) => r.getAttribute("data-value"))).toEqual(["saved-flows-7", "saved-judgeDecisions-31"])
      expect(savedRows()[1].textContent).toContain("Decision")
      act(() => savedRows()[1].click())
      expect(push).toHaveBeenCalledWith("/practice/judge-decision?decision=jd-31")
    })

    it("searches a signed-in account with nothing in the newest list", async () => {
      const { calls } = mockFetch([
        { match: "&q=", respond: { items: [DECISION] } },
        { match: "saved-data/recent", respond: { items: [] } },
      ])
      await openPalette()
      expect(headings()).not.toContain(SAVED_WORK_GROUP)
      type("tabula")
      await wait(260)
      await flush()
      expect(searchCalls(calls)).toHaveLength(1)
      expect(savedRows().map((r) => r.getAttribute("data-value"))).toEqual(["saved-judgeDecisions-31"])
    })

    it("doesn't search after a failed opening read", async () => {
      const { calls } = mockFetch([{ match: "saved-data/recent", respond: { error: "boom" }, status: 500 }])
      await openPalette()
      type("lexington")
      await wait(260)
      await flush()
      expect(searchCalls(calls)).toHaveLength(0)
    })

    it("doesn't search signed out", async () => {
      const { calls } = mockFetch([{ match: "saved-data/recent", respond: { error: "Sign in" }, status: 401 }])
      await openPalette()
      type("lexington")
      await wait(260)
      await flush()
      expect(searchCalls(calls)).toHaveLength(0)
      expect(headings()).not.toContain(SAVED_WORK_GROUP)
    })
  })
})
