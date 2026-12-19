/**
 * @fileoverview Pins the URL round trip behind "click a file in any sidebar,
 * get that file in Debate Editor": the href the docs sidebar routes to, the
 * selection the editor route resolves back out of it, and the rewrite that
 * keeps the address bar naming whatever is open.
 *
 * The fallback rule is tested from the same function as the deep-link rule on
 * purpose — as two separate React effects they raced, and the first file was
 * opened over the top of the deep-linked one.
 */

import { describe, it, expect } from "vite-plus/test"
import type { PathItem } from "../../../src/lib/reason-docs/doc-path"
import {
  REASON_EDITOR_ROUTE,
  canonicalEditorUrl,
  editorHrefForSelection,
  editorSlugFromPathname,
  isEditorPathname,
  isReasonEditorPathname,
  parseSelectionParams,
  resolveSelection,
  selectionParamsKey,
  urlWithoutParam,
} from "../../../src/lib/reason-docs/route-selection"

/** The reader's own files (12, 34) under a folder, plus a public library. */
const DOCUMENTS: PathItem[] = [
  { id: 12, title: "Scratch pad", parentId: null, isFolder: false },
  { id: 5, title: "Impacts", parentId: null, isFolder: true },
  { id: 34, title: "Warming 1AC.docx", parentId: 5, isFolder: false },
]
const TOPICS: PathItem[] = [
  { id: 7, title: "Topic Starter", parentId: null, isFolder: false },
  { id: 1, title: "Neg", parentId: null, isFolder: true },
  { id: 2, title: "CP", parentId: 1, isFolder: true },
  { id: 9, title: "ACA Expansion CP CNDI 2026", parentId: 2, isFolder: false },
]

/** Defaults for a cold load with nothing open yet. */
function input(overrides: Partial<Parameters<typeof resolveSelection>[0]> = {}) {
  return {
    doc: null,
    topic: null,
    documents: DOCUMENTS,
    topics: TOPICS,
    applyParams: true,
    hasSelection: false,
    ...overrides,
  }
}

/** Reads a href back the way the editor route does. */
function parseHref(href: string) {
  const url = new URL(href, "https://debate-ai.com")
  return parseSelectionParams(url.searchParams)
}

describe("editorHrefForSelection", () => {
  it("names the file rather than its row id", () => {
    expect(editorHrefForSelection({ kind: "document", id: 34 }, DOCUMENTS)).toBe(
      `${REASON_EDITOR_ROUTE}?doc=impacts/warming-1ac`,
    )
    expect(editorHrefForSelection({ kind: "topic", id: 7 }, TOPICS)).toBe("/vcx27/topic-starter")
  })

  it("puts a topic starter under the topic code the reader is browsing", () => {
    expect(editorHrefForSelection({ kind: "topic", id: 9 }, TOPICS, "lda27")).toBe(
      "/lda27/neg/cp/aca-expansion-cp-cndi-2026",
    )
  })

  it("round-trips a topic starter's /<topic code> address", () => {
    const href = editorHrefForSelection({ kind: "topic", id: 9 }, TOPICS)
    expect(href).toBe("/vcx27/neg/cp/aca-expansion-cp-cndi-2026")
    const params = parseSelectionParams(new URLSearchParams(), href)
    expect(params).toEqual({ doc: null, topic: "neg/cp/aca-expansion-cp-cndi-2026", topicCode: "vcx27" })
    expect(resolveSelection(input(params))).toEqual({ kind: "topic", id: 9 })
  })

  it("puts one of the reader's own files at /<username>/<path> once the username is known", () => {
    const href = editorHrefForSelection({ kind: "document", id: 34 }, DOCUMENTS, null, "alexgul")
    expect(href).toBe("/alexgul/impacts/warming-1ac")
    const params = parseSelectionParams(new URLSearchParams(), href)
    expect(params).toMatchObject({ doc: "impacts/warming-1ac", topic: null })
    expect(resolveSelection(input(params))).toEqual({ kind: "document", id: 34 })
    // No path yet: the id link still works, so it stays on `?doc=`.
    expect(editorHrefForSelection({ kind: "document", id: 34 }, [], null, "alexgul")).toBe(`${REASON_EDITOR_ROUTE}?doc=34`)
  })

  it("falls back to the id when the file's tree isn't in hand", () => {
    // A just-uploaded row whose state update hasn't landed yet still gets a
    // working link, just not a readable one.
    expect(editorHrefForSelection({ kind: "document", id: 34 })).toBe(`${REASON_EDITOR_ROUTE}?doc=34`)
  })

  it("round-trips through the parser the editor route reads with", () => {
    const href = editorHrefForSelection({ kind: "document", id: 34 }, DOCUMENTS)
    const params = parseSelectionParams(new URL(href, "https://debate-ai.com").searchParams)
    expect(params).toEqual({ doc: "impacts/warming-1ac", topic: null, topicCode: null })
    expect(resolveSelection(input(params))).toEqual({ kind: "document", id: 34 })
  })

  it("round-trips the id form the same way", () => {
    const params = parseHref(editorHrefForSelection({ kind: "document", id: 34 }))
    expect(resolveSelection(input(params))).toEqual({ kind: "document", id: 34 })
  })
})

describe("editorSlugFromPathname", () => {
  it("reads the name out of an editor path", () => {
    expect(editorSlugFromPathname("/reason-editor/cp-answer-to-states")).toBe("cp-answer-to-states")
    expect(editorSlugFromPathname("/reason-editor/cp-answer-to-states/")).toBe("cp-answer-to-states")
  })

  it("reads no name off the bare route or another page", () => {
    for (const path of ["/reason-editor", "/reason-editor/", "/research/cards", "/doc/x", "", null]) {
      expect(editorSlugFromPathname(path)).toBeNull()
    }
  })
})

describe("isReasonEditorPathname", () => {
  it("covers /reason-editor and named files under it only", () => {
    expect(isReasonEditorPathname("/reason-editor")).toBe(true)
    expect(isReasonEditorPathname("/reason-editor/impact-turns")).toBe(true)
    expect(isReasonEditorPathname("/reason-editor/?doc=1")).toBe(true)
    expect(isReasonEditorPathname("/reason-editor-other")).toBe(false)
    expect(isReasonEditorPathname("/vcx27")).toBe(false)
    expect(isReasonEditorPathname("/alexgul/aff")).toBe(false)
    expect(isReasonEditorPathname("/research/cards")).toBe(false)
  })
})

describe("isEditorPathname", () => {
  it("covers the route and the named files under it, and nothing else", () => {
    expect(isEditorPathname("/reason-editor")).toBe(true)
    expect(isEditorPathname("/reason-editor/impact-turns")).toBe(true)
    expect(isEditorPathname("/reason-editor-other")).toBe(false)
    expect(isEditorPathname("/research/cards")).toBe(false)
  })

  it("covers a topic starter's /<topic code> address, and the old /docs one, but not the help docs", () => {
    expect(isEditorPathname("/vcx27")).toBe(true)
    expect(isEditorPathname("/vcx27/neg/cp/aca-expansion-cp-cndi-2026")).toBe(true)
    expect(isEditorPathname("/ldb27/aff")).toBe(true)
    expect(isEditorPathname("/docs/vcx27")).toBe(true)
    expect(isEditorPathname("/docs/vcx27/neg/cp/aca-expansion-cp-cndi-2026")).toBe(true)
    expect(isEditorPathname("/docs/ldb27/aff")).toBe(true)
    expect(isEditorPathname("/docs")).toBe(false)
    expect(isEditorPathname("/docs/features/drill-sets")).toBe(false)
    expect(isEditorPathname("/docs/vcx2027")).toBe(false)
  })

  it("covers a personal file's /<username>/<path> address", () => {
    expect(isEditorPathname("/alexgul/aff/k-aff-answers")).toBe(true)
    expect(isEditorPathname("/alexgul/k-aff-answers")).toBe(true)
    expect(isEditorPathname("/alexgul/aff/impacts/warming-1ac")).toBe(true)
    expect(isEditorPathname("/alexgul")).toBe(false)
    expect(isEditorPathname("/settings/preferences")).toBe(false)
  })
})

describe("parseSelectionParams", () => {
  it("reads a name off either parameter and treats blank as absent", () => {
    const read = (query: string) =>
      parseSelectionParams(new URL(`https://x/?${query}`).searchParams)
    expect(read("doc=impacts/warming-1ac")).toMatchObject({ doc: "impacts/warming-1ac", topic: null })
    expect(read("topic=core")).toMatchObject({ doc: null, topic: "core" })
    expect(read("doc=%20%20")).toMatchObject({ doc: null, topic: null })
    expect(read("")).toEqual({ doc: null, topic: null, topicCode: null })
  })

  it("reads a personal file's path off the address bar", () => {
    const read = (path: string) => parseSelectionParams(new URLSearchParams(), path)
    expect(read("/alexgul/aff/k-aff-answers")).toMatchObject({
      doc: "aff/k-aff-answers",
      topic: null,
      topicCode: null,
    })
    expect(read("/alexgul/k-aff-answers")).toMatchObject({ doc: "k-aff-answers", topic: null, topicCode: null })
    expect(read("/alexgul")).toMatchObject({ doc: null, topic: null, topicCode: null })
  })
})

describe("resolveSelection", () => {
  it("opens the document the URL names", () => {
    expect(resolveSelection(input({ doc: "impacts/warming-1ac" }))).toEqual({ kind: "document", id: 34 })
  })

  it("opens with no file on a bare /<topic code> (Topic Starters entry)", () => {
    // Auto-picking the first starter raced lean by-path loads into a reload loop.
    expect(resolveSelection(input({ topicCode: "lda27" }))).toBeNull()
    expect(resolveSelection(input({ topicCode: "vcx27" }))).toBeNull()
  })

  it("opens the topic starter the URL names", () => {
    expect(resolveSelection(input({ topic: "topic-starter" }))).toEqual({ kind: "topic", id: 7 })
  })

  it("still opens a document a pre-path link addresses by id", () => {
    expect(resolveSelection(input({ doc: "34" }))).toEqual({ kind: "document", id: 34 })
  })

  it("prefers the URL's file over the first-file fallback", () => {
    // The bug this whole module exists for: 12 is first, 34 was clicked.
    expect(resolveSelection(input({ doc: "warming-1ac" }))).not.toEqual({ kind: "document", id: 12 })
  })

  it("prefers the URL's file even when something is already open", () => {
    expect(resolveSelection(input({ doc: "warming-1ac", hasSelection: true }))).toEqual({
      kind: "document",
      id: 34,
    })
  })

  it("reads a ?doc= name against the public library when the reader has no such file", () => {
    // A shared link names a file, not a table — the same URL has to work for
    // the person who owns it and the person who only has the public copy.
    expect(resolveSelection(input({ doc: "topic-starter" }))).toEqual({ kind: "topic", id: 7 })
  })

  it("falls back to the first file when the URL names nothing", () => {
    expect(resolveSelection(input())).toEqual({ kind: "document", id: 12 })
  })

  it("asks the server for a name nothing loaded here matches", () => {
    // The public catalogue is capped and a signed-out reader has no documents
    // at all, so an unknown name is a lookup, not a miss.
    expect(resolveSelection(input({ doc: "shared/deterrence-block" }))).toEqual({
      kind: "lookup",
      ref: "shared/deterrence-block",
    })
  })

  it("falls back to the first file once that lookup has come back empty", () => {
    expect(resolveSelection(input({ doc: "gone", allowLookup: false }))).toEqual({
      kind: "document",
      id: 12,
    })
  })

  it("never opens a folder as a document", () => {
    // Folders are in the list so nested paths resolve; the fallback skips them.
    const foldersFirst = [DOCUMENTS[1]!, DOCUMENTS[2]!]
    expect(resolveSelection(input({ documents: foldersFirst }))).toEqual({ kind: "document", id: 34 })
  })

  it("leaves an open document alone once the URL has been applied", () => {
    // The reader picked something else from the sidebar; the stale name in
    // the URL must not drag them back to it.
    expect(
      resolveSelection(input({ doc: "scratch-pad", applyParams: false, hasSelection: true })),
    ).toBeNull()
  })

  it("still opens something when the URL has been applied and nothing is open", () => {
    expect(resolveSelection(input({ applyParams: false }))).toEqual({ kind: "document", id: 12 })
  })

  it("opens nothing at all when the reader has no documents", () => {
    expect(resolveSelection(input({ documents: [], allowLookup: false }))).toBeNull()
  })

  it("reads a topic name ahead of a document name when a URL carries both", () => {
    expect(resolveSelection(input({ doc: "scratch-pad", topic: "topic-starter" }))).toEqual({
      kind: "topic",
      id: 7,
    })
  })
})

describe("selectionParamsKey", () => {
  it("matches URLs that name the same file and separates ones that don't", () => {
    expect(selectionParamsKey({ doc: "a", topic: null })).toBe(selectionParamsKey({ doc: "a", topic: null }))
    expect(selectionParamsKey({ doc: "a", topic: null })).not.toBe(selectionParamsKey({ doc: "b", topic: null }))
    // Separate namespaces: doc "a" is not topic "a".
    expect(selectionParamsKey({ doc: "a", topic: null })).not.toBe(selectionParamsKey({ doc: null, topic: "a" }))
    expect(selectionParamsKey({ doc: null, topic: null })).not.toBe(selectionParamsKey({ doc: "a", topic: null }))
  })
})

describe("urlWithoutParam", () => {
  const loc = (search: string, hash = "") => ({ pathname: "/reason-editor", search, hash })

  it("drops the named parameter while keeping the others", () => {
    expect(urlWithoutParam("share", loc("?doc=impacts/warming-1ac&share=abc"))).toBe(
      "/reason-editor?doc=impacts%2Fwarming-1ac",
    )
  })

  it("keeps the hash", () => {
    expect(urlWithoutParam("share", loc("?share=abc", "#top"))).toBe("/reason-editor#top")
  })

  it("drops the trailing '?' once the last parameter is removed", () => {
    expect(urlWithoutParam("share", loc("?share=abc"))).toBe("/reason-editor")
  })

  it("returns null when the parameter isn't there to drop", () => {
    expect(urlWithoutParam("share", loc("?doc=impacts/warming-1ac"))).toBeNull()
    expect(urlWithoutParam("share", loc(""))).toBeNull()
  })
})

describe("canonicalEditorUrl", () => {
  const catalog = { documents: DOCUMENTS, topics: TOPICS }
  const loc = (search: string, pathname = REASON_EDITOR_ROUTE) => ({ pathname, search, hash: "" })

  it("rewrites an id-addressed URL to the file's name", () => {
    expect(canonicalEditorUrl({ kind: "document", id: 34 }, catalog, loc("?doc=34"))).toBe(
      `${REASON_EDITOR_ROUTE}?doc=impacts/warming-1ac`,
    )
  })

  it("names a topic selection against the public tree", () => {
    expect(canonicalEditorUrl({ kind: "topic", id: 7 }, catalog, loc("?topic=7"))).toBe("/vcx27/topic-starter")
  })

  it("moves an old ?topic= link onto its /<topic code> address, keeping other parameters", () => {
    expect(
      canonicalEditorUrl({ kind: "topic", id: 9 }, catalog, loc("?topic=neg/cp/aca-expansion-cp-cndi-2026&share=abc")),
    ).toBe("/vcx27/neg/cp/aca-expansion-cp-cndi-2026?share=abc")
  })

  it("moves an old /docs/<topic code> address off /docs, keeping its query and hash", () => {
    expect(
      canonicalEditorUrl({ kind: "topic", id: 9 }, catalog, {
        pathname: "/docs/pfa27/neg/cp/aca-expansion-cp-cndi-2026",
        search: "?share=abc",
        hash: "#card-3",
      }),
    ).toBe("/pfa27/neg/cp/aca-expansion-cp-cndi-2026?share=abc#card-3")
  })

  it("keeps the topic code the address is already under", () => {
    expect(canonicalEditorUrl({ kind: "topic", id: 9 }, catalog, loc("", "/pfa27"))).toBe(
      "/pfa27/neg/cp/aca-expansion-cp-cndi-2026",
    )
    expect(
      canonicalEditorUrl({ kind: "topic", id: 9 }, catalog, loc("", "/pfa27/neg/cp/aca-expansion-cp-cndi-2026")),
    ).toBeNull()
  })

  it("keeps every other query parameter", () => {
    expect(canonicalEditorUrl({ kind: "document", id: 34 }, catalog, loc("?doc=34&share=abc"))).toBe(
      `${REASON_EDITOR_ROUTE}?doc=impacts/warming-1ac&share=abc`,
    )
  })

  it("returns null once the URL already names the file", () => {
    expect(canonicalEditorUrl({ kind: "document", id: 34 }, catalog, loc("?doc=impacts/warming-1ac"))).toBeNull()
  })

  it("keeps a personal file address naming the open document instead of rewriting it", () => {
    const loc = (pathname: string) => ({ pathname, search: "", hash: "" })
    expect(canonicalEditorUrl({ kind: "document", id: 34 }, catalog, loc("/alexgul/impacts/warming-1ac"))).toBeNull()
    // Named by its bare slug, and someone else's link: both stay as they are.
    expect(
      canonicalEditorUrl({ kind: "document", id: 34 }, { ...catalog, username: "sam" }, loc("/alexgul/warming-1ac")),
    ).toBeNull()
  })

  it("moves an old ?doc= link onto the reader's /<username>/<path> address", () => {
    const withUser = { ...catalog, username: "alexgul" }
    expect(canonicalEditorUrl({ kind: "document", id: 34 }, withUser, loc("?doc=34&share=abc"))).toBe(
      "/alexgul/impacts/warming-1ac?share=abc",
    )
    expect(canonicalEditorUrl({ kind: "document", id: 34 }, withUser, loc("?doc=k-aff-answers"))).toBe(
      "/alexgul/impacts/warming-1ac",
    )
    expect(
      canonicalEditorUrl({ kind: "document", id: 34 }, withUser, loc("", `${REASON_EDITOR_ROUTE}/warming-1ac`)),
    ).toBe("/alexgul/impacts/warming-1ac")
  })

  it("uses the reader's own username after switching away from someone else's link", () => {
    const withUser = { ...catalog, username: "sam" }
    const loc = (pathname: string) => ({ pathname, search: "", hash: "" })
    expect(canonicalEditorUrl({ kind: "document", id: 34 }, withUser, loc("/alexgul/other-file"))).toBe(
      "/sam/impacts/warming-1ac",
    )
  })

  it("does nothing off the editor route", () => {
    expect(canonicalEditorUrl({ kind: "document", id: 34 }, catalog, loc("?doc=34", "/research/cards"))).toBeNull()
  })

  it("returns null without a selection", () => {
    expect(canonicalEditorUrl(null, catalog, loc(""))).toBeNull()
  })
})
