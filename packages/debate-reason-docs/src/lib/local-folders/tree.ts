/**
 * @fileoverview The state and shape of the local-folders tree under
 * "My Personal Documents": which folders the user added, which of their
 * directories are open, what each open directory last listed, and the flat
 * list of rows that becomes.
 *
 * Directories load lazily — a folder's contents are only asked for when it is
 * opened — so a reducer holds the whole picture and the component only maps
 * rows to elements. Everything here is pure and unit tested without the app.
 *
 * @module lib/local-folders/tree
 */

import type { LocalEntry, LocalFolderInfo, LocalListing } from "./bridge"

/** A directory's path relative to its folder; the folder itself is `""`. */
export const ROOT_PATH = ""

/** The key one directory is stored under: its folder's id and its path. */
export function dirKey(id: string, path: string): string {
  return `${id}:${path}`
}

export function joinPath(parent: string, name: string): string {
  return parent ? `${parent}/${name}` : name
}

/** `"a/b/c"` → `"a/b"`, `"a"` → `""`. */
export function parentPath(path: string): string {
  const slash = path.lastIndexOf("/")
  return slash === -1 ? ROOT_PATH : path.slice(0, slash)
}

export interface DirState {
  status: "loading" | "ready" | "error"
  entries: LocalEntry[]
  truncated: boolean
  error?: string
}

export interface LocalTreeState {
  roots: LocalFolderInfo[]
  /** Keys ({@link dirKey}) of the open directories. */
  expanded: ReadonlySet<string>
  dirs: Readonly<Record<string, DirState>>
}

export const EMPTY_TREE: LocalTreeState = { roots: [], expanded: new Set(), dirs: {} }

export type LocalTreeAction =
  | { type: "roots"; roots: LocalFolderInfo[] }
  | { type: "root-added"; root: LocalFolderInfo }
  | { type: "root-removed"; id: string }
  | { type: "toggle"; id: string; path: string }
  | { type: "collapse-all" }
  | { type: "loading"; id: string; path: string }
  | { type: "loaded"; id: string; path: string; listing: LocalListing }
  | { type: "failed"; id: string; path: string; error: string }

function withExpanded(expanded: ReadonlySet<string>, key: string, open: boolean): ReadonlySet<string> {
  if (expanded.has(key) === open) return expanded
  const next = new Set(expanded)
  if (open) next.add(key)
  else next.delete(key)
  return next
}

export function localTreeReducer(state: LocalTreeState, action: LocalTreeAction): LocalTreeState {
  switch (action.type) {
    case "roots": {
      // A folder seen for the first time opens; anything remembered about a
      // folder that is no longer there goes.
      const known = new Set(state.roots.map((root) => root.id))
      const ids = new Set(action.roots.map((root) => root.id))
      const keep = (key: string) => ids.has(key.slice(0, key.indexOf(":")))
      const expanded = new Set([...state.expanded].filter(keep))
      for (const root of action.roots) if (!known.has(root.id)) expanded.add(dirKey(root.id, ROOT_PATH))
      return {
        roots: action.roots,
        expanded,
        dirs: Object.fromEntries(Object.entries(state.dirs).filter(([key]) => keep(key))),
      }
    }
    case "root-added": {
      const roots = state.roots.some((root) => root.id === action.root.id)
        ? state.roots.map((root) => (root.id === action.root.id ? action.root : root))
        : [...state.roots, action.root]
      return { ...state, roots, expanded: withExpanded(state.expanded, dirKey(action.root.id, ROOT_PATH), true) }
    }
    case "root-removed": {
      const prefix = `${action.id}:`
      return {
        roots: state.roots.filter((root) => root.id !== action.id),
        expanded: new Set([...state.expanded].filter((key) => !key.startsWith(prefix))),
        dirs: Object.fromEntries(Object.entries(state.dirs).filter(([key]) => !key.startsWith(prefix))),
      }
    }
    case "toggle": {
      const key = dirKey(action.id, action.path)
      return { ...state, expanded: withExpanded(state.expanded, key, !state.expanded.has(key)) }
    }
    case "collapse-all":
      return { ...state, expanded: new Set() }
    case "loading": {
      const key = dirKey(action.id, action.path)
      const previous = state.dirs[key]
      // A refresh keeps showing what it has; only a first load shows a spinner.
      if (previous?.status === "ready") return state
      return { ...state, dirs: { ...state.dirs, [key]: { status: "loading", entries: [], truncated: false } } }
    }
    case "loaded":
      return {
        ...state,
        dirs: {
          ...state.dirs,
          [dirKey(action.id, action.path)]: {
            status: "ready",
            entries: sortEntries(action.listing.entries),
            truncated: action.listing.truncated,
          },
        },
      }
    case "failed": {
      const key = dirKey(action.id, action.path)
      return {
        ...state,
        dirs: { ...state.dirs, [key]: { status: "error", entries: [], truncated: false, error: action.error } },
      }
    }
  }
}

/** Folders first, then names in natural order (`file2` before `file10`), ignoring case. */
export function sortEntries(entries: readonly LocalEntry[]): LocalEntry[] {
  return [...entries].sort(
    (a, b) =>
      Number(b.isDir) - Number(a.isDir) ||
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) ||
      a.name.localeCompare(b.name),
  )
}

/** The open directories of one folder, as paths relative to it. */
export function expandedPaths(state: LocalTreeState, id: string): string[] {
  const prefix = `${id}:`
  return [...state.expanded].filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length))
}

/** Every open directory, for a refresh when the window regains focus. */
export function expandedDirs(state: LocalTreeState): { id: string; path: string }[] {
  return [...state.expanded].map((key) => {
    const colon = key.indexOf(":")
    return { id: key.slice(0, colon), path: key.slice(colon + 1) }
  })
}

export type LocalRow =
  | {
      kind: "root"
      key: string
      id: string
      path: string
      name: string
      depth: 0
      open: boolean
      folder: LocalFolderInfo
    }
  | {
      kind: "dir"
      key: string
      id: string
      path: string
      name: string
      depth: number
      open: boolean
      entry: LocalEntry
    }
  | {
      kind: "file"
      key: string
      id: string
      path: string
      name: string
      depth: number
      entry: LocalEntry
    }
  | {
      kind: "status"
      key: string
      id: string
      path: string
      name: string
      depth: number
      status: "loading" | "error" | "empty" | "truncated" | "unavailable"
      message?: string
    }

/** The visible rows, top to bottom, for the folders and what is open in them. */
export function flattenTree(state: LocalTreeState): LocalRow[] {
  const rows: LocalRow[] = []

  const status = (
    id: string,
    path: string,
    depth: number,
    kind: "loading" | "error" | "empty" | "truncated" | "unavailable",
    name: string,
    message?: string,
  ) => rows.push({ kind: "status", key: `${dirKey(id, path)}#${kind}`, id, path, depth, status: kind, name, message })

  const walk = (id: string, path: string, depth: number) => {
    const dir = state.dirs[dirKey(id, path)]
    if (!dir || dir.status === "loading") return status(id, path, depth, "loading", "Loading…")
    if (dir.status === "error") return status(id, path, depth, "error", dir.error ?? "Cannot read this folder", dir.error)
    if (dir.entries.length === 0) return status(id, path, depth, "empty", "Empty folder")
    for (const entry of dir.entries) {
      const entryPath = joinPath(path, entry.name)
      const key = dirKey(id, entryPath)
      const open = entry.isDir && !entry.blocked && state.expanded.has(key)
      if (entry.isDir) rows.push({ kind: "dir", key, id, path: entryPath, name: entry.name, depth, open, entry })
      else rows.push({ kind: "file", key, id, path: entryPath, name: entry.name, depth, entry })
      if (open) walk(id, entryPath, depth + 1)
    }
    if (dir.truncated) status(id, path, depth, "truncated", "Showing the first part of a very large folder")
  }

  for (const folder of state.roots) {
    const key = dirKey(folder.id, ROOT_PATH)
    const open = state.expanded.has(key) && folder.available
    rows.push({ kind: "root", key, id: folder.id, path: ROOT_PATH, name: folder.name, depth: 0, open, folder })
    if (!folder.available && state.expanded.has(key)) {
      status(folder.id, ROOT_PATH, 1, "unavailable", "Folder not found — is the drive connected?")
    } else if (open) {
      walk(folder.id, ROOT_PATH, 1)
    }
  }
  return rows
}

export type LocalFileKind = "document" | "pdf" | "sheet" | "slides" | "image" | "audio" | "video" | "code" | "archive" | "text" | "other"

const KIND_BY_EXTENSION: Record<string, LocalFileKind> = {}
for (const [kind, extensions] of Object.entries({
  document: ["docx", "doc", "odt", "rtf", "cmir", "pages"],
  pdf: ["pdf"],
  sheet: ["xlsx", "xls", "csv", "ods", "numbers", "tsv"],
  slides: ["pptx", "ppt", "odp", "key"],
  image: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "heic", "tiff", "ico"],
  audio: ["mp3", "wav", "m4a", "flac", "ogg", "aac"],
  video: ["mp4", "mov", "mkv", "webm", "avi", "m4v"],
  code: ["js", "ts", "tsx", "jsx", "json", "html", "htm", "css", "py", "rs", "go", "java", "c", "cpp", "sh", "yml", "yaml", "xml"],
  archive: ["zip", "tar", "gz", "7z", "rar", "bz2"],
  text: ["txt", "md", "markdown", "log"],
} satisfies Record<string, string[]>)) {
  for (const extension of extensions) KIND_BY_EXTENSION[extension] = kind as LocalFileKind
}

/** What a file is, from its name, to choose its icon. */
export function fileKind(name: string): LocalFileKind {
  const dot = name.lastIndexOf(".")
  if (dot <= 0) return "other"
  return KIND_BY_EXTENSION[name.slice(dot + 1).toLowerCase()] ?? "other"
}

/** `1536` → `"1.5 KB"`. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB", "TB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 10 ? Math.round(value) : Math.round(value * 10) / 10} ${units[unit]}`
}

/** The hover text of a row: a folder's path inside its root, a file's size and date. */
export function rowTooltip(row: LocalRow): string | undefined {
  if (row.kind === "root") return row.folder.path
  if (row.kind === "status") return row.message
  if (row.entry.blocked) return `${row.name} — a link to somewhere outside this folder, so it is not opened`
  if (row.kind === "dir") return row.path
  const parts = [row.name, formatBytes(row.entry.size)]
  if (row.entry.modifiedMs) parts.push(new Date(row.entry.modifiedMs).toLocaleDateString())
  return parts.join(" · ")
}
