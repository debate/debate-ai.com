import { describe, expect, it } from "vite-plus/test"
import {
  MY_FILES_INDEX_VERSION,
  buildMyFilesIndex,
  clearStoredMyFilesIndex,
  mergeMyFilesIndex,
  parseMyFilesIndex,
  readStoredMyFilesIndex,
  withIndexDetails,
  writeStoredMyFilesIndex,
  type MyFilesIndexEntry,
} from "../../../src/lib/my-files/file-index"
import type { ReasonDocument } from "../../../src/docs/types"

const NOW = new Date("2026-04-01T00:00:00Z")
const doc = (overrides: Partial<ReasonDocument> = {}): ReasonDocument =>
  ({ id: 1, title: "F", content: "x", format: "html", parentId: null, isFolder: false, updatedAt: 5, ...overrides }) as ReasonDocument

describe("buildMyFilesIndex", () => {
  it("defaults missing updatedAt to 0, and keeps format, author and stats on files only", () => {
    const index = buildMyFilesIndex(
      [
        { id: 1, title: "File", isFolder: false, format: "cmir", author: "Ana", quoteCount: 0, createdAt: 9 },
        { id: 2, title: "Folder", isFolder: true, format: "cmir", author: "x", quoteCount: 3 },
        { id: 3, title: "Bare", isFolder: false },
      ] as never,
      NOW,
    )
    const [file, folder, bare] = index.items
    expect(file).toMatchObject({ updatedAt: 0, format: "cmir", author: "Ana", quoteCount: 0, createdAt: 9 })
    expect(folder).toEqual({ id: 2, title: "Folder", parentId: null, isFolder: true, updatedAt: 0 })
    expect(bare).not.toHaveProperty("format")
    expect(index.version).toBe(MY_FILES_INDEX_VERSION)
  })
})

describe("parseMyFilesIndex", () => {
  it("rejects values that are not an index of the current version", () => {
    expect(parseMyFilesIndex(null)).toBeNull()
    expect(parseMyFilesIndex(7)).toBeNull()
    expect(parseMyFilesIndex({ version: 1, items: [] })).toBeNull()
    expect(parseMyFilesIndex({ version: MY_FILES_INDEX_VERSION, items: {} })).toBeNull()
  })

  it("drops malformed rows and keeps the owner only when it is a non-empty string", () => {
    const base = {
      version: MY_FILES_INDEX_VERSION,
      items: [{ id: 1, title: "A", parentId: null, isFolder: false, updatedAt: 1 }, { id: "x" }, null, { id: 2, title: "B", parentId: "1", isFolder: false }],
    }
    const withOwner = parseMyFilesIndex({ ...base, owner: "user:1" })!
    expect(withOwner.count).toBe(1)
    expect(withOwner.owner).toBe("user:1")
    expect(withOwner.generatedAt).toBe("")
    expect(parseMyFilesIndex({ ...base, owner: "" })!.owner).toBeUndefined()
    expect(parseMyFilesIndex({ ...base, owner: 4 })!.owner).toBeUndefined()
  })
})

describe("stored index", () => {
  const memory = () => {
    const data = new Map<string, string>()
    return {
      data,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    }
  }

  it("round-trips through storage and clears", () => {
    const storage = memory()
    const index = buildMyFilesIndex([{ id: 1, title: "A", isFolder: false, updatedAt: 3 }] as never, NOW)
    writeStoredMyFilesIndex(index, storage)
    expect(readStoredMyFilesIndex(storage)!.items).toEqual(index.items)
    clearStoredMyFilesIndex(storage)
    expect(readStoredMyFilesIndex(storage)).toBeNull()
  })

  it("does nothing without storage and never throws from a failing one", () => {
    const index = buildMyFilesIndex([], NOW)
    expect(readStoredMyFilesIndex(null)).toBeNull()
    expect(() => writeStoredMyFilesIndex(index, null)).not.toThrow()
    expect(() => clearStoredMyFilesIndex(null)).not.toThrow()
    const broken = {
      getItem: () => {
        throw new Error("blocked")
      },
      setItem: () => {
        throw new Error("quota")
      },
      removeItem: () => {
        throw new Error("blocked")
      },
    }
    expect(readStoredMyFilesIndex(broken)).toBeNull()
    expect(() => writeStoredMyFilesIndex(index, broken)).not.toThrow()
    expect(() => clearStoredMyFilesIndex(broken)).not.toThrow()
  })

  it("reads an unparseable stored value as no index", () => {
    const storage = memory()
    storage.data.set("debate-ai:my-files:file-index", "{nope")
    expect(readStoredMyFilesIndex(storage)).toBeNull()
  })
})

describe("merging index details", () => {
  const entry: MyFilesIndexEntry = { id: 1, title: "F", parentId: null, isFolder: false, updatedAt: 5, createdAt: 2, author: "Ana", quoteCount: 4 }

  it("fills the details a row lacks and keeps its own, returning the same row when nothing is missing", () => {
    const merged = withIndexDetails(doc({ author: "Own" }), entry)
    expect(merged).toMatchObject({ author: "Own", createdAt: 2, quoteCount: 4 })
    const full = doc({ createdAt: 1, author: "a", quoteCount: 1, blockCount: 1, pageCount: 1, charCount: 1 })
    expect(withIndexDetails(full, entry)).toBe(full)
    const row = doc()
    expect(withIndexDetails(row, undefined)).toBe(row)
  })

  it("returns only loaded rows without an index, and appends index-only rows after loaded ones", () => {
    const loaded = [doc(), doc({ id: 2, indexOnly: true } as never)]
    expect(mergeMyFilesIndex(loaded, null).map((row) => row.id)).toEqual([1])
    const index = { version: MY_FILES_INDEX_VERSION, generatedAt: "", count: 2, items: [entry, { ...entry, id: 3, title: "Only" }] }
    const merged = mergeMyFilesIndex([doc()], index)
    expect(merged.map((row) => row.id)).toEqual([1, 3])
    expect(merged[0].author).toBe("Ana")
    expect((merged[1] as { indexOnly?: boolean }).indexOnly).toBe(true)
  })
})
