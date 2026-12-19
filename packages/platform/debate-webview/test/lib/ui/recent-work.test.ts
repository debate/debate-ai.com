import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import {
  RECENT_WORK_PATH,
  RECENT_WORK_URL,
  RECENT_WORK_REFRESH_MIN_MS,
  fetchRecentWork,
  isRecentWorkRefreshDue,
  loadRecentWork,
  loadRecentWorkFeed,
  parseRecentWork,
  recentKindLabel,
  matchRecentWork,
  mergeSavedWorkResults,
  recentKindIcon,
  recentWorkKey,
  recentWorkUrl,
  SAVED_WORK_SEARCH_MAX,
  savedWorkSearchUrl,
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

const ALL_KINDS = ["docs", "flows", "rounds", "practiceRounds", "wordCountRounds", "drills", "judgeDecisions", "speeches"] as const

describe("recentKindIcon", () => {
  it("has a distinct icon for every kind", () => {
    const icons = ALL_KINDS.map(recentKindIcon)
    expect(icons.every(Boolean)).toBe(true)
    expect(new Set(icons).size).toBe(ALL_KINDS.length)
  })
})

describe("recentKindLabel", () => {
  it("labels the tool results a title search returns", () => {
    expect(ALL_KINDS.map(recentKindLabel)).toEqual(["Doc", "Flow", "Round", "vs AI", "Word count", "Drills", "Decision", "Sent speech"])
  })
})

describe("parseRecentWork", () => {
  const TOOL_ITEMS: RecentWorkItem[] = [
    { id: 1, kind: "wordCountRounds", title: "Round 12 · 3 speeches", updatedAt: "2024-06-01T00:00:00.000Z", href: "/word-count?round=12" },
    { id: 2, kind: "drills", title: "Round 4 · 6 drills", updatedAt: "2024-06-01T00:00:00.000Z", href: "/practice/debates?section=drills&drillSet=4" },
    { id: 3, kind: "judgeDecisions", title: "Aff wins · Tabula Rasa", updatedAt: "2024-06-01T00:00:00.000Z", href: "/practice/judge-decision?decision=d3" },
    { id: 4, kind: "speeches", title: "1AC — water", updatedAt: "2024-06-01T00:00:00.000Z", href: "/speech-documents?entry=s4" },
  ]

  it("keeps word-count rounds, drill sets, judge decisions and sent speeches", () => {
    expect(parseRecentWork({ items: TOOL_ITEMS })).toEqual(TOOL_ITEMS)
  })

  it("still drops an unknown kind", () => {
    expect(parseRecentWork({ items: [{ ...TOOL_ITEMS[0], kind: "toolRecords" }] })).toEqual([])
  })

  it("matches a tool result by its kind label", () => {
    expect(matchRecentWork(TOOL_ITEMS, "decision").map((i) => i.id)).toEqual([3])
    expect(matchRecentWork(TOOL_ITEMS, "word count").map((i) => i.id)).toEqual([1])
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

describe("loadRecentWorkFeed", () => {
  it("returns the items and marks the account as answered", async () => {
    mockFetch([{ match: "saved-data/recent", respond: { items: ITEMS } }])
    await expect(loadRecentWorkFeed(RECENT_WORK_URL)).resolves.toEqual({ items: ITEMS, account: true })
  })

  it("counts an empty list as an account that answered", async () => {
    mockFetch([{ match: "saved-data/recent", respond: { items: [] } }])
    await expect(loadRecentWorkFeed(RECENT_WORK_URL)).resolves.toEqual({ items: [], account: true })
  })

  it("is not an account when signed out, on a server error, a bad body or a network failure", async () => {
    for (const status of [401, 403, 500]) {
      mockFetch([{ match: "saved-data/recent", respond: { error: "no" }, status }])
      await expect(loadRecentWorkFeed(RECENT_WORK_URL)).resolves.toEqual({ items: [], account: false })
    }

    mockFetch([{ match: "saved-data/recent", respond: { nope: true } }])
    await expect(loadRecentWorkFeed(RECENT_WORK_URL)).resolves.toEqual({ items: [], account: false })

    globalThis.fetch = vi.fn(async () => new Response("<html>", { status: 200 })) as unknown as typeof fetch
    await expect(loadRecentWorkFeed(RECENT_WORK_URL)).resolves.toEqual({ items: [], account: false })

    globalThis.fetch = vi.fn(async () => {
      throw new Error("offline")
    }) as unknown as typeof fetch
    await expect(loadRecentWorkFeed(RECENT_WORK_URL)).resolves.toEqual({ items: [], account: false })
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

describe("savedWorkSearchUrl", () => {
  it("adds the trimmed, encoded query to the clamped newest-first URL", () => {
    expect(savedWorkSearchUrl("  aff & neg ", 8)).toBe(`${RECENT_WORK_PATH}?limit=8&q=aff%20%26%20neg`)
    expect(savedWorkSearchUrl("x", 99)).toBe(`${RECENT_WORK_PATH}?limit=24&q=x`)
  })

  it("gives the plain URL for a blank query and clips a long one to the route's limit", () => {
    expect(savedWorkSearchUrl("   ", 5)).toBe(recentWorkUrl(5))
    const url = savedWorkSearchUrl("y".repeat(SAVED_WORK_SEARCH_MAX + 40), 5)
    expect(new URL(url, "https://x.test").searchParams.get("q")).toBe("y".repeat(SAVED_WORK_SEARCH_MAX))
  })
})

describe("mergeSavedWorkResults", () => {
  const older: RecentWorkItem = { id: 1, kind: "docs", title: "Old aff case", updatedAt: "2023-01-01T00:00:00.000Z", href: "/reason-editor?doc=1" }

  it("keeps the local matches first, then adds account-wide matches not already listed", () => {
    const merged = mergeSavedWorkResults([ITEMS[1]], [ITEMS[1], older], 8)
    expect(merged.map(recentWorkKey)).toEqual(["docs:3", "docs:1"])
  })

  it("tells kinds apart by key and caps the list", () => {
    const flowOne: RecentWorkItem = { ...older, kind: "flows", href: "/debate?flowId=1" }
    expect(mergeSavedWorkResults([older], [flowOne], 8).map(recentWorkKey)).toEqual(["docs:1", "flows:1"])
    expect(mergeSavedWorkResults(ITEMS, [older], 2)).toHaveLength(2)
    expect(mergeSavedWorkResults([], [], 8)).toEqual([])
  })
})
