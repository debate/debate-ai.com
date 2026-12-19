import { describe, expect, it } from "vite-plus/test"

import type { LocalEntry, LocalFolderInfo } from "../../../src/lib/local-folders/bridge"
import {
  EMPTY_TREE,
  ROOT_PATH,
  dirKey,
  expandedDirs,
  expandedPaths,
  fileKind,
  flattenTree,
  formatBytes,
  joinPath,
  localTreeReducer,
  parentPath,
  rowTooltip,
  sortEntries,
  type LocalTreeAction,
  type LocalTreeState,
} from "../../../src/lib/local-folders/tree"

const folder = (id: string, name = id, available = true): LocalFolderInfo => ({ id, name, path: `/disk/${name}`, available })
const entry = (name: string, extra: Partial<LocalEntry> = {}): LocalEntry => ({
  name,
  isDir: false,
  isSymlink: false,
  blocked: false,
  size: 10,
  modifiedMs: null,
  ...extra,
})
const dir = (name: string, extra: Partial<LocalEntry> = {}) => entry(name, { isDir: true, size: 0, ...extra })

const run = (actions: LocalTreeAction[], from: LocalTreeState = EMPTY_TREE) => actions.reduce(localTreeReducer, from)
const loaded = (id: string, path: string, entries: LocalEntry[], truncated = false): LocalTreeAction => ({
  type: "loaded",
  id,
  path,
  listing: { entries, truncated },
})

describe("paths", () => {
  it("joins and splits relative paths", () => {
    expect(joinPath("", "a")).toBe("a")
    expect(joinPath("a/b", "c")).toBe("a/b/c")
    expect(parentPath("a/b/c")).toBe("a/b")
    expect(parentPath("a")).toBe(ROOT_PATH)
    expect(dirKey("id", "a/b")).toBe("id:a/b")
  })
})

describe("sortEntries", () => {
  it("puts folders first and orders names naturally without regard to case", () => {
    const sorted = sortEntries([entry("file10.txt"), entry("File2.txt"), dir("zeta"), dir("Alpha")])
    expect(sorted.map((e) => e.name)).toEqual(["Alpha", "zeta", "File2.txt", "file10.txt"])
  })

  it("does not change its input", () => {
    const input = [entry("b"), entry("a")]
    sortEntries(input)
    expect(input.map((e) => e.name)).toEqual(["b", "a"])
  })
})

describe("localTreeReducer", () => {
  it("opens a folder the first time it appears, and keeps the user's choice after", () => {
    let state = run([{ type: "roots", roots: [folder("a"), folder("b")] }])
    expect([...state.expanded].sort()).toEqual(["a:", "b:"])
    state = run([{ type: "toggle", id: "a", path: ROOT_PATH }], state)
    expect([...state.expanded]).toEqual(["b:"])
    state = run([{ type: "roots", roots: [folder("a"), folder("b")] }], state)
    expect([...state.expanded]).toEqual(["b:"])
  })

  it("forgets what it knew about a folder that is no longer listed", () => {
    let state = run([
      { type: "roots", roots: [folder("a"), folder("b")] },
      loaded("a", "", [entry("x")]),
      loaded("b", "", [entry("y")]),
    ])
    state = run([{ type: "roots", roots: [folder("b")] }], state)
    expect(Object.keys(state.dirs)).toEqual(["b:"])
    expect([...state.expanded]).toEqual(["b:"])
  })

  it("adds a folder open, and updates one already there instead of duplicating it", () => {
    let state = run([{ type: "root-added", root: folder("a", "old") }])
    expect(state.expanded.has("a:")).toBe(true)
    state = run([{ type: "root-added", root: folder("a", "new") }], state)
    expect(state.roots).toEqual([folder("a", "new")])
  })

  it("removes a folder along with its open directories and listings", () => {
    const state = run([
      { type: "root-added", root: folder("a") },
      { type: "root-added", root: folder("b") },
      loaded("a", "", [dir("sub")]),
      { type: "toggle", id: "a", path: "sub" },
      loaded("a", "sub", []),
      loaded("b", "", []),
      { type: "root-removed", id: "a" },
    ])
    expect(state.roots.map((r) => r.id)).toEqual(["b"])
    expect(Object.keys(state.dirs)).toEqual(["b:"])
    expect([...state.expanded]).toEqual(["b:"])
  })

  it("shows a spinner on a first load but keeps a listing while it refreshes", () => {
    let state = run([{ type: "loading", id: "a", path: "" }])
    expect(state.dirs["a:"]?.status).toBe("loading")
    state = run([loaded("a", "", [entry("x")]), { type: "loading", id: "a", path: "" }], state)
    expect(state.dirs["a:"]?.status).toBe("ready")
    expect(state.dirs["a:"]?.entries).toHaveLength(1)
  })

  it("sorts a listing as it arrives and records a failure", () => {
    let state = run([loaded("a", "", [entry("b"), dir("z"), entry("a")], true)])
    expect(state.dirs["a:"]?.entries.map((e) => e.name)).toEqual(["z", "a", "b"])
    expect(state.dirs["a:"]?.truncated).toBe(true)
    state = run([{ type: "failed", id: "a", path: "", error: "nope" }], state)
    expect(state.dirs["a:"]).toMatchObject({ status: "error", error: "nope", entries: [] })
  })

  it("collapses everything", () => {
    const state = run([{ type: "root-added", root: folder("a") }, { type: "collapse-all" }])
    expect(state.expanded.size).toBe(0)
  })

  it("reports the open directories, per folder and overall", () => {
    const state = run([
      { type: "root-added", root: folder("a") },
      { type: "root-added", root: folder("b") },
      { type: "toggle", id: "a", path: "x/y" },
    ])
    expect(expandedPaths(state, "a").sort()).toEqual(["", "x/y"])
    expect(expandedPaths(state, "b")).toEqual([""])
    expect(expandedDirs(state)).toHaveLength(3)
    expect(expandedDirs(state)).toContainEqual({ id: "a", path: "x/y" })
  })
})

describe("flattenTree", () => {
  const kinds = (state: LocalTreeState) => flattenTree(state).map((row) => `${row.kind}:${row.depth}:${row.name}`)

  it("is empty with no folders", () => {
    expect(flattenTree(EMPTY_TREE)).toEqual([])
  })

  it("shows loading under an open folder until its listing arrives", () => {
    const state = run([{ type: "root-added", root: folder("a", "Cases") }])
    expect(kinds(state)).toEqual(["root:0:Cases", "status:1:Loading…"])
  })

  it("nests open directories and leaves closed ones collapsed", () => {
    const state = run([
      { type: "root-added", root: folder("a", "Cases") },
      loaded("a", "", [entry("notes.txt"), dir("aff"), dir("neg")]),
      { type: "toggle", id: "a", path: "aff" },
      loaded("a", "aff", [entry("1ac.docx")]),
    ])
    expect(kinds(state)).toEqual([
      "root:0:Cases",
      "dir:1:aff",
      "file:2:1ac.docx",
      "dir:1:neg",
      "file:1:notes.txt",
    ])
    const rows = flattenTree(state)
    expect(rows.find((r) => r.name === "1ac.docx")).toMatchObject({ id: "a", path: "aff/1ac.docx" })
    expect(rows.find((r) => r.name === "aff")).toMatchObject({ open: true })
    expect(rows.find((r) => r.name === "neg")).toMatchObject({ open: false })
  })

  it("collapses a folder to a single row", () => {
    const state = run([
      { type: "root-added", root: folder("a", "Cases") },
      loaded("a", "", [entry("x")]),
      { type: "toggle", id: "a", path: ROOT_PATH },
    ])
    expect(kinds(state)).toEqual(["root:0:Cases"])
  })

  it("explains an empty folder, a failed one and a cut-off listing", () => {
    const empty = run([{ type: "root-added", root: folder("a", "A") }, loaded("a", "", [])])
    expect(flattenTree(empty)[1]).toMatchObject({ kind: "status", status: "empty" })

    const failed = run([{ type: "root-added", root: folder("a", "A") }, { type: "failed", id: "a", path: "", error: "denied" }])
    expect(flattenTree(failed)[1]).toMatchObject({ kind: "status", status: "error", name: "denied" })

    const cut = run([{ type: "root-added", root: folder("a", "A") }, loaded("a", "", [entry("x")], true)])
    expect(flattenTree(cut).at(-1)).toMatchObject({ kind: "status", status: "truncated" })
  })

  it("flags a folder whose drive is missing and does not try to list it", () => {
    const state = run([{ type: "root-added", root: folder("a", "USB", false) }])
    expect(flattenTree(state)[0]).toMatchObject({ kind: "root", open: false })
    expect(flattenTree(state)[1]).toMatchObject({ kind: "status", status: "unavailable" })
  })

  it("does not open a symlink that leaves the folder", () => {
    const state = run([
      { type: "root-added", root: folder("a", "A") },
      loaded("a", "", [dir("escape", { isSymlink: true, blocked: true })]),
      { type: "toggle", id: "a", path: "escape" },
    ])
    expect(kinds(state)).toEqual(["root:0:A", "dir:1:escape"])
    expect(flattenTree(state)[1]).toMatchObject({ open: false })
  })

  it("keeps several folders in the order they were added", () => {
    const state = run([
      { type: "root-added", root: folder("b", "Second") },
      { type: "root-added", root: folder("a", "First") },
    ])
    expect(flattenTree(state).filter((r) => r.kind === "root").map((r) => r.name)).toEqual(["Second", "First"])
  })

  it("gives every row a unique key", () => {
    const state = run([
      { type: "root-added", root: folder("a") },
      loaded("a", "", [dir("d"), entry("f")]),
      { type: "toggle", id: "a", path: "d" },
      loaded("a", "d", []),
    ])
    const keys = flattenTree(state).map((r) => r.key)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe("fileKind", () => {
  it.each([
    ["1ac.docx", "document"],
    ["Brief.CMIR", "document"],
    ["a.pdf", "pdf"],
    ["data.csv", "sheet"],
    ["deck.pptx", "slides"],
    ["pic.JPG", "image"],
    ["clip.mp4", "video"],
    ["song.mp3", "audio"],
    ["app.tsx", "code"],
    ["x.zip", "archive"],
    ["notes.md", "text"],
    ["Makefile", "other"],
    [".gitignore", "other"],
    ["weird.unknownext", "other"],
  ])("%s is %s", (name, kind) => {
    expect(fileKind(name)).toBe(kind)
  })
})

describe("formatBytes", () => {
  it.each([
    [0, "0 B"],
    [1023, "1023 B"],
    [1536, "1.5 KB"],
    [10 * 1024, "10 KB"],
    [5 * 1024 * 1024, "5 MB"],
    [3 * 1024 ** 4, "3 TB"],
  ])("%d is %s", (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text)
  })
})

describe("rowTooltip", () => {
  const rows = (state: LocalTreeState) => flattenTree(state)
  it("describes each kind of row", () => {
    const state = run([
      { type: "root-added", root: folder("a", "Cases") },
      loaded("a", "", [dir("sub"), entry("a.txt", { size: 2048, modifiedMs: Date.UTC(2024, 0, 15, 12) }), entry("link", { isSymlink: true, blocked: true })]),
    ])
    const byName = (name: string) => rows(state).find((r) => r.name === name)!
    expect(rowTooltip(byName("Cases"))).toBe("/disk/Cases")
    expect(rowTooltip(byName("sub"))).toBe("sub")
    expect(rowTooltip(byName("a.txt"))).toMatch(/^a\.txt · 2 KB · /)
    expect(rowTooltip(byName("link"))).toContain("outside this folder")
  })
})
