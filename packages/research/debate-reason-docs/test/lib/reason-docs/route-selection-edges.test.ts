import { describe, expect, it } from "vite-plus/test"
import type { PathItem } from "../../../src/lib/reason-docs/doc-path"
import {
  canonicalEditorUrl,
  editorSlugFromPathname,
  isEditorPathname,
  paramForKind,
  resolveSelection,
  topicCodeFromPathname,
} from "../../../src/lib/reason-docs/route-selection"

const DOCUMENTS: PathItem[] = [
  { id: 5, title: "Impacts", parentId: null, isFolder: true },
  { id: 34, title: "Warming 1AC.docx", parentId: 5, isFolder: false },
]
const TOPICS: PathItem[] = [
  { id: 1, title: "Neg", parentId: null, isFolder: true },
  { id: 9, title: "ACA Expansion CP", parentId: 1, isFolder: false },
]

const base = { doc: null, topic: null, documents: DOCUMENTS, topics: TOPICS, applyParams: true, hasSelection: false }

describe("paramForKind", () => {
  it("maps documents to ?doc= and topic starters to ?topic=", () => {
    expect(paramForKind("document")).toBe("doc")
    expect(paramForKind("topic")).toBe("topic")
  })
})

describe("pathname helpers", () => {
  it("reads empty pathnames as not the editor and having no topic or slug", () => {
    for (const empty of [null, undefined, ""]) {
      expect(isEditorPathname(empty)).toBe(false)
      expect(editorSlugFromPathname(empty)).toBeNull()
      expect(topicCodeFromPathname(empty)).toBeNull()
    }
  })

  it("ignores a query, a hash and trailing slashes when recognising the editor", () => {
    expect(isEditorPathname("/reason-editor/?doc=1")).toBe(true)
    expect(isEditorPathname("/reason-editor/warming#top")).toBe(true)
    expect(isEditorPathname("/pricing")).toBe(false)
  })

  it("reads the slug under /reason-editor and the code under a topic address", () => {
    expect(editorSlugFromPathname("/reason-editor/warming-1ac/?x=1")).toBe("warming-1ac")
    expect(editorSlugFromPathname("/reason-editor/")).toBeNull()
    expect(editorSlugFromPathname("/reason-editor")).toBeNull()
    expect(editorSlugFromPathname("/other/page")).toBeNull()
    expect(topicCodeFromPathname("/vcx27/neg/aca")).toBe("vcx27")
    expect(topicCodeFromPathname("/reason-editor")).toBeNull()
  })
})

describe("resolveSelection topic-code address", () => {
  it("opens with no file for a bare topic address", () => {
    expect(resolveSelection({ ...base, topicCode: "vcx27", allowLookup: false })).toBeNull()
  })

  it("still opens with no file when the topic has no starters loaded", () => {
    // Must not fall through to the reader's first personal file on `/vcx27`.
    expect(resolveSelection({ ...base, topicCode: "vcx27", topics: [TOPICS[0]] })).toBeNull()
  })

  it("does not take the bare-topic empty rule when the URL also names a file", () => {
    expect(resolveSelection({ ...base, topicCode: "vcx27", doc: "missing", allowLookup: false })).toEqual({ kind: "document", id: 34 })
  })

  it("asks the server about a name it cannot place, and falls through once that was tried", () => {
    expect(resolveSelection({ ...base, topic: "nope" })).toEqual({ kind: "lookup", ref: "nope" })
    expect(resolveSelection({ ...base, topic: "nope", allowLookup: false, hasSelection: true })).toBeNull()
  })

  it("leaves an open file alone when the URL names nothing", () => {
    expect(resolveSelection({ ...base, hasSelection: true })).toBeNull()
    expect(resolveSelection({ ...base, documents: [DOCUMENTS[0]] })).toBeNull()
  })

  it("prefers a topic match over a document match, and finds a public file named by ?doc=", () => {
    expect(resolveSelection({ ...base, topic: "neg/aca-expansion-cp" })).toEqual({ kind: "topic", id: 9 })
    expect(resolveSelection({ ...base, doc: "neg/aca-expansion-cp" })).toEqual({ kind: "topic", id: 9 })
  })
})

describe("canonicalEditorUrl for personal addresses", () => {
  const catalog = { documents: DOCUMENTS, topics: TOPICS, username: "sam" }

  it("keeps a personal address that names the open file and carries no doc parameter", () => {
    expect(
      canonicalEditorUrl({ kind: "document", id: 34 }, catalog, { pathname: "/alexgul/impacts/warming-1ac", search: "?share=1", hash: "" }),
    ).toBeNull()
  })

  it("drops a leftover ?doc= from a personal address while keeping its owner", () => {
    expect(
      canonicalEditorUrl({ kind: "document", id: 34 }, catalog, { pathname: "/alexgul/impacts/warming-1ac", search: "?doc=34&share=1", hash: "#c" }),
    ).toBe("/alexgul/impacts/warming-1ac?share=1#c")
  })

  it("falls back to ?doc=<path> without a valid username and encodes each segment", () => {
    const docs: PathItem[] = [
      { id: 5, title: "A B", parentId: null, isFolder: true },
      { id: 6, title: "C", parentId: 5, isFolder: false },
    ]
    expect(
      canonicalEditorUrl({ kind: "document", id: 6 }, { documents: docs, topics: [], username: "Not Valid!" }, { pathname: "/reason-editor", search: "?doc=6&x=1", hash: "" }),
    ).toBe("/reason-editor?doc=a-b/c&x=1")
  })

  it("returns null when the selection is not in its tree", () => {
    expect(canonicalEditorUrl({ kind: "document", id: 999 }, catalog, { pathname: "/reason-editor", search: "", hash: "" })).toBeNull()
  })
})
