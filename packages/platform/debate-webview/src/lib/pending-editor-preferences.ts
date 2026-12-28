/**
 * @fileoverview Debate Editor settings changed in this browser that the
 * account hasn't confirmed, kept in `localStorage` so they outlive the page.
 *
 * Without it a setting whose save failed would undo itself: the account wins
 * the next time `/settings` opens, and it still holds the older value.
 *
 * Each entry also records what the account held before the change (`base`). A
 * later visit compares it with what the account holds then: still the base, and
 * the change never arrived; anything else, and another device has chosen since,
 * so that newer choice stands. No clocks are compared. Entries are filed by
 * account, so one person's unsaved settings aren't sent to the next person who
 * signs in. Device-local bookkeeping, never synced itself.
 *
 * The flow editor keeps its own settings the same way
 * (`debate-flow`'s `pendingAccountSettings.ts`).
 *
 * Corrupt or missing JSON reads as "nothing pending", and a refused write is
 * ignored: `useEditorPreferencesSync` also tracks unsent changes in memory.
 *
 * @module lib/pending-editor-preferences
 */

import { EDITOR_PREFERENCE_KEYS, type EditorPreferencesPayload } from "./editor-preferences"

const PENDING_EDITOR_PREFERENCES_KEY = "debate-editor-preferences-pending"

/** Where a change is filed while the account hasn't been read, so its id isn't known. */
export const UNKNOWN_ACCOUNT = ""

export interface PendingPreference {
  value: unknown
  /**
   * JSON of what the account held before the change, `""` for nothing saved.
   * Absent when that isn't known: the account was never read, or an earlier
   * save went unanswered and may or may not have landed.
   */
  base?: string
}

export type PendingPreferences = Record<string, PendingPreference>
type PendingByAccount = Record<string, PendingPreferences>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** Every account's unconfirmed settings. */
export function readPendingPreferences(): PendingByAccount {
  if (typeof window === "undefined") return {}
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(PENDING_EDITOR_PREFERENCES_KEY) ?? "null")
    if (!isRecord(parsed)) return {}
    const out: PendingByAccount = {}
    for (const [accountId, stored] of Object.entries(parsed)) {
      if (!isRecord(stored)) continue
      const preferences: PendingPreferences = {}
      for (const [key, entry] of Object.entries(stored)) {
        // One key the route doesn't know would fail the whole save.
        if (!EDITOR_PREFERENCE_KEYS.has(key) || !isRecord(entry) || !("value" in entry)) continue
        preferences[key] = {
          value: entry.value,
          ...(typeof entry.base === "string" ? { base: entry.base } : {}),
        }
      }
      out[accountId] = preferences
    }
    return out
  } catch {
    return {}
  }
}

function update(change: (all: PendingByAccount) => void): void {
  if (typeof window === "undefined") return
  try {
    const all = readPendingPreferences()
    change(all)
    for (const [accountId, preferences] of Object.entries(all)) {
      if (Object.keys(preferences).length === 0) delete all[accountId]
    }
    if (Object.keys(all).length === 0) window.localStorage.removeItem(PENDING_EDITOR_PREFERENCES_KEY)
    else window.localStorage.setItem(PENDING_EDITOR_PREFERENCES_KEY, JSON.stringify(all))
  } catch {
    // Storage full or blocked: the change is still sent from memory while the page is open.
  }
}

/**
 * Records a patch about to be sent. `held` is what the account is known to
 * hold, as JSON per key, or `null` when it hasn't been read.
 */
export function notePendingPreferences(
  accountId: string,
  patch: EditorPreferencesPayload,
  held: ReadonlyMap<string, string> | null,
): void {
  update((all) => {
    const preferences = (all[accountId] ??= {})
    for (const [key, value] of Object.entries(patch)) {
      const earlier = preferences[key]
      // Sending the same value again doesn't change what it replaced.
      if (earlier && JSON.stringify(earlier.value) === JSON.stringify(value)) continue
      // With an earlier value still unanswered, the account may hold either one.
      preferences[key] = earlier || !held ? { value } : { value, base: held.get(key) ?? "" }
    }
  })
}

/**
 * Settles a patch the server answered. An entry for a newer value stays; when
 * the older one was `saved`, that is now what the newer one replaces.
 */
export function settlePendingPreferences(accountId: string, patch: EditorPreferencesPayload, saved: boolean): void {
  update((all) => {
    const preferences = all[accountId]
    if (!preferences) return
    for (const [key, value] of Object.entries(patch)) {
      const entry = preferences[key]
      if (!entry) continue
      if (JSON.stringify(entry.value) === JSON.stringify(value)) delete preferences[key]
      else if (saved) entry.base = JSON.stringify(value)
    }
  })
}

/** Files changes made before the account was known under it. */
export function claimUnknownPendingPreferences(accountId: string): void {
  if (accountId === UNKNOWN_ACCOUNT) return
  update((all) => {
    const unknown = all[UNKNOWN_ACCOUNT]
    if (!unknown) return
    all[accountId] = { ...all[accountId], ...unknown }
    delete all[UNKNOWN_ACCOUNT]
  })
}

/** Drops changes filed under no account: the browser turned out to be signed out. */
export function forgetUnknownPendingPreferences(): void {
  update((all) => {
    delete all[UNKNOWN_ACCOUNT]
  })
}

/**
 * Splits pending settings by what the account holds now: `keep` never reached
 * it and still applies; `drop` either landed after all or was overtaken by a
 * change made on another device.
 */
export function resolvePendingPreferences(
  pending: PendingPreferences,
  saved: EditorPreferencesPayload,
): { keep: EditorPreferencesPayload; drop: EditorPreferencesPayload } {
  const keep: EditorPreferencesPayload = {}
  const drop: EditorPreferencesPayload = {}
  for (const [key, { value, base }] of Object.entries(pending)) {
    const now = key in saved ? JSON.stringify(saved[key]) : ""
    const landed = now === JSON.stringify(value)
    const untouched = base === undefined || now === "" || now === base
    if (!landed && untouched) keep[key] = value
    else drop[key] = value
  }
  return { keep, drop }
}
