// @vitest-environment jsdom
/**
 * @fileoverview `useFlowAutoSave`: wiring of the debounced saver to the
 * auto-save preference — schedule on flow changes, retry when back online, send at once when the page is left,
 * flush then dispose on unmount while enabled, dispose (not flush) when switched off, and no saver while off.
 * The saver is a fake; the preference store is real.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const saver = vi.hoisted(() => ({
  created: [] as { schedule: any; flush: any; retry: any; leave: any; dispose: any }[],
}))
vi.mock("../src/state/flowAutoSave", () => ({
  createFlowAutoSaver: () => {
    const s = { schedule: vi.fn(), flush: vi.fn(async () => []), retry: vi.fn(), leave: vi.fn(), dispose: vi.fn() }
    saver.created.push(s)
    return s
  },
}))

import {
  configureBulkStorage,
  resetBulkStorageForTests,
  setBulkItem,
} from "@debate-ai/research-evidence/src/account-sync/bulk-storage"
import { useFlowAutoSave } from "../src/state/useFlowAutoSave"
import { setFlowAutoSaveMode } from "../src/state/flowAutoSaveSettings"
import type { Flow } from "../src/types/flow"
import { cleanup, renderHook, run } from "./dom-helpers"

const flows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }) as unknown as Flow)

beforeEach(() => {
  saver.created.length = 0
  localStorage.clear()
})
afterEach(cleanup)

describe("useFlowAutoSave", () => {
  it("schedules the latest flows on every change", async () => {
    const a = flows(1)
    const h = await renderHook((f: Flow[]) => useFlowAutoSave(f), a)
    expect(saver.created).toHaveLength(1)
    expect(saver.created[0].schedule).toHaveBeenLastCalledWith(a)
    const b = flows(2)
    await h.rerender(b)
    expect(saver.created[0].schedule).toHaveBeenLastCalledWith(b)
    expect(saver.created).toHaveLength(1)
  })

  it("flushes pending saves, then disposes, on unmount while enabled", async () => {
    const h = await renderHook((f: Flow[]) => useFlowAutoSave(f), flows(1))
    h.unmount()
    expect(saver.created[0].flush).toHaveBeenCalledTimes(1)
    // Disposed after the flush, so a failed last save isn't retried with old content.
    expect(saver.created[0].dispose).toHaveBeenCalledTimes(1)
    expect(saver.created[0].flush.mock.invocationCallOrder[0]).toBeLessThan(
      saver.created[0].dispose.mock.invocationCallOrder[0],
    )
  })

  it("retries failed saves when the browser comes back online, until unmounted", async () => {
    const h = await renderHook((f: Flow[]) => useFlowAutoSave(f), flows(1))
    window.dispatchEvent(new Event("online"))
    expect(saver.created[0].retry).toHaveBeenCalledTimes(1)
    h.unmount()
    window.dispatchEvent(new Event("online"))
    expect(saver.created[0].retry).toHaveBeenCalledTimes(1)
  })

  it("sends what is waiting when the page is hidden or closed, until unmounted", async () => {
    const h = await renderHook((f: Flow[]) => useFlowAutoSave(f), flows(1))
    const visibility = vi.spyOn(document, "visibilityState", "get")
    visibility.mockReturnValue("visible")
    await run(() => void document.dispatchEvent(new Event("visibilitychange")))
    expect(saver.created[0].leave).not.toHaveBeenCalled()
    visibility.mockReturnValue("hidden")
    await run(() => void document.dispatchEvent(new Event("visibilitychange")))
    expect(saver.created[0].leave).toHaveBeenCalledTimes(1)
    await run(() => void window.dispatchEvent(new Event("pagehide")))
    expect(saver.created[0].leave).toHaveBeenCalledTimes(2)
    h.unmount()
    await run(() => void window.dispatchEvent(new Event("pagehide")))
    expect(saver.created[0].leave).toHaveBeenCalledTimes(2)
    visibility.mockRestore()
  })

  it("waits for this browser to store the flows before sending them on the way out", async () => {
    let stored = () => {}
    configureBulkStorage({
      primary: {
        getMany: async () => ({}),
        set: () => new Promise<void>((resolve) => (stored = resolve)),
        remove: async () => {},
      },
    })
    try {
      await renderHook((f: Flow[]) => useFlowAutoSave(f), flows(1))
      setBulkItem("flows", "[]")
      await run(() => void window.dispatchEvent(new Event("pagehide")))
      expect(saver.created[0].leave).not.toHaveBeenCalled()
      await run(() => stored())
      expect(saver.created[0].leave).toHaveBeenCalledTimes(1)
    } finally {
      resetBulkStorageForTests()
    }
  })

  it("creates no saver while the mode is off", async () => {
    setFlowAutoSaveMode("off")
    await renderHook((f: Flow[]) => useFlowAutoSave(f), flows(1))
    expect(saver.created).toHaveLength(0)
  })

  it("disposes without flushing when auto-save is switched off, and resumes when switched on", async () => {
    await renderHook((f: Flow[]) => useFlowAutoSave(f), flows(1))
    await run(() => setFlowAutoSaveMode("off"))
    expect(saver.created[0].dispose).toHaveBeenCalledTimes(1)
    expect(saver.created[0].flush).not.toHaveBeenCalled()
    await run(() => setFlowAutoSaveMode("all"))
    expect(saver.created).toHaveLength(2)
    expect(saver.created[1].schedule).toHaveBeenCalled()
  })
})
