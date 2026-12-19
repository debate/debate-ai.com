import { describe, expect, it } from "vite-plus/test"
import {
  TOPIC_STARTER_INDEX_VERSION,
  buildTopicStarterFileIndex,
  indexEntryToItem,
  mergeTopicStarterIndex,
  parseTopicStarterFileIndex,
  readStoredTopicStarterIndex,
  withTopicIndexDetails,
  type TopicStarterIndexEntry,
} from "../../../src/lib/topic-starters/file-index"
import type { TopicStarterItem } from "../../../src/docs/topic-starters/TopicStarterTree"

const NOW = new Date("2026-04-01T00:00:00Z")

describe("buildTopicStarterFileIndex details", () => {
  it("normalizes dates from Date, ISO, epoch seconds and epoch milliseconds, and drops invalid ones", () => {
    const rows = [
      { id: 1, title: "A", parentId: null, isFolder: false, updatedAt: new Date("2026-01-02T03:04:05Z") },
      { id: 2, title: "B", parentId: null, isFolder: false, updatedAt: "2026-02-03T00:00:00Z" },
      { id: 3, title: "C", parentId: null, isFolder: false, updatedAt: 1_700_000_000 },
      { id: 4, title: "D", parentId: null, isFolder: false, updatedAt: 1_700_000_000_000 },
      { id: 5, title: "E", parentId: null, isFolder: false, updatedAt: "not a date" },
      { id: 6, title: "F", parentId: null, isFolder: false, updatedAt: "" },
      { id: 7, title: "G", parentId: null, isFolder: false, updatedAt: null },
    ]
    const byId = new Map(buildTopicStarterFileIndex(rows, NOW).items.map((entry) => [entry.id, entry]))
    expect(byId.get(1)!.updatedAt).toBe("2026-01-02T03:04:05.000Z")
    expect(byId.get(2)!.updatedAt).toBe("2026-02-03T00:00:00.000Z")
    expect(byId.get(3)!.updatedAt).toBe(byId.get(4)!.updatedAt)
    expect(byId.get(3)!.updatedAt).toBe("2023-11-14T22:13:20.000Z")
    for (const id of [5, 6, 7]) expect(byId.get(id)).not.toHaveProperty("updatedAt")
  })

  it("keeps file-only details off folders and defaults tags, year and topic code", () => {
    const index = buildTopicStarterFileIndex(
      [
        { id: 1, title: "Folder", parentId: null, isFolder: true, author: "x", format: "cmir", updatedAt: 1_700_000_000, quoteCount: 4 },
        { id: 2, title: "File", parentId: null, isFolder: false, author: "Ana", format: "cmir", quoteCount: 0, charCount: 10 },
      ],
      NOW,
    )
    const [folder, file] = index.items
    expect(folder).toEqual({ id: 1, title: "Folder", parentId: null, isFolder: true, tags: "[]", year: null, topicCode: null })
    expect(file).toMatchObject({ author: "Ana", format: "cmir", quoteCount: 0, charCount: 10 })
    expect(index.generatedAt).toBe(NOW.toISOString())
    expect(index.count).toBe(2)
  })

  it("orders folders first, then by title, then by id", () => {
    const index = buildTopicStarterFileIndex(
      [
        { id: 5, title: "same", parentId: null, isFolder: false },
        { id: 4, title: "same", parentId: null, isFolder: false },
        { id: 9, title: "zeta", parentId: null, isFolder: true },
        { id: 8, title: "Alpha", parentId: null, isFolder: false },
      ],
      NOW,
    )
    expect(index.items.map((entry) => entry.id)).toEqual([9, 8, 4, 5])
  })
})

describe("parseTopicStarterFileIndex", () => {
  const valid = {
    version: TOPIC_STARTER_INDEX_VERSION,
    generatedAt: "2026-04-01T00:00:00Z",
    items: [
      { id: 1, title: "Folder", parentId: null, isFolder: true },
      { id: 2, title: "File", parentId: 1, isFolder: false, tags: 5, year: "2026", topicCode: 3, author: 7, updatedAt: 9, quoteCount: 2, blockCount: "x" },
      { id: "bad", title: "Dropped", parentId: null, isFolder: false },
      { id: 3, title: "Bad parent", parentId: "1", isFolder: false },
      null,
    ],
  }

  it("rejects non-objects, other versions and a missing item list", () => {
    expect(parseTopicStarterFileIndex(null)).toBeNull()
    expect(parseTopicStarterFileIndex("x")).toBeNull()
    expect(parseTopicStarterFileIndex({ ...valid, version: 1 })).toBeNull()
    expect(parseTopicStarterFileIndex({ ...valid, items: "nope" })).toBeNull()
  })

  it("drops malformed rows and coerces malformed fields to their defaults", () => {
    const parsed = parseTopicStarterFileIndex(valid)!
    expect(parsed.count).toBe(2)
    expect(parsed.items[1]).toEqual({
      id: 2,
      title: "File",
      parentId: 1,
      isFolder: false,
      tags: "[]",
      year: null,
      topicCode: null,
      quoteCount: 2,
    })
  })

  it("keeps string author and updatedAt and uses an empty generatedAt when absent", () => {
    const parsed = parseTopicStarterFileIndex({
      version: TOPIC_STARTER_INDEX_VERSION,
      items: [{ id: 1, title: "F", parentId: null, isFolder: false, author: "Ana", updatedAt: "2026-01-01T00:00:00Z", year: 2025, topicCode: "vcx26", tags: '["a"]' }],
    })!
    expect(parsed.generatedAt).toBe("")
    expect(parsed.items[0]).toMatchObject({ author: "Ana", updatedAt: "2026-01-01T00:00:00Z", year: 2025, topicCode: "vcx26", tags: '["a"]' })
  })
})

describe("readStoredTopicStarterIndex without usable storage", () => {
  it("is null for no storage, unreadable JSON and an empty entry", () => {
    expect(readStoredTopicStarterIndex(null)).toBeNull()
    expect(readStoredTopicStarterIndex({ getItem: () => "{oops", setItem() {} })).toBeNull()
    expect(readStoredTopicStarterIndex({ getItem: () => null, setItem() {} })).toBeNull()
    expect(
      readStoredTopicStarterIndex({
        getItem: () => {
          throw new Error("blocked")
        },
        setItem() {},
      }),
    ).toBeNull()
  })
})

describe("merging index details into loaded rows", () => {
  const entry: TopicStarterIndexEntry = {
    id: 1,
    title: "F",
    parentId: null,
    isFolder: false,
    tags: "[]",
    year: null,
    topicCode: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
    author: "Ana",
    quoteCount: 3,
    pageCount: 0,
  }
  const item = (extra: Partial<TopicStarterItem> = {}): TopicStarterItem => ({ id: 1, title: "F", content: "x", parentId: null, isFolder: false, tags: "[]", ...extra })

  it("fills only the details the loaded row lacks and keeps its own", () => {
    const merged = withTopicIndexDetails(item({ author: "Own", quoteCount: 9 }), entry)
    expect(merged).toMatchObject({ author: "Own", quoteCount: 9, updatedAt: entry.updatedAt, pageCount: 0 })
  })

  it("returns the very same row when nothing is missing or there is no entry", () => {
    const full = item({ updatedAt: "x", author: "a", quoteCount: 1, blockCount: 1, pageCount: 1, charCount: 1 })
    expect(withTopicIndexDetails(full, entry)).toBe(full)
    const row = item()
    expect(withTopicIndexDetails(row, undefined)).toBe(row)
  })

  it("lists index-only rows after loaded ones and lets loaded rows win", () => {
    const other: TopicStarterIndexEntry = { ...entry, id: 2, title: "Index only" }
    const index = { version: TOPIC_STARTER_INDEX_VERSION, generatedAt: "", count: 2, items: [entry, other] }
    const merged = mergeTopicStarterIndex([item({ title: "Loaded" }), item({ id: 3, title: "Stale", indexOnly: true })], index)
    expect(merged.map((row) => [row.id, row.title])).toEqual([
      [1, "Loaded"],
      [2, "Index only"],
    ])
    expect(merged[0].author).toBe("Ana")
    expect(merged[1]).toEqual(indexEntryToItem(other))
    expect(merged[1].indexOnly).toBe(true)
  })

  it("returns only loaded rows without an index", () => {
    expect(mergeTopicStarterIndex([item(), item({ id: 2, indexOnly: true })], null).map((row) => row.id)).toEqual([1])
  })
})
