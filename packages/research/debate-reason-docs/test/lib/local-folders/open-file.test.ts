import { describe, expect, it } from "vite-plus/test"

import {
  fileFromBytes,
  isImportable,
  readImportRecords,
  reusableDocId,
  withImportRecord,
  writeImportRecords,
} from "../../../src/lib/local-folders/open-file"

const memory = () => {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

describe("isImportable", () => {
  it.each(["1ac.docx", "Brief.CMIR", "a.html", "a.htm", "n.md", "n.txt"])("%s imports", (name) => {
    expect(isImportable(name)).toBe(true)
  })
  it.each(["a.pdf", "pic.png", "Makefile", "archive.docx.zip"])("%s opens in its own app", (name) => {
    expect(isImportable(name)).toBe(false)
  })
})

describe("import records", () => {
  const entry = { size: 100, modifiedMs: 5000 }

  it("reuses the document of an unchanged file that still exists", () => {
    const records = withImportRecord({}, "a", "x/1ac.docx", entry, 42)
    expect(reusableDocId(records, "a", "x/1ac.docx", entry, new Set([42, 7]))).toBe(42)
  })

  it("imports again when the file changed, the document is gone, or it was never imported", () => {
    const records = withImportRecord({}, "a", "x/1ac.docx", entry, 42)
    expect(reusableDocId(records, "a", "x/1ac.docx", { size: 101, modifiedMs: 5000 }, new Set([42]))).toBeNull()
    expect(reusableDocId(records, "a", "x/1ac.docx", { size: 100, modifiedMs: 6000 }, new Set([42]))).toBeNull()
    expect(reusableDocId(records, "a", "x/1ac.docx", entry, new Set([7]))).toBeNull()
    expect(reusableDocId(records, "b", "x/1ac.docx", entry, new Set([42]))).toBeNull()
  })

  it("keeps records per folder and path", () => {
    let records = withImportRecord({}, "a", "one.txt", entry, 1)
    records = withImportRecord(records, "b", "one.txt", entry, 2)
    expect(Object.keys(records)).toHaveLength(2)
  })

  it("round-trips through storage and ignores damage", () => {
    const storage = memory()
    const records = withImportRecord({}, "a", "x.txt", entry, 9)
    writeImportRecords(storage, records)
    expect(readImportRecords(storage)).toEqual(records)

    storage.setItem("debate-ai:local-folder-imports", "not json")
    expect(readImportRecords(storage)).toEqual({})
    storage.setItem("debate-ai:local-folder-imports", JSON.stringify({ ok: { docId: 1, size: 2 }, bad: { docId: "x" }, nul: null }))
    expect(readImportRecords(storage)).toEqual({ ok: { docId: 1, size: 2, modifiedMs: null } })
    expect(readImportRecords(undefined)).toEqual({})
  })

  it("does not throw when storage refuses a write", () => {
    expect(() =>
      writeImportRecords(
        {
          setItem: () => {
            throw new Error("quota")
          },
        },
        {},
      ),
    ).not.toThrow()
  })
})

describe("fileFromBytes", () => {
  it("names the file and carries its modified time", async () => {
    const file = fileFromBytes("a.txt", new TextEncoder().encode("hi").buffer as ArrayBuffer, 1234)
    expect(file.name).toBe("a.txt")
    expect(file.lastModified).toBe(1234)
    expect(await file.text()).toBe("hi")
  })
})
