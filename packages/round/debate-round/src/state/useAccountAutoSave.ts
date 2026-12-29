/**
 * @fileoverview Mount hook shared by `useFlowAutoSave` and `useRoundAutoSave`:
 * runs an account auto-saver over the latest items. Does nothing while the
 * auto-save mode is `"off"` (`flowAutoSaveSettings`); the saver reads
 * `"saved"` vs `"all"` itself at each run. A save that failed is tried again as
 * soon as the browser is back online.
 *
 * It also runs when the account's copies become known
 * (`restoreFlowAccountBaselines`), however late: until then edits to an account
 * item are skipped, because nothing says the account holds it.
 */

"use client"

import { useEffect, useRef, useSyncExternalStore } from "react"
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
    return () => {
      window.removeEventListener("online", onOnline)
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
