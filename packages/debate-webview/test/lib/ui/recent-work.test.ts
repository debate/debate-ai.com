import { afterEach, describe, expect, it, vi } from "vitest"

import {
  RECENT_WORK_PATH,
  RECENT_WORK_URL,
  RECENT_WORK_REFRESH_MIN_MS,
  fetchRecentWork,
  isRecentWorkRefreshDue,
  loadRecentWork,
  matchRecentWork,
  recentKindIcon,
  recentWorkUrl,
  type RecentWorkItem,
} from "../../../src/lib/ui/features/recent-work"
import { mockFetch } from "../../helpers/dom"

const ITEMS: RecentWorkItem[] = [
  { id: 7, kind: "flows", title: "Octas flow vs Lexington", updatedAt: "2024-06-10T11:55:00.000Z", href: "/debate?flowId=7" },
  { id: 3, kind: "docs", title: "Aff case — octas", updatedAt: "2024-06-08T12:00:00.000Z", href: "/reason-editor?doc=3" },
  { id: 9, kind: "practiceRounds", title: "Water privatization", updatedAt: "2024-06-01T12:00:00.000Z", href: "/practice/versus-ai?debate=9" },
]

afterEach(() => vi.restoreAllMocks())

describe("recentWorkUrl", () => {
  it("builds the route URL and clamps the limit to 1..24", () => {
    expect(recentWorkUrl(5)).toBe(`${RECENT_WORK_PATH}?limit=5`)
    expect(recentWorkUrl(0)).toBe(`${RECENT_WORK_PATH}?limit=1`)
    expect(recentWorkUrl(100)).toBe(`${RECENT_WORK_PATH}?limit=24`)
    expect(recentWorkUrl(3.7)).toBe(`${RECENT_WORK_PATH}?limit=3`)
    expect(recentWorkUrl(Number.NaN)).toBe(`${RECENT_WORK_PATH}?limit=1`)
  })

  it("keeps the homepage strip at eight items", () => {
    expect(RECENT_WORK_URL).toBe("/api/settings/saved-data/recent?limit=8")
  })
})

describe("recentKindIcon", () => {
  it("has a distinct icon for every kind", () => {
    const icons = (["docs", "flows", "rounds", "practiceRounds"] as const).map(recentKindIcon)
    expect(icons.every(Boolean)).toBe(true)
    expect(new Set(icons).size).toBe(4)
  })
})

describe("matchRecentWork", () => {
  it("matches every word of the query against title or kind label, case-insensitively, in feed order", () => {
    expect(matchRecentWork(ITEMS, "OCTAS").map((i) => i.id)).toEqual([7, 3])
    expect(matchRecentWork(ITEMS, "octas flow").map((i) => i.id)).toEqual([7])
    expect(matchRecentWork(ITEMS, "doc").map((i) => i.id)).toEqual([3])
    expect(matchRecentWork(ITEMS, "vs ai").map((i) => i.id)).toEqual([9])
  })

  it("matches nothing for an empty or unmatched query", () => {
    expect(matchRecentWork(ITEMS, "")).toEqual([])
    expect(matchRecentWork(ITEMS, "   ")).toEqual([])
    expect(matchRecentWork(ITEMS, "zzz")).toEqual([])
  })
})

describe("fetchRecentWork", () => {
  it("returns the parsed items and sends same-origin credentials", async () => {
    const { calls } = mockFetch([{ match: "saved-data/recent", respond: { items: [...ITEMS, { id: "bad" }] } }])
    await expect(fetchRecentWork(recentWorkUrl(5))).resolves.toEqual(ITEMS)
    expect(calls[0].url).toBe(`${RECENT_WORK_PATH}?limit=5`)
    expect(calls[0].init?.credentials).toBe("same-origin")
  })

  it("resolves to [] when signed out or on a server error", async () => {
    mockFetch([{ match: "saved-data/recent", respond: { error: "Sign in" }, status: 401 }])
    await expect(fetchRecentWork(RECENT_WORK_URL)).resolves.toEqual([])
    mockFetch([{ match: "saved-data/recent", respond: { error: "boom" }, status: 500 }])
    await expect(fetchRecentWork(RECENT_WORK_URL)).resolves.toEqual([])
  })

  it("resolves to [] when the network fails, the body isn't JSON, or the request is aborted", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error("offline")
    }) as unknown as typeof fetch
    await expect(fetchRecentWork(RECENT_WORK_URL)).resolves.toEqual([])

    globalThis.fetch = vi.fn(async () => new Response("<html>", { status: 200 })) as unknown as typeof fetch
    await expect(fetchRecentWork(RECENT_WORK_URL)).resolves.toEqual([])

    globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.signal?.aborted) throw new DOMException("Aborted", "AbortError")
      return new Response(JSON.stringify({ items: ITEMS }))
    }) as unknown as typeof fetch
    const controller = new AbortController()
    controller.abort()
    await expect(fetchRecentWork(RECENT_WORK_URL, controller.signal)).resolves.toEqual([])
  })
})

describe("loadRecentWork", () => {
  it("returns the parsed items on success", async () => {
    mockFetch([{ match: "saved-data/recent", respond: { items: ITEMS } }])
    await expect(loadRecentWork(RECENT_WORK_URL)).resolves.toEqual(ITEMS)
  })

  it("returns [] when signed out, so the strip goes away", async () => {
    mockFetch([{ match: "saved-data/recent", respond: { error: "Sign in" }, status: 401 }])
    await expect(loadRecentWork(RECENT_WORK_URL)).resolves.toEqual([])
    mockFetch([{ match: "saved-data/recent", respond: { error: "Forbidden" }, status: 403 }])
    await expect(loadRecentWork(RECENT_WORK_URL)).resolves.toEqual([])
  })

  it("returns null when it couldn't load: server error, bad JSON, network failure or abort", async () => {
    mockFetch([{ match: "saved-data/recent", respond: { error: "boom" }, status: 500 }])
    await expect(loadRecentWork(RECENT_WORK_URL)).resolves.toBeNull()

    globalThis.fetch = vi.fn(async () => new Response("<html>", { status: 200 })) as unknown as typeof fetch
    await expect(loadRecentWork(RECENT_WORK_URL)).resolves.toBeNull()

    globalThis.fetch = vi.fn(async () => {
      throw new Error("offline")
    }) as unknown as typeof fetch
    await expect(loadRecentWork(RECENT_WORK_URL)).resolves.toBeNull()

    const controller = new AbortController()
    controller.abort()
    globalThis.fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.signal?.aborted) throw new DOMException("Aborted", "AbortError")
      return new Response("{}")
    }) as unknown as typeof fetch
    await expect(loadRecentWork(RECENT_WORK_URL, controller.signal)).resolves.toBeNull()
  })

  it("is what fetchRecentWork wraps: a failed load still reads as []", async () => {
    mockFetch([{ match: "saved-data/recent", respond: { error: "boom" }, status: 502 }])
    await expect(fetchRecentWork(RECENT_WORK_URL)).resolves.toEqual([])
  })
})

describe("isRecentWorkRefreshDue", () => {
  const LAST = 1_000_000

  it("is due once the tab is visible and the minimum gap has passed", () => {
    expect(isRecentWorkRefreshDue(LAST, LAST + RECENT_WORK_REFRESH_MIN_MS, "visible")).toBe(true)
    expect(isRecentWorkRefreshDue(LAST, LAST + RECENT_WORK_REFRESH_MIN_MS - 1, "visible")).toBe(false)
  })

  it("is never due while the tab is hidden", () => {
    expect(isRecentWorkRefreshDue(LAST, LAST + 10 * RECENT_WORK_REFRESH_MIN_MS, "hidden")).toBe(false)
  })

  it("treats a clock that went backwards as due", () => {
    expect(isRecentWorkRefreshDue(LAST, LAST - 1, "visible")).toBe(true)
  })
})
