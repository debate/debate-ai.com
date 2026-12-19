import { afterEach, describe, expect, it } from "vite-plus/test"

import {
  TOOL_RECORD_SEARCH_QUERY_MAX,
  fetchToolRecordSearch,
  parseToolRecordSearch,
  recentToolRecordsUrl,
  toolRecordSearchUrl,
  toolRecordValue,
} from "../../../src/lib/ui/features/tool-record-search"
import { mockFetch } from "../../helpers/dom"

const ROW = { collection: "judgeProfiles", label: "Judge Profiles", id: 4, title: "Smith", updatedAt: "2024-06-01T00:00:00.000Z", href: "/research" }
const realFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = realFetch
})

describe("toolRecordSearchUrl", () => {
  it("puts the trimmed, encoded query first, then the limit", () => {
    expect(toolRecordSearchUrl("  judge & co ", 6)).toBe("/api/settings/saved-data/tools?q=judge%20%26%20co&limit=6")
  })

  it("is blank for a blank query and clips a long one", () => {
    expect(toolRecordSearchUrl("   ", 6)).toBe("")
    const url = toolRecordSearchUrl("a".repeat(TOOL_RECORD_SEARCH_QUERY_MAX + 20), 6)
    expect(new URL(url, "https://x.test").searchParams.get("q")).toHaveLength(TOOL_RECORD_SEARCH_QUERY_MAX)
  })
})

describe("recentToolRecordsUrl", () => {
  it("asks the search route for the newest records", () => {
    expect(recentToolRecordsUrl(4)).toBe("/api/settings/saved-data/tools?recent=1&limit=4")
  })
})

describe("parseToolRecordSearch", () => {
  it("keeps well-formed rows, including ones with no link", () => {
    expect(parseToolRecordSearch({ items: [ROW, { ...ROW, id: 5, href: null }] })).toEqual([ROW, { ...ROW, id: 5, href: null }])
  })

  it("drops malformed rows and off-site links", () => {
    const bad = [null, "x", { ...ROW, id: "4" }, { ...ROW, label: 1 }, { ...ROW, href: "https://evil.test" }, { ...ROW, href: "//evil.test" }, { ...ROW, href: "/\\evil.test" }, { ...ROW, href: undefined }]
    expect(parseToolRecordSearch({ items: bad })).toEqual([])
    expect(parseToolRecordSearch(null)).toEqual([])
    expect(parseToolRecordSearch({ items: "nope" })).toEqual([])
  })
})

describe("fetchToolRecordSearch", () => {
  it("returns the parsed rows", async () => {
    mockFetch([{ match: "tools?q=", respond: { items: [ROW] } }])
    expect(await fetchToolRecordSearch(toolRecordSearchUrl("smith", 6))).toEqual([ROW])
  })

  it("resolves to [] for a blank URL, a signed-out reader, an error or a network failure", async () => {
    const { calls } = mockFetch([{ match: "tools?q=", respond: { error: "Sign in" }, status: 401 }])
    expect(await fetchToolRecordSearch("")).toEqual([])
    expect(calls).toHaveLength(0)
    expect(await fetchToolRecordSearch(toolRecordSearchUrl("smith", 6))).toEqual([])
    globalThis.fetch = (async () => {
      throw new TypeError("offline")
    }) as typeof fetch
    expect(await fetchToolRecordSearch(toolRecordSearchUrl("smith", 6))).toEqual([])
  })
})

describe("toolRecordValue", () => {
  it("is unique per collection and id", () => {
    expect(toolRecordValue(ROW)).toBe("tool-record-judgeProfiles-4")
  })
})
