"use client"

/**
 * The local-folders tree's state: the folders the desktop app remembers, what
 * each open directory lists, and keeping that in step with the disk.
 *
 * It is kept in step three ways — the app tells it when a directory it has
 * open changes (`onLocalFolderChange`), every open directory is read again
 * when the window regains focus, and the Refresh button reads them all on
 * demand — so a platform that cannot watch files still never shows a stale
 * tree for long.
 */

import { useCallback, useEffect, useReducer, useRef, useState } from "react"
import {
  addLocalFolder,
  bridgeErrorMessage,
  isLocalFoldersAvailable,
  listLocalFolders,
  onLocalFolderChange,
  readLocalDir,
  removeLocalFolder,
  watchLocalDirs,
} from "../../lib/local-folders/bridge"
import {
  EMPTY_TREE,
  dirKey,
  expandedDirs,
  expandedPaths,
  flattenTree,
  localTreeReducer,
  type LocalRow,
} from "../../lib/local-folders/tree"

const HIDDEN_KEY = "debate-ai:local-folders-show-hidden"

function readShowHidden(): boolean {
  try {
    return window.localStorage.getItem(HIDDEN_KEY) === "1"
  } catch {
    return false
  }
}

export interface LocalFoldersApi {
  /** Whether this is the desktop app. Always false on the server and the first client render. */
  available: boolean
  rows: LocalRow[]
  hasFolders: boolean
  showHidden: boolean
  /** The last add/remove failure, shown under the tree. */
  error: string | null
  adding: boolean
  add: () => Promise<void>
  remove: (id: string) => Promise<void>
  toggle: (id: string, path: string) => void
  refresh: () => void
  setShowHidden: (show: boolean) => void
}

export function useLocalFolders(): LocalFoldersApi {
  const [available, setAvailable] = useState(false)
  const [state, dispatch] = useReducer(localTreeReducer, EMPTY_TREE)
  const [showHidden, setShowHiddenState] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  const stateRef = useRef(state)
  stateRef.current = state
  const hiddenRef = useRef(showHidden)
  hiddenRef.current = showHidden
  /** Newest request per directory, so a slow older listing cannot overwrite a newer one. */
  const requests = useRef(new Map<string, number>())
  const watchedKey = useRef(new Map<string, string>())

  const load = useCallback((id: string, path: string) => {
    const key = dirKey(id, path)
    const request = (requests.current.get(key) ?? 0) + 1
    requests.current.set(key, request)
    dispatch({ type: "loading", id, path })
    readLocalDir(id, path, hiddenRef.current)
      .then((listing) => {
        if (requests.current.get(key) === request) dispatch({ type: "loaded", id, path, listing })
      })
      .catch((reason: unknown) => {
        if (requests.current.get(key) === request) {
          dispatch({ type: "failed", id, path, error: bridgeErrorMessage(reason) })
        }
      })
  }, [])

  /** Reads the folder list again (a drive may have come back or a folder gone)
   *  and every open directory. */
  const refresh = useCallback(() => {
    listLocalFolders()
      .then((roots) => {
        dispatch({ type: "roots", roots })
        const available = new Set(roots.filter((root) => root.available).map((root) => root.id))
        for (const { id, path } of expandedDirs(stateRef.current)) if (available.has(id)) load(id, path)
      })
      .catch(() => {})
  }, [load])

  useEffect(() => {
    if (!isLocalFoldersAvailable()) return
    setAvailable(true)
    setShowHiddenState(readShowHidden())
    let cancelled = false
    listLocalFolders()
      .then((roots) => {
        if (cancelled) return
        // Remembered folders open straight away, so the tree is there on launch.
        dispatch({ type: "roots", roots })
      })
      .catch((reason: unknown) => !cancelled && setError(bridgeErrorMessage(reason)))
    return () => {
      cancelled = true
    }
  }, [])

  // Load whichever open directory has not been read yet.
  useEffect(() => {
    for (const { id, path } of expandedDirs(state)) {
      const root = state.roots.find((r) => r.id === id)
      if (root?.available && !state.dirs[dirKey(id, path)]) load(id, path)
    }
  }, [state, load])

  // Keep the app watching exactly the directories that are open.
  useEffect(() => {
    for (const root of state.roots) {
      const paths = expandedPaths(state, root.id).sort()
      const signature = paths.join("\n")
      if (watchedKey.current.get(root.id) === signature) continue
      watchedKey.current.set(root.id, signature)
      watchLocalDirs(root.id, paths).catch(() => {})
    }
  }, [state])

  useEffect(() => {
    if (!available) return
    const stop = onLocalFolderChange(({ id, path }) => {
      if (stateRef.current.expanded.has(dirKey(id, path))) load(id, path)
    })
    const onFocus = () => {
      if (document.visibilityState !== "hidden") refresh()
    }
    window.addEventListener("focus", onFocus)
    document.addEventListener("visibilitychange", onFocus)
    return () => {
      stop()
      window.removeEventListener("focus", onFocus)
      document.removeEventListener("visibilitychange", onFocus)
    }
  }, [available, load, refresh])

  const add = useCallback(async () => {
    setError(null)
    setAdding(true)
    try {
      const root = await addLocalFolder()
      if (root) dispatch({ type: "root-added", root })
    } catch (reason) {
      setError(bridgeErrorMessage(reason))
    } finally {
      setAdding(false)
    }
  }, [])

  const remove = useCallback(async (id: string) => {
    setError(null)
    try {
      await removeLocalFolder(id)
      watchedKey.current.delete(id)
      dispatch({ type: "root-removed", id })
    } catch (reason) {
      setError(bridgeErrorMessage(reason))
    }
  }, [])

  const toggle = useCallback((id: string, path: string) => dispatch({ type: "toggle", id, path }), [])

  const setShowHidden = useCallback(
    (show: boolean) => {
      hiddenRef.current = show
      setShowHiddenState(show)
      try {
        window.localStorage.setItem(HIDDEN_KEY, show ? "1" : "0")
      } catch {
        // not remembered
      }
      refresh()
    },
    [refresh],
  )

  return {
    available,
    rows: flattenTree(state),
    hasFolders: state.roots.length > 0,
    showHidden,
    error,
    adding,
    add,
    remove,
    toggle,
    refresh,
    setShowHidden,
  }
}
