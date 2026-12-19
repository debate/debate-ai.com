import { describe, expect, it } from "vite-plus/test"
import { buildFileManagerData, ownedFolderIdOf, type FileManagerSourceItem } from "../../../src/lib/reason-docs/file-manager-data"

const row = (id: number, title: string, parentId: number | null, isFolder = false, extra: Partial<FileManagerSourceItem> = {}): FileManagerSourceItem =>
  ({ id, title, parentId, isFolder, ...extra }) as FileManagerSourceItem

describe("buildFileManagerData edge cases", () => {
  it("numbers duplicate names, ignoring case, and sanitises separators and blanks", () => {
    const { data } = buildFileManagerData([row(1, "Case", null), row(2, "case", null), row(3, "a/b\\c", null), row(4, "   ", null), row(5, "", null)])
    const ids = data.map((entry) => entry.id)
    expect(ids.filter((id) => /^\/case$/i.test(id))).toHaveLength(1)
    expect(ids.filter((id) => /^\/case \(2\)$/i.test(id))).toHaveLength(1)
    expect(ids).toContain("/a-b-c")
    expect(ids).toContain("/Untitled")
    expect(ids).toContain("/Untitled (2)")
  })

  it("places files whose folder is missing, or that name themselves as parent, at the root", () => {
    const { data } = buildFileManagerData([row(1, "Orphan", 99), row(2, "Self", 2, true)])
    expect(data.map((entry) => entry.id).sort()).toEqual(["/Orphan", "/Self"])
  })

  it("lists folders before files, reports sizes for files only, and reads dates in seconds, milliseconds and ISO", () => {
    const { data } = buildFileManagerData([
      row(1, "b file", null, false, { content: "abcd", updatedAt: 1_700_000_000 }),
      row(2, "a folder", null, true, { updatedAt: "2026-01-01T00:00:00Z" }),
      row(3, "no content", null, false, { updatedAt: 1_700_000_000_000 }),
      row(4, "bad date", null, false, { updatedAt: "nonsense" }),
      row(5, "empty date", null, false, { updatedAt: "" }),
    ])
    expect(data[0]).toMatchObject({ id: "/a folder", type: "folder" })
    expect(data[0]).not.toHaveProperty("size")
    const byId = new Map(data.map((entry) => [entry.id, entry]))
    expect(byId.get("/b file")).toMatchObject({ type: "file", size: 4 })
    expect(byId.get("/no content")!.size).toBe(0)
    expect(byId.get("/b file")!.date!.getTime()).toBe(1_700_000_000_000)
    expect(byId.get("/no content")!.date!.getTime()).toBe(1_700_000_000_000)
    expect(byId.get("/a folder")!.date!.toISOString()).toBe("2026-01-01T00:00:00.000Z")
    expect(byId.get("/bad date")!.date).toBeUndefined()
    expect(byId.get("/empty date")!.date).toBeUndefined()
  })

  it("nests children under their folder's unique path and keeps topic rows under the read-only root", () => {
    const { data, refs } = buildFileManagerData([row(1, "Dir", null, true), row(2, "Dir", null, true), row(3, "Leaf", 2)], [row(10, "Starter", null)])
    expect(data.map((entry) => entry.id)).toContain("/Dir (2)/Leaf")
    expect(refs.get("/Dir (2)/Leaf")).toEqual({ kind: "document", id: 3, isFolder: false })
    expect(refs.get("/Topic Starters/Starter")).toMatchObject({ kind: "topic", id: 10 })
  })

  it("tolerates a parent cycle without looping or duplicating rows", () => {
    const { data } = buildFileManagerData([row(1, "A", 2, true), row(2, "B", 1, true)])
    expect(data.length).toBeLessThanOrEqual(2)
  })
})

describe("ownedFolderIdOf", () => {
  it("is undefined for read-only or unknown paths", () => {
    const { refs } = buildFileManagerData([row(1, "Dir", null, true)], [row(10, "Starter", null)])
    expect(ownedFolderIdOf("/Topic Starters/Starter", refs)).toBeUndefined()
    expect(ownedFolderIdOf("/nope", refs)).toBeUndefined()
    expect(ownedFolderIdOf("/Dir", refs)).toBe(1)
  })
})
