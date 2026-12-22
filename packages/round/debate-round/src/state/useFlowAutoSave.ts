/**
 * @fileoverview Mount hook that auto-saves account flows after they change
 * (see `createFlowAutoSaver`). Does nothing while the flow auto-save mode is
 * `"off"` (`flowAutoSaveSettings`); the saver reads `"saved"` vs `"all"` itself
 * at each run. A save that failed is tried again as soon as the browser is back
 * online.
 */

"use client"

import { useEffect, useRef, useSyncExternalStore } from "react"
import type { Flow } from "../types/flow"
import { createFlowAutoSaver, type FlowAutoSaver } from "./flowAutoSave"
import { readFlowAutoSaveMode, subscribeFlowAutoSaveMode } from "./flowAutoSaveSettings"

const isEnabled = () => readFlowAutoSaveMode() !== "off"

export function useFlowAutoSave(flows: readonly Flow[]): void {
  const enabled = useSyncExternalStore(subscribeFlowAutoSaveMode, isEnabled, () => true)
  const saver = useRef<FlowAutoSaver | null>(null)
  useEffect(() => {
    if (!enabled) return
    const current = createFlowAutoSaver()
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
  }, [enabled])
  useEffect(() => {
    saver.current?.schedule(flows)
  }, [flows, enabled])
}
