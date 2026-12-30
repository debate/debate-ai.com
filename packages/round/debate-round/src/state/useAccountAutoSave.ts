/**
 * @fileoverview Mount hook shared by `useFlowAutoSave` and `useRoundAutoSave`:
 * runs an account auto-saver over the latest items. Does nothing while the
 * auto-save mode is `"off"` (`flowAutoSaveSettings`); the saver reads
 * `"saved"` vs `"all"` itself at each run. A save that failed is tried again as
 * soon as the browser is back online. Hiding or closing the page sends what is
 * still waiting out the debounce, once this browser has stored it: IndexedDB
 * writes can be cut off by a close, and the account must never hold a newer copy
 * than the one auto-save finds here on the next visit.
 *
 * It also runs when the account's copies become known
 * (`restoreFlowAccountBaselines`), however late: until then edits to an account
 * item are skipped, because nothing says the account holds it.
 */

"use client"

import { useEffect, useRef, useSyncExternalStore } from "react"
import { settleBulkWrites } from "@debate-ai/research-evidence/src/account-sync/bulk-storage"
import type { AccountAutoSaver } from "./accountAutoSave"
import { getAccountBaselineRestoreVersion, subscribeFlowAccountStatus } from "./flowAccountStatus"
import { readFlowAutoSaveMode, subscribeFlowAutoSaveMode } from "./flowAutoSaveSettings"

const isEnabled = () => readFlowAutoSaveMode() !== "off"

/** `createSaver` must be a stable (module-level) function: a new one restarts the saver. */
export function useAccountAutoSave<T>(items: readonly T[], createSaver: () => AccountAutoSaver<T>): void {
  const enabled = useSyncExternalStore(subscribeFlowAutoSaveMode, isEnabled, () => true)
  const restored = useSyncExternalStore(
    subscribeFlowAccountStatus,
    getAccountBaselineRestoreVersion,
    getAccountBaselineRestoreVersion,
  )
  const saver = useRef<AccountAutoSaver<T> | null>(null)
  useEffect(() => {
    if (!enabled) return
    const current = createSaver()
    saver.current = current
    const onOnline = () => current.retry()
    window.addEventListener("online", onOnline)
    // With no write pending this still runs before the page is gone.
    const onLeave = () => void settleBulkWrites().then(() => current.leave())
    // Browsers that skip `visibilitychange` on a close still fire `pagehide`.
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") onLeave()
    }
    window.addEventListener("pagehide", onLeave)
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => {
      window.removeEventListener("online", onOnline)
      window.removeEventListener("pagehide", onLeave)
      document.removeEventListener("visibilitychange", onVisibilityChange)
      saver.current = null
      // Turning auto-save off must not upload what was still pending.
      if (isEnabled()) void current.flush()
      // After the flush, so a save that fails here isn't retried with old content.
      current.dispose()
    }
  }, [enabled, createSaver])
  useEffect(() => {
    saver.current?.schedule(items)
  }, [items, enabled, createSaver, restored])
}
