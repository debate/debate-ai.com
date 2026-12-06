/** @vitest-environment jsdom */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

const push = vi.fn()
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/tools",
}))

import {
  GlobalCommandPalette,
  PALETTE_RECENT_WORK_LIMIT,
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
})
