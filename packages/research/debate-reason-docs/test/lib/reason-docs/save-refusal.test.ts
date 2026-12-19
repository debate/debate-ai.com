import { describe, expect, it } from "vite-plus/test"

import {
  goneDocumentIds,
  goneOnOpenMessage,
  isGoneDocument,
  isRefusedMove,
  openFailedMessage,
  saveRefusalMessage,
  unsavedCopies,
  unsavedCopyLabel,
} from "../../../src/lib/reason-docs/save-refusal"

describe("save refusal", () => {
  it("treats a dropped parentId as a move to undo, null included", () => {
    expect(isRefusedMove({ id: 1, patch: { parentId: null }, status: 400 })).toBe(true)
    expect(isRefusedMove({ id: 1, patch: { content: "x" }, status: 400 })).toBe(false)
  })

  it("explains a refused move with the server's reason", () => {
    expect(saveRefusalMessage({ id: 1, patch: { parentId: 2 }, status: 400, error: "That folder no longer exists" })).toBe(
      "That move wasn't saved: That folder no longer exists. The file is back where it was.",
    )
    expect(saveRefusalMessage({ id: 1, patch: { parentId: 2 }, status: 400 })).toBe(
      "That move wasn't saved, so the file is back where it was.",
    )
  })

  it("explains a foreign file and any other refusal", () => {
    expect(saveRefusalMessage({ id: 1, patch: { title: "x" }, status: 403 })).toBe(
      "A change wasn't saved because the file isn't yours.",
    )
    expect(saveRefusalMessage({ id: 1, patch: { title: 5 as unknown as string }, status: 400, error: "\"title\" must be a string." })).toBe(
      "A change wasn't saved: \"title\" must be a string.",
    )
    expect(saveRefusalMessage({ id: 1, patch: { content: "x" }, status: 400 })).toBe(
      "A change wasn't saved because the server refused it.",
    )
  })

  it("treats a 404 as a gone file, even on a move", () => {
    expect(isGoneDocument({ id: 1, patch: { content: "x" }, status: 404 })).toBe(true)
    expect(isGoneDocument({ id: 1, patch: { parentId: 2 }, status: 404 })).toBe(true)
    expect(isGoneDocument({ id: 1, patch: { parentId: 2 }, status: 400 })).toBe(false)
    expect(isGoneDocument({ id: 1, patch: { title: "x" }, status: 403 })).toBe(false)
  })

  it("names a gone file when its title is known, and says the change is lost", () => {
    expect(saveRefusalMessage({ id: 1, patch: { content: "x" }, status: 404 }, "  Case  ")).toBe(
      "\u201cCase\u201d was deleted elsewhere, so it was removed from your files. Its last change wasn't saved.",
    )
    expect(saveRefusalMessage({ id: 1, patch: { parentId: 2 }, status: 404, error: "Document not found" })).toBe(
      "A file was deleted elsewhere, so it was removed from your files. Its last change wasn't saved.",
    )
    expect(saveRefusalMessage({ id: 1, patch: { content: "x" }, status: 404 }, "   ")).toMatch(/^A file was deleted/)
  })

  it("lists a gone file and everything filed under it, once each", () => {
    const docs = [
      { id: 1, parentId: null },
      { id: 2, parentId: 1 },
      { id: 3, parentId: 2 },
      { id: 4, parentId: null },
      { id: 5, parentId: 1 },
    ]
    expect(goneDocumentIds(docs, 1)).toEqual([1, 2, 5, 3])
    expect(goneDocumentIds(docs, 4)).toEqual([4])
    // Not in the tree at all: just itself.
    expect(goneDocumentIds(docs, 99)).toEqual([99])
    // A cycle already in the data doesn't loop.
    expect(goneDocumentIds([{ id: 1, parentId: 2 }, { id: 2, parentId: 1 }], 1)).toEqual([1, 2])
  })

  it("names a file that was gone when opened, without claiming a change was lost", () => {
    expect(goneOnOpenMessage("  My case ")).toBe("\u201cMy case\u201d was deleted elsewhere, so it was removed from your files.")
    expect(goneOnOpenMessage("")).toBe("That file was deleted elsewhere, so it was removed from your files.")
    expect(goneOnOpenMessage()).not.toMatch(/wasn't saved/)
  })

  it("says a file that couldn't be read can be tried again", () => {
    expect(openFailedMessage("Brief")).toBe("\u201cBrief\u201d couldn't be opened. Check your connection and try again.")
    expect(openFailedMessage("   ")).toBe("That file couldn't be opened. Check your connection and try again.")
  })

  it("keeps the edited gone files' live HTML, in gone order, skipping folders and unedited or blank files", () => {
    const docs = [
      { id: 2, title: "Folder", isFolder: true },
      { id: 3, title: " Child ", parentId: 2 },
      { id: 4, title: "Untouched", parentId: 2 },
      { id: 5, title: "", parentId: 3 },
      { id: 6, title: "Blank", parentId: 2 },
      { id: 9, title: "Elsewhere" },
    ]
    const live = new Map([
      [2, "<p>folder?</p>"],
      [5, "<p>grandchild</p>"],
      [3, "<p>child</p>"],
      [6, "  "],
      [9, "<p>not gone</p>"],
    ])
    expect(unsavedCopies(docs, [2, 3, 4, 6, 5], live)).toEqual([
      { id: 3, title: "Child", html: "<p>child</p>" },
      { id: 5, title: "Untitled", html: "<p>grandchild</p>" },
    ])
  })

  it("keeps nothing when no gone file was edited here or the id is unknown", () => {
    expect(unsavedCopies([{ id: 1, title: "Case" }], [1], new Map())).toEqual([])
    expect(unsavedCopies([], [1], new Map([[1, "<p>x</p>"]]))).toEqual([])
  })

  it("labels the download for one copy or several", () => {
    expect(unsavedCopyLabel(1)).toBe("Download your unsaved copy")
    expect(unsavedCopyLabel(3)).toBe("Download your 3 unsaved copies")
  })
})
