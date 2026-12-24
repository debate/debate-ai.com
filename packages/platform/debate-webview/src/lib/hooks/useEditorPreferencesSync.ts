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
 * @module lib/hooks/useEditorPreferencesSync
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { EDITOR_PREFERENCE_KEYS } from "../editor-preferences"

const SAVE_DEBOUNCE_MS = 600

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
  /** Record setting keys whose rows rendered, so they are mirrored. */
  noteRenderedKeys: (keys: string[]) => void
} {
  const [ready, setReady] = useState(false)
  const [signedIn, setSignedIn] = useState(false)
  const settingsRef = useRef<typeof import("@debate-ai/editor/settings") | null>(null)
  const mirroredKeysRef = useRef<Set<string>>(new Set())
  /** Key → JSON of the value the account holds once every PUT in flight lands, per this tab. */
  const syncedRef = useRef<Map<string, string>>(new Map())

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const settingsModule = await import("@debate-ai/editor/settings")
      if (cancelled) return
      settingsRef.current = settingsModule
      try {
        const res = await fetch("/api/settings")
        if (res.ok) {
          setSignedIn(true)
          const payload = (await res.json()) as { editorPreferences?: Record<string, unknown> }
          for (const [key, value] of Object.entries(payload.editorPreferences ?? {})) {
            settingsModule.settings.set(key as never, value as never)
            syncedRef.current.set(key, JSON.stringify(value))
          }
        }
      } catch {
        // Best-effort hydration — local defaults/localStorage stay authoritative on failure.
      }
      if (!cancelled) setReady(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!ready || !signedIn) return
    const settingsModule = settingsRef.current
    if (!settingsModule) return

    let timer: ReturnType<typeof setTimeout> | null = null
    // Whether a change (or a failed PUT) is waiting to be sent. Without it,
    // just visiting the page would push every key the account doesn't hold.
    let dirty = false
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
        if (!res.ok) failed()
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

  return { ready, noteRenderedKeys }
}
