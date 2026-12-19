/** @vitest-environment jsdom */
import { describe, expect, it } from "vite-plus/test"
import { deleteFileConfirmMessage, deleteFileDialogTitle } from "../../src/docs/file-manager/DeleteFileDialog"

describe("deleteFileConfirmMessage", () => {
  it("names a file, a folder and its contents, and a multi-row delete", () => {
    expect(deleteFileConfirmMessage([{ id: 1, title: "Case.docx", isFolder: false }])).toBe(
      "Delete “Case.docx”? This can't be undone.",
    )
    expect(deleteFileConfirmMessage([{ id: 2, title: "  ", isFolder: false }])).toBe(
      "Delete “Untitled”? This can't be undone.",
    )
    expect(deleteFileConfirmMessage([{ id: 3, title: "Aff", isFolder: true }])).toBe(
      "Delete “Aff” and everything in it? This can't be undone.",
    )
    expect(
      deleteFileConfirmMessage([
        { id: 1, title: "A", isFolder: false },
        { id: 2, title: "B", isFolder: false },
      ]),
    ).toBe("Delete 2 items? This can't be undone.")
  })
})

describe("deleteFileDialogTitle", () => {
  it("names a file, a folder, and a multi-row delete", () => {
    expect(deleteFileDialogTitle([{ id: 1, title: "Case.docx", isFolder: false }])).toBe("Delete file?")
    expect(deleteFileDialogTitle([{ id: 2, title: "Aff", isFolder: true }])).toBe("Delete folder?")
    expect(
      deleteFileDialogTitle([
        { id: 1, title: "A", isFolder: false },
        { id: 2, title: "B", isFolder: false },
      ]),
    ).toBe("Delete files?")
  })
})
