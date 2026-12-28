"use client"

/**
 * @fileoverview Account sync for the Debate Editor's settings wherever a
 * Settings page renders them — `/settings` (`EditorSettingsPanel`), which
 * lists `DEBATE_EDITOR_SETTINGS_TABS`.
 *
 * On mount it hydrates the editor's local settings store from the signed-in
 * account (`GET /api/settings`'s `editorPreferences`; a `401` just means
 * signed out and local values stay authoritative), then pushes the mirrored
 * keys back, debounced, whenever the store changes.
 *
 * Only keys whose rows have actually rendered are pushed (reported through
 * `noteRenderedKeys`, which `DebateEditorSettingsSection`'s `onRowsRendered`
 * feeds). A row the editor hides on this host — a desktop-only setting, one
 * revealed by another — would otherwise be pushed at its default and
 * overwrite what the account holds. `EDITOR_PREFERENCE_KEYS` then drops the
 * credentials, which never leave this browser.
 *
 * Of those keys, a push carries only the ones whose value differs from what
 * this tab last read from or wrote to the account (`changedEditorPreferences`
 * against a per-tab baseline). The route merges `editorPreferences` key by
 * key, so a second tab still holding an old value no longer overwrites every
 * other setting when it changes one. A key the account doesn't hold yet has
 * no baseline, so it is pushed the first time anything is.
 *
 * The baseline moves when a PUT is sent, so setting a value back while that
 * PUT is in flight is a change too. If the PUT fails its keys are forgotten,
 * which makes them count as changed again: they go out with the next change,
 * when the browser is back online, or on the way out. The account wins on the
 * next visit, so a change still waiting out the debounce is also sent when the
 * page is left or hidden; dropping it would undo the setting.
 *
 * A read that failed for a passing reason (no answer, 408, 429, 5xx) shows the
 * rows with local values and is tried again with a growing delay and on
 * `online`. Settings changed meanwhile keep their local value, and are sent on
 * the way out even if no read succeeded.
 *
 * What was sent but not confirmed is also kept in `localStorage`
 * (`pending-editor-preferences.ts`), so if the save on the way out fails too,
 * the next visit keeps the change and sends it again, unless another device
 * has changed that setting since.
 *
 * @module lib/hooks/useEditorPreferencesSync
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { EDITOR_PREFERENCE_KEYS } from "../editor-preferences"
import {
  claimUnknownPendingPreferences,
  forgetUnknownPendingPreferences,
  notePendingPreferences,
  readPendingPreferences,
  resolvePendingPreferences,
  settlePendingPreferences,
  UNKNOWN_ACCOUNT,
} from "../pending-editor-preferences"

const SAVE_DEBOUNCE_MS = 600
/** Wait before the first retry of a failed read; doubles after each failed retry. */
export const LOAD_RETRY_MS = 15_000
export const LOAD_MAX_RETRY_MS = 5 * 60_000

/**
 * The account's editor preferences and its id; `"refused"` when asking again won't help
 * (signed out), `"failed"` when it may.
 */
async function loadEditorPreferences(): Promise<
  { preferences: Record<string, unknown>; accountId: string } | "refused" | "failed"
> {
  try {
    const res = await fetch("/api/settings")
    if (!res.ok) return res.status === 408 || res.status === 429 || res.status >= 500 ? "failed" : "refused"
    const payload = (await res.json()) as { editorPreferences?: Record<string, unknown> } | null
    return {
      preferences: payload?.editorPreferences ?? {},
      accountId: res.headers.get("X-Account-Id") ?? UNKNOWN_ACCOUNT,
    }
  } catch {
    return "failed"
  }
}

/**
 * The entries of `current` whose value differs from `baseline` (compared as
 * JSON). A key missing from `baseline` always counts as changed.
 */
export function changedEditorPreferences(
  baseline: ReadonlyMap<string, string>,
  current: Record<string, unknown>,
): Record<string, unknown> {
  const changed: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(current)) {
    if (baseline.get(key) !== JSON.stringify(value)) changed[key] = value
  }
  return changed
}

export function useEditorPreferencesSync(): {
  /** The local store is hydrated; render the settings rows now. */
  ready: boolean
  /**
   * Goes up when a late account read changed settings after `ready`. The rows
   * are plain DOM that never re-reads the store, so key them on this.
   */
  revision: number
  /** Record setting keys whose rows rendered, so they are mirrored. */
  noteRenderedKeys: (keys: string[]) => void
} {
  const [ready, setReady] = useState(false)
  const [signedIn, setSignedIn] = useState(false)
  const [revision, setRevision] = useState(0)
  const settingsRef = useRef<typeof import("@debate-ai/editor/settings") | null>(null)
  const mirroredKeysRef = useRef<Set<string>>(new Set())
  /** Key → JSON of the value the account holds once every PUT in flight lands, per this tab. */
  const syncedRef = useRef<Map<string, string>>(new Map())
  const accountIdRef = useRef(UNKNOWN_ACCOUNT)
  /** Key → JSON of the value the account is known to hold; `null` until it has been read. */
  const heldRef = useRef<Map<string, string> | null>(null)
  /** Settings the account doesn't have yet, from before it was read or from an earlier visit, are waiting to be sent. */
  const unsentAtLoadRef = useRef(false)

  useEffect(() => {
    let stopped = false
    let loading = false
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let retryMs = LOAD_RETRY_MS
    let settingsModule: typeof import("@debate-ai/editor/settings") | null = null
    /** Key → JSON of the local value when the page opened, less the keys sent since. */
    const initial = new Map<string, string>()
    let sentOnLeave = ""

    const editedSinceOpen = () => {
      const current: Record<string, unknown> = {}
      for (const key of EDITOR_PREFERENCE_KEYS) current[key] = settingsModule?.settings.get(key as never)
      return changedEditorPreferences(initial, current)
    }
    const stop = () => {
      stopped = true
      if (retryTimer) clearTimeout(retryTimer)
      window.removeEventListener("online", onOnline)
      window.removeEventListener("pagehide", onLeave)
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
    const load = async () => {
      if (loading || !settingsModule) return
      loading = true
      if (retryTimer) clearTimeout(retryTimer)
      // Read before asking too: a save from the last visit can be confirmed
      // while an answer from before it landed is on its way.
      const pendingBefore = readPendingPreferences()
      const account = await loadEditorPreferences()
      loading = false
      if (stopped) return
      if (account === "failed") {
        retryTimer = setTimeout(() => void load(), retryMs)
        retryMs = Math.min(retryMs * 2, LOAD_MAX_RETRY_MS)
      } else {
        // From here the effect below sends changes, or nothing does (signed out).
        stop()
        if (account === "refused") {
          forgetUnknownPendingPreferences()
        } else {
          const { preferences, accountId } = account
          accountIdRef.current = accountId
          heldRef.current = new Map(Object.entries(preferences).map(([key, value]) => [key, JSON.stringify(value)]))
          claimUnknownPendingPreferences(accountId)

          const edited = editedSinceOpen()
          const pending = {
            ...pendingBefore[UNKNOWN_ACCOUNT],
            ...pendingBefore[accountId],
            ...readPendingPreferences()[accountId],
          }
          for (const key of Object.keys(edited)) delete pending[key]
          const { keep, drop } = resolvePendingPreferences(pending, preferences)
          settlePendingPreferences(accountId, drop, false)
          // Its row had rendered when it was changed, even if it isn't shown now.
          for (const key of Object.keys(keep)) mirroredKeysRef.current.add(key)
          unsentAtLoadRef.current = Object.keys({ ...edited, ...keep }).length > 0

          let changed = false
          for (const [key, value] of Object.entries({ ...preferences, ...keep })) {
            if (key in edited) continue
            const json = JSON.stringify(value)
            if (JSON.stringify(settingsModule.settings.get(key as never)) !== json) {
              settingsModule.settings.set(key as never, value as never)
              changed = true
            }
            // Left out of the baseline, a kept change counts as unsent.
            if (!(key in keep)) syncedRef.current.set(key, json)
          }
          if (changed) setRevision((n) => n + 1)
          setSignedIn(true)
        }
      }
      setReady(true)
    }
    const onOnline = () => void load()
    const onLeave = () => {
      const edited = Object.entries(editedSinceOpen()).filter(([key]) => mirroredKeysRef.current.has(key))
      if (edited.length === 0) return
      const patch = Object.fromEntries(edited)
      const body = JSON.stringify({ editorPreferences: patch })
      // Hiding, leaving and unmounting can all fire for one exit.
      if (body === sentOnLeave) return
      sentOnLeave = body
      notePendingPreferences(accountIdRef.current, patch, heldRef.current)
      // The account may hold these now, so putting one back is a change too.
      for (const [key] of edited) initial.delete(key)
      const failed = () => {
        if (sentOnLeave === body) sentOnLeave = ""
      }
      void fetch("/api/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body,
        keepalive: true,
      }).then((res) => {
        // A 400 would be refused on the next visit too.
        if (res.ok || res.status === 400) settlePendingPreferences(accountIdRef.current, patch, res.ok)
        if (!res.ok) failed()
      }, failed)
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") onLeave()
    }

    window.addEventListener("online", onOnline)
    window.addEventListener("pagehide", onLeave)
    document.addEventListener("visibilitychange", onVisibilityChange)
    void import("@debate-ai/editor/settings").then((loaded) => {
      if (stopped) return
      settingsModule = loaded
      settingsRef.current = loaded
      for (const key of EDITOR_PREFERENCE_KEYS) {
        const json = JSON.stringify(loaded.settings.get(key as never))
        if (json !== undefined) initial.set(key, json)
      }
      void load()
    })
    return () => {
      if (stopped) return
      onLeave()
      stop()
    }
  }, [])

  useEffect(() => {
    if (!ready || !signedIn) return
    const settingsModule = settingsRef.current
    if (!settingsModule) return

    let timer: ReturnType<typeof setTimeout> | null = null
    // Whether a change (or a failed PUT) is waiting to be sent. Without it,
    // just visiting the page would push every key the account doesn't hold.
    let dirty = unsentAtLoadRef.current
    unsentAtLoadRef.current = false
    const push = (leaving = false) => {
      if (timer) clearTimeout(timer)
      timer = null
      if (!dirty) return
      dirty = false
      const current: Record<string, unknown> = {}
      for (const key of mirroredKeysRef.current) {
        current[key] = settingsModule.settings.get(key as never)
      }
      const editorPreferences = changedEditorPreferences(syncedRef.current, current)
      if (Object.keys(editorPreferences).length === 0) return
      const sent = Object.entries(editorPreferences).map(([key, value]) => [key, JSON.stringify(value)] as const)
      for (const [key, json] of sent) syncedRef.current.set(key, json)
      notePendingPreferences(accountIdRef.current, editorPreferences, heldRef.current)
      const failed = () => {
        dirty = true
        for (const [key, json] of sent) {
          // A later PUT may already have sent a newer value.
          if (syncedRef.current.get(key) === json) syncedRef.current.delete(key)
        }
      }
      void fetch("/api/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ editorPreferences }),
        // Lets the request outlive the page.
        ...(leaving ? { keepalive: true } : {}),
      }).then((res) => {
        // A 400 would be refused on the next visit too.
        if (res.ok || res.status === 400) settlePendingPreferences(accountIdRef.current, editorPreferences, res.ok)
        if (!res.ok) return failed()
        for (const [key, json] of sent) {
          // An older save answering late says nothing about a newer one.
          if (syncedRef.current.get(key) === json) heldRef.current?.set(key, json)
        }
      }, failed)
    }
    const onOnline = () => push()
    const onLeave = () => push(true)
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") push(true)
    }
    const unsubscribe = settingsModule.settings.subscribe(() => {
      dirty = true
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => push(), SAVE_DEBOUNCE_MS)
    })
    window.addEventListener("online", onOnline)
    window.addEventListener("pagehide", onLeave)
    document.addEventListener("visibilitychange", onVisibilityChange)
    push()
    return () => {
      unsubscribe()
      window.removeEventListener("online", onOnline)
      window.removeEventListener("pagehide", onLeave)
      document.removeEventListener("visibilitychange", onVisibilityChange)
      push(true)
    }
  }, [ready, signedIn])

  const noteRenderedKeys = useCallback((keys: string[]) => {
    for (const key of keys) if (EDITOR_PREFERENCE_KEYS.has(key)) mirroredKeysRef.current.add(key)
  }, [])

  return { ready, revision, noteRenderedKeys }
}
