/**
 * @fileoverview The site's side of the native app's local-folders commands
 * (`apps/debate-native-wrapper/src-tauri/src/local_folders.rs`): add a folder
 * from disk, list and read what is inside it, and hear when it changes.
 *
 * Only the desktop wrapper has these. In a browser (or the mobile builds)
 * there is no `window.__TAURI__`, {@link isLocalFoldersAvailable} is false and
 * the sidebar never shows the feature. Every call takes a folder id and a path
 * relative to that folder, `/`-separated — the app refuses anything outside it.
 *
 * @module lib/local-folders/bridge
 */

/** A folder the user added, as the app describes it. */
export interface LocalFolderInfo {
  id: string
  name: string
  /** The folder's full path on disk, for display. */
  path: string
  /** False when the folder is gone or its drive is not connected. */
  available: boolean
}

export interface LocalEntry {
  name: string
  isDir: boolean
  isSymlink: boolean
  /** A symlink pointing outside the folder: shown, never opened. */
  blocked: boolean
  size: number
  modifiedMs: number | null
}

export interface LocalListing {
  entries: LocalEntry[]
  /** The folder has more entries than the app returns. */
  truncated: boolean
}

export interface LocalFolderChange {
  id: string
  /** The changed directory, relative to its folder (`""` for the folder itself). */
  path: string
}

interface TauriBridge {
  core?: { invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown> }
  event?: {
    listen: (event: string, handler: (event: { payload: unknown }) => void) => Promise<() => void>
  }
}

function tauri(): TauriBridge | undefined {
  if (typeof window === "undefined") return undefined
  return (window as unknown as { __TAURI__?: TauriBridge }).__TAURI__
}

/** True inside the desktop app, where folders on disk can be added. */
export function isLocalFoldersAvailable(): boolean {
  if (typeof navigator !== "undefined" && /android|iphone|ipad|ipod/i.test(navigator.userAgent)) return false
  return Boolean(tauri()?.core)
}

function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const core = tauri()?.core
  if (!core) return Promise.reject(new Error("Local folders are only available in the desktop app."))
  return core.invoke(command, args) as Promise<T>
}

/** What a rejected command said, as text. */
export function bridgeErrorMessage(error: unknown): string {
  if (typeof error === "string") return error
  if (error instanceof Error) return error.message
  return "Something went wrong."
}

export const listLocalFolders = () => invoke<LocalFolderInfo[]>("local_folders_list")

/** Opens the system folder dialog; `null` when the user cancels. */
export const addLocalFolder = () => invoke<LocalFolderInfo | null>("local_folders_add")

/** Forgets the folder. Nothing on disk is touched. */
export const removeLocalFolder = (id: string) => invoke<void>("local_folders_remove", { id })

export const readLocalDir = (id: string, path: string, includeHidden: boolean) =>
  invoke<LocalListing>("local_folders_read_dir", { id, path, includeHidden })

/** The file's bytes (the app refuses files over 25 MB). */
export async function readLocalFile(id: string, path: string): Promise<ArrayBuffer> {
  const result = await invoke<ArrayBuffer | number[]>("local_folders_read_file", { id, path })
  return result instanceof ArrayBuffer ? result : new Uint8Array(result).buffer
}

/** Opens the file with the operating system's default app. */
export const openLocalFileExternally = (id: string, path: string) =>
  invoke<void>("local_folders_open_external", { id, path })

/** Tells the app which directories of the folder are open, so it can watch them. */
export const watchLocalDirs = (id: string, paths: string[]) => invoke<void>("local_folders_watch", { id, paths })

/** Calls `handler` when a watched directory changes. Returns the unsubscribe. */
export function onLocalFolderChange(handler: (change: LocalFolderChange) => void): () => void {
  const listen = tauri()?.event?.listen
  if (!listen) return () => {}
  let stopped = false
  let unlisten: (() => void) | undefined
  listen("local-folders-changed", (event) => {
    const payload = event.payload as Partial<LocalFolderChange> | null
    if (payload && typeof payload.id === "string" && typeof payload.path === "string") {
      handler({ id: payload.id, path: payload.path })
    }
  })
    .then((stop) => {
      if (stopped) stop()
      else unlisten = stop
    })
    .catch(() => {})
  return () => {
    stopped = true
    unlisten?.()
  }
}
