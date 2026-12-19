import { describe, expect, it } from "vite-plus/test"
import { findItemByRef, firstFileIn, parseNumericRef, type PathItem } from "../../../src/lib/reason-docs/doc-path"

const item = (id: number, title: string, parentId: number | null, isFolder = false, previousSlug?: string): PathItem => ({
  id,
  title,
  parentId,
  isFolder,
  ...(previousSlug ? { previousSlug } : {}),
})

describe("parseNumericRef", () => {
  it("reads whole numbers, trimmed, and rejects everything else", () => {
    expect(parseNumericRef(" 34 ")).toBe(34)
    expect(parseNumericRef("3.4")).toBeNull()
    expect(parseNumericRef("abc")).toBeNull()
    expect(parseNumericRef("")).toBeNull()
  })

  it("rejects digits beyond the safe integer range", () => {
    expect(parseNumericRef("99999999999999999999")).toBeNull()
  })
})

describe("firstFileIn", () => {
  it("prefers a direct file by name over any nested one", () => {
    const items = [item(1, "Root", null, true), item(2, "b file", 1), item(3, "a file", 1), item(4, "Sub", 1, true), item(5, "deep", 4)]
    expect(firstFileIn(items, 1)?.id).toBe(3)
  })

  it("descends into subfolders in name order and skips empty ones", () => {
    const items = [item(1, "Root", null, true), item(2, "Empty", 1, true), item(3, "Sub", 1, true), item(4, "deep", 3)]
    expect(firstFileIn(items, 1)?.id).toBe(4)
    expect(firstFileIn(items, 2)).toBeNull()
  })

  it("breaks name ties by id", () => {
    const items = [item(1, "Root", null, true), item(9, "same", 1), item(7, "same", 1)]
    expect(firstFileIn(items, 1)?.id).toBe(7)
  })
})

describe("findItemByRef", () => {
  const items = [
    item(1, "Impacts", null, true),
    item(2, "Warming 1AC.docx", 1),
    item(3, "Case", null, true),
    item(4, "Notes", 3),
    item(5, "Warming 1AC.docx", 3),
    item(6, "Renamed", null, false, "old-name"),
  ]

  it("is null for a blank or unsluggable ref", () => {
    expect(findItemByRef(items, "   ")).toBeNull()
    expect(findItemByRef(items, "???")).toBeNull()
  })

  it("opens the first file of a folder named by id", () => {
    expect(findItemByRef(items, "3")?.id).toBe(4)
  })

  it("returns a file named by id directly", () => {
    expect(findItemByRef(items, "6")?.id).toBe(6)
  })

  it("refuses an ambiguous trailing name but accepts the exact path", () => {
    expect(findItemByRef(items, "warming-1ac")).toBeNull()
    expect(findItemByRef(items, "impacts/warming-1ac")?.id).toBe(2)
  })

  it("resolves a link minted before the file's last rename", () => {
    expect(findItemByRef(items, "old-name")?.id).toBe(6)
  })

  it("resolves a nested folder by its trailing name", () => {
    const nested = [item(1, "Top", null, true), item(2, "Inner", 1, true), item(3, "File", 2)]
    expect(findItemByRef(nested, "inner")?.id).toBe(3)
    expect(findItemByRef(nested, "top/inner")?.id).toBe(3)
    expect(findItemByRef(nested, "missing")).toBeNull()
  })

  it("does not match a previous slug for a folder or a stale path whose file has no current path", () => {
    expect(findItemByRef([item(1, "F", null, true, "old")], "old")).toBeNull()
  })
})
