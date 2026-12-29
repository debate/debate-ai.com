"use client"

/**
 * @fileoverview Shared favorite/pinned-tools state — TODO.md idea #17
 * ("User Settings — account-linked debate preferences"), "integrate tools
 * into user settings" follow-up. Local-first (works fully signed out, like
 * `ThemeDropdown.tsx`'s `useThemeState`), best-effort synced to the
 * account via the same `/api/settings` `favoriteTools` field
 * `UserSettingsPanel`'s other fields use.
 *
 * Every consumer on a page — a tool page's header star
 * (`FavoriteToolButton`) and the command palette — mounts
 * this hook independently rather than sharing one lifted instance (the old
 * `/tools` grid rendered one instance per tool, ~50+ on a page load). A change in
 * one instance writes `localStorage` and dispatches a same-tab
 * `favorite-tools-changed` window event so every other mounted instance
 * re-reads it and stays in sync, the same trick `ToolsSearch`'s DOM-based
 * filtering already relies on for cross-component state without a shared
 * store. The one-time account fetch on mount is deduped across all of
 * those instances via a module-level `remoteLoadPromise` — with a naive
 * per-instance `fetchUserSettings()` call, `/tools` fired ~50 GET
 * `/api/settings` requests on every load; every instance now awaits the
 * same in-flight promise, so exactly one GET fires per page load
 * regardless of how many components mount this hook.
 *
 * `toggleFavorite`/`removeFavorite` sync a single `addFavoriteTool`/
 * `removeFavoriteTool` op, and `pruneUnknown` syncs a batch
 * `removeFavoriteTools` op, rather than any of them ever PUTting a whole-list
 * `favoriteTools` replace (`saveFavoriteToolOp`) — so two tabs editing
 * favorites at once both land instead of the second PUT silently dropping
 * the first tab's change. See `state/favoriteTools.ts#applyFavoriteToolOp`'s
 * docstring.
 *
 * A star or unstar the account didn't confirm is kept in
 * `lib/pending-favorite-tools.ts`. That covers a save that failed and a change
 * made before the account answered. The next page load applies it on top of
 * the account's list and sends it again; within the page it goes out with the
 * next change or when the browser is back online. A prune isn't kept: the
 * palette prunes again on the next load. Ops go out one at a time, so an
 * unstar can't overtake the star before it.
 *
 * A star made while signed out waits in the same place and is added to the
 * account that signs in next.
 *
 * @module lib/hooks/useFavoriteTools
 */

import { useCallback, useEffect, useState } from "react"
import {
  applyFavoriteToolOp,
  fetchUserSettings,
  saveFavoriteToolOp,
  filterKnownFavoriteTools,
  isValidToolHref,
  MAX_FAVORITE_TOOLS,
} from "@debate-ai/round"
import { canonicalCategoryHref } from "@debate-ai/research-evidence/src/routes/category-paths"
import {
  claimUnknownPendingFavoriteTools,
  clearPendingFavoriteTool,
  getPendingFavoriteTools,
  moveUnknownPendingFavoriteToolsToSignedOut,
  setPendingFavoriteTool,
  setSignedOutFavoriteTool,
  SIGNED_OUT,
  UNKNOWN_ACCOUNT,
} from "../pending-favorite-tools"

const STORAGE_KEY = "favorite-tools"
const CHANGE_EVENT = "favorite-tools-changed"

function readLocal(): string[] {
  if (typeof localStorage === "undefined") return []
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    // Stars saved before a tool moved under its sidebar category hold the old
    // path (`/drills`); read them at the new one (`/practice/drills`), the way
    // the account copy is (`parseFavoriteTools`), so the catalog prune in the
    // command palette keeps them instead of dropping them as unknown.
    return [...new Set(parsed.filter(isValidToolHref).map(canonicalCategoryHref))]
  } catch {
    return []
  }
}

function writeLocal(list: string[]) {
  if (typeof localStorage === "undefined") return
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
}

// Module-level (not per-hook-instance) so every mounted instance shares one
// in-flight account fetch, one view of who is signed in and one queue of
// unsent changes, rather than each firing its own GET /api/settings on mount.
let remoteLoadPromise: Promise<void> | null = null
/** The signed-in account's id, or `null` while it hasn't been read (or there is none). */
let accountId: string | null = null
let signedOut = false
/** Tool href → starred or not, for each change the account hasn't confirmed. */
const unsent = new Map<string, boolean>()
/** Tail of the one-at-a-time op queue; never rejects. */
let queue: Promise<void> = Promise.resolve()

/**
 * Clears the deduped account-load promise so the next mount fetches again.
 * Tests that stub `/api/settings` differently per case need this; production
 * never calls it (a full page load already starts with a clean module).
 */
export function resetFavoriteToolsRemoteForTests() {
  remoteLoadPromise = null
  accountId = null
  signedOut = false
  unsent.clear()
  queue = Promise.resolve()
}

function enqueue(op: () => Promise<unknown>): void {
  queue = queue.then(op).then(
    () => {},
    () => {
      // The change already applied locally; a star or unstar stays in `unsent`.
    },
  )
}

/** Unstars first, so a star isn't refused by a full list the unstar makes room in. */
function unsentInOrder(): [string, boolean][] {
  return [...unsent].sort(([, a], [, b]) => Number(a) - Number(b))
}

/** Sends every change the account hasn't confirmed. Does nothing until the account has been read. */
function sendUnsent(): void {
  const account = accountId
  if (account === null) return
  for (const [href] of unsentInOrder()) {
    enqueue(async () => {
      // Read when the op runs, so several quick toggles send only the latest.
      const starred = unsent.get(href)
      if (starred === undefined) return
      await saveFavoriteToolOp(starred ? { addFavoriteTool: href } : { removeFavoriteTool: href })
      if (unsent.get(href) !== starred) return
      unsent.delete(href)
      clearPendingFavoriteTool(account, href, starred)
    })
  }
}

function syncChange(href: string, starred: boolean): void {
  if (signedOut) {
    setSignedOutFavoriteTool(href, starred)
    return
  }
  unsent.set(href, starred)
  setPendingFavoriteTool(accountId ?? UNKNOWN_ACCOUNT, href, starred)
  sendUnsent()
}

function ensureRemoteLoaded(): Promise<void> {
  if (!remoteLoadPromise) {
    // Adding the same listener again is a no-op, so this never stacks up.
    window.addEventListener("online", sendUnsent)
    remoteLoadPromise = fetchUserSettings()
      .then((remote) => {
        if (!remote) {
          signedOut = true
          unsent.clear()
          moveUnknownPendingFavoriteToolsToSignedOut()
          return
        }
        accountId = remote.accountId ?? UNKNOWN_ACCOUNT
        claimUnknownPendingFavoriteTools(accountId)
        for (const [href, starred] of getPendingFavoriteTools(accountId)) {
          // A change made on this page is newer than a stored one.
          if (!unsent.has(href)) unsent.set(href, starred)
        }
        if (Array.isArray(remote.favoriteTools)) {
          writeLocal(
            unsentInOrder().reduce(
              (list, [href, starred]) =>
                applyFavoriteToolOp(list, starred ? { addFavoriteTool: href } : { removeFavoriteTool: href }),
              remote.favoriteTools,
            ),
          )
          window.dispatchEvent(new Event(CHANGE_EVENT))
        }
        sendUnsent()
      })
      .catch(() => {
        // Signed in but the load failed (network/server error) — keep the
        // local favorites already set above rather than blocking. Left as
        // a resolved (not rejected) promise so a later mount doesn't retry
        // within the same page load; a full reload tries again.
      })
  }
  return remoteLoadPromise
}

export function useFavoriteTools() {
  const [favorites, setFavorites] = useState<string[]>([])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    setFavorites(readLocal())
    setLoaded(true)

    ensureRemoteLoaded().then(() => setFavorites(readLocal()))

    const onExternalChange = () => setFavorites(readLocal())
    window.addEventListener(CHANGE_EVENT, onExternalChange)
    return () => {
      window.removeEventListener(CHANGE_EVENT, onExternalChange)
    }
  }, [])

  // Applies a change to local state/storage; `syncChange` and
  // `pruneUnknown` decide *how* that change reaches the account.
  const persistLocal = useCallback((next: string[]) => {
    setFavorites(next)
    writeLocal(next)
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }, [])

  const isFavorite = useCallback((href: string) => favorites.includes(href), [favorites])

  const toggleFavorite = useCallback(
    (href: string) => {
      if (!isValidToolHref(href)) return
      if (favorites.includes(href)) {
        persistLocal(favorites.filter((h) => h !== href))
        syncChange(href, false)
      } else if (favorites.length < MAX_FAVORITE_TOOLS) {
        persistLocal([...favorites, href])
        syncChange(href, true)
      }
    },
    [favorites, persistLocal],
  )

  const removeFavorite = useCallback(
    (href: string) => {
      persistLocal(favorites.filter((h) => h !== href))
      syncChange(href, false)
    },
    [favorites, persistLocal],
  )

  // A favorite whose tool was since renamed/removed from the catalog would
  // otherwise sit inertly in the saved list forever — hidden, yet still
  // counting toward MAX_FAVORITE_TOOLS. The command palette (mounted on every
  // page by `AppShell`, and the one consumer that knows the real catalog)
  // calls this whenever the list changes after load, pruning and best-effort
  // syncing the cleanup the same way any other favorites change persists. Synced as a batch
  // `removeFavoriteTools` op — resolved server-side against the account's
  // *current* list — rather than a whole-list `favoriteTools` replace of
  // this browser's own (possibly already-stale) copy, which used to be able
  // to silently drop a star another tab had just added before this prune's
  // PUT landed.
  const pruneUnknown = useCallback(
    (validHrefs: readonly string[]) => {
      const next = filterKnownFavoriteTools(favorites, validHrefs)
      if (next === favorites) return
      const stale = favorites.filter((href) => !next.includes(href))
      persistLocal(next)
      for (const href of stale) {
        // An unsent star would put the retired tool back.
        unsent.delete(href)
        clearPendingFavoriteTool(accountId ?? (signedOut ? SIGNED_OUT : UNKNOWN_ACCOUNT), href)
      }
      if (accountId !== null) enqueue(() => saveFavoriteToolOp({ removeFavoriteTools: stale }))
    },
    [favorites, persistLocal],
  )

  return { favorites, loaded, isFavorite, toggleFavorite, removeFavorite, pruneUnknown }
}
