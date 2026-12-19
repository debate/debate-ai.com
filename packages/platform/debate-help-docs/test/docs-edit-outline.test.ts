/**
 * @fileoverview Outline helpers for docs suggest-edit: HTML ↔ Document tree
 * and FileTree move semantics.
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vite-plus/test"
import {
  htmlToOutlineDocuments,
  moveOutlineDocument,
  outlineDocumentsToHtml,
} from "../lib/docs-edit-outline"

describe("htmlToOutlineDocuments", () => {
  it("keeps a preface and nests headings by level", () => {
    const html =
      "<p>Intro</p><h1>One</h1><p>A</p><h2>Two</h2><p>B</p><h1>Three</h1><p>C</p>"
    const { preface, documents } = htmlToOutlineDocuments(html)
    expect(preface).toBe("<p>Intro</p>")
    expect(documents.map((d) => [d.title, d.parentId])).toEqual([
      ["One", null],
      ["Two", "outline-0"],
      ["Three", null],
    ])
    expect(documents[0]?.content).toContain("<h1>One</h1>")
    expect(documents[0]?.content).toContain("<p>A</p>")
    expect(documents[1]?.content).toContain("<h2>Two</h2>")
    expect(documents[2]?.content).toContain("<h1>Three</h1>")
  })

  it("round-trips through outlineDocumentsToHtml", () => {
    const html = "<p>Top</p><h2>Alpha</h2><p>1</p><h2>Beta</h2><p>2</p>"
    const parsed = htmlToOutlineDocuments(html)
    expect(outlineDocumentsToHtml(parsed.preface, parsed.documents)).toBe(html)
  })
})

describe("moveOutlineDocument", () => {
  it("reorders siblings before/after a target", () => {
    const docs = [
      { id: "a", title: "A", content: "<h1>A</h1>", parentId: null },
      { id: "b", title: "B", content: "<h1>B</h1>", parentId: null },
      { id: "c", title: "C", content: "<h1>C</h1>", parentId: null },
    ]
    const next = moveOutlineDocument(docs, "c", "a", "before")
    expect(next.map((d) => d.id)).toEqual(["c", "a", "b"])
  })

  it("nests a node as a child of the target", () => {
    const docs = [
      { id: "a", title: "A", content: "<h1>A</h1>", parentId: null },
      { id: "b", title: "B", content: "<h2>B</h2>", parentId: null },
    ]
    const next = moveOutlineDocument(docs, "b", "a", "child")
    expect(next.find((d) => d.id === "b")?.parentId).toBe("a")
  })

  it("refuses dropping a parent onto its descendant", () => {
    const docs = [
      { id: "a", title: "A", content: "<h1>A</h1>", parentId: null },
      { id: "b", title: "B", content: "<h2>B</h2>", parentId: "a" },
    ]
    expect(moveOutlineDocument(docs, "a", "b", "child")).toEqual(docs)
  })
})
