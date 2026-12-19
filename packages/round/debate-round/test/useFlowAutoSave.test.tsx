// @vitest-environment jsdom
/**
 * @fileoverview `useFlowAutoSave`: wiring of the debounced saver to the
 * auto-save preference — schedule on flow changes, flush on unmount while
 * enabled, dispose (not flush) when switched off, and no saver while off.
 * The saver is a fake; the preference store is real.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const saver = vi.hoisted(() => ({
  created: [] as { schedule: any; flush: any; dispose: any }[],
}))
vi.mock("../src/state/flowAutoSave", () => ({
  createFlowAutoSaver: () => {
    const s = { schedule: vi.fn(), flush: vi.fn(async () => []), dispose: vi.fn() }
    saver.created.push(s)
    return s
  },
}))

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

  it("flushes pending saves on unmount while enabled", async () => {
    const h = await renderHook((f: Flow[]) => useFlowAutoSave(f), flows(1))
    h.unmount()
    expect(saver.created[0].flush).toHaveBeenCalledTimes(1)
    expect(saver.created[0].dispose).not.toHaveBeenCalled()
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
