/**
 * @fileoverview Stars added or removed in this browser that the account hasn't
 * confirmed, kept in `localStorage` so they outlive the page.
 *
 * Without it a star whose save failed would undo itself: the next page load
 * replaces this browser's list with the account's, which never got the change.
 *
 * Entries are filed by account, so one person's unsaved stars aren't sent to
 * the next person who signs in. Stars made while signed out belong to nobody
 * yet, so they wait under {@link SIGNED_OUT} for whoever signs in next.
 * Device-local bookkeeping, never synced itself.
 * Corrupt or missing JSON reads as "nothing pending", and a refused write is
 * ignored: `useFavoriteTools` also holds the changes in memory for the page.
 *
 * @module lib/pending-favorite-tools
 */

import { isValidToolHref } from "@debate-ai/round"
import { canonicalCategoryHref } from "@debate-ai/research-evidence/src/routes/category-paths"

const PENDING_FAVORITE_TOOLS_KEY = "favorite-tools:pendingAccountChanges"

/** Where a change is filed while the account hasn't been read, so its id isn't known. */
export const UNKNOWN_ACCOUNT = ""

/**
 * Where a star made while signed out waits for a sign-in. Only stars are filed
 * here: the list a signed-out browser shows can be left over from an earlier
 * account, so an unstar must not remove a tool from the next one.
 */
export const SIGNED_OUT = "signed-out"

/** Tool href → whether it was starred (`true`) or unstarred (`false`). */
export type PendingFavoriteTools = Map<string, boolean>

function readAll(): Map<string, PendingFavoriteTools> {
  const all = new Map<string, PendingFavoriteTools>()
  if (typeof localStorage === "undefined") return all
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PENDING_FAVORITE_TOOLS_KEY) ?? "null")
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return all
    for (const [accountId, stored] of Object.entries(parsed)) {
      if (!stored || typeof stored !== "object" || Array.isArray(stored)) continue
      const changes: PendingFavoriteTools = new Map()
      for (const [href, starred] of Object.entries(stored)) {
        // The account's list is read at the tools' current paths, so read these there too.
        if (isValidToolHref(href) && typeof starred === "boolean") changes.set(canonicalCategoryHref(href), starred)
      }
      all.set(accountId, changes)
    }
  } catch {
    // Unreadable: nothing pending.
  }
  return all
}

function update(change: (all: Map<string, PendingFavoriteTools>) => void): void {
  if (typeof localStorage === "undefined") return
  try {
    const all = readAll()
    change(all)
    const kept = [...all].filter(([, changes]) => changes.size > 0)
    if (kept.length === 0) localStorage.removeItem(PENDING_FAVORITE_TOOLS_KEY)
    else {
      localStorage.setItem(
        PENDING_FAVORITE_TOOLS_KEY,
        JSON.stringify(Object.fromEntries(kept.map(([id, changes]) => [id, Object.fromEntries(changes)]))),
      )
    }
  } catch {
    // Storage full or blocked: the change is still sent from memory while the page is open.
  }
}

/** The account's unconfirmed stars and unstars. */
export function getPendingFavoriteTools(accountId: string): PendingFavoriteTools {
  return readAll().get(accountId) ?? new Map()
}

/** Records the latest choice for a tool until the account confirms it. */
export function setPendingFavoriteTool(accountId: string, href: string, starred: boolean): void {
  update((all) => all.set(accountId, (all.get(accountId) ?? new Map()).set(href, starred)))
}

/**
 * Forgets a tool's change. With `confirmed`, only if that is still the latest
 * choice: another tab may have recorded a different one since.
 */
export function clearPendingFavoriteTool(accountId: string, href: string, confirmed?: boolean): void {
  update((all) => {
    const changes = all.get(accountId)
    if (changes && (confirmed === undefined || changes.get(href) === confirmed)) changes.delete(href)
  })
}

/** Files stars made while signed out, then changes made before the account was known, under it. */
export function claimUnknownPendingFavoriteTools(accountId: string): void {
  if (accountId === UNKNOWN_ACCOUNT) return
  update((all) => {
    const signedOut = all.get(SIGNED_OUT) ?? []
    const unknown = all.get(UNKNOWN_ACCOUNT) ?? []
    all.set(accountId, new Map([...(all.get(accountId) ?? []), ...signedOut, ...unknown]))
    all.delete(SIGNED_OUT)
    all.delete(UNKNOWN_ACCOUNT)
  })
}

/** Records a star made while signed out; an unstar only takes that star back. */
export function setSignedOutFavoriteTool(href: string, starred: boolean): void {
  if (starred) setPendingFavoriteTool(SIGNED_OUT, href, true)
  else clearPendingFavoriteTool(SIGNED_OUT, href)
}

/** Refiles changes made before the browser turned out to be signed out. */
export function moveUnknownPendingFavoriteToolsToSignedOut(): void {
  const unknown = getPendingFavoriteTools(UNKNOWN_ACCOUNT)
  for (const [href, starred] of unknown) setSignedOutFavoriteTool(href, starred)
  update((all) => all.delete(UNKNOWN_ACCOUNT))
}
