// @vitest-environment jsdom
/**
 * @fileoverview `useFlowSyncPolling`: the short-poll loop that folds remote
 * flow edits into local storage — enabled/flow gating, cursor advancement and
 * reset, the `onPulled` callback, error surfacing for pull and push, and
 * cleanup. Network clients are fakes; the cursor and local edit store are real.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const client = vi.hoisted(() => ({ pull: vi.fn(), push: vi.fn() }))
vi.mock("../src/flow/flow-sync-client", () => ({
  pullRemoteFlowEdits: client.pull,
  pushFlowEditToServer: client.push,
}))

import { useFlowSyncPolling } from "../src/hooks/useFlowSyncPolling"
import { listFlowEditsForFlow, clearFlowEditsForFlow } from "../src/state/flowEdits"
import type { FlowEdit } from "../src/flow/shared-flow-sync"
import { cleanup, renderHook, run } from "./dom-helpers"

const edit = (id: string, timestampMs: number, flowId = 4): FlowEdit => ({
  id,
  flowId,
  boxPath: [0],
  authorId: "a",
  content: id,
  timestampMs,
})

type Args = Parameters<typeof useFlowSyncPolling>

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  client.pull.mockReset().mockResolvedValue([])
  client.push.mockReset().mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const tick = (ms: number) => run(() => vi.advanceTimersByTimeAsync(ms))

describe("useFlowSyncPolling", () => {
  it("does not poll while disabled or without a flow", async () => {
    await renderHook((a: Args) => useFlowSyncPolling(...a), [4, undefined, {}])
    await renderHook((a: Args) => useFlowSyncPolling(...a), [undefined, undefined, { enabled: true }])
    await tick(20000)
    expect(client.pull).not.toHaveBeenCalled()
  })

  it("pulls immediately, stores new edits, advances the cursor and notifies once per non-empty pull", async () => {
    client.pull
      .mockResolvedValueOnce([edit("e1", 100), edit("e2", 300)])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([edit("e0", 50)])
    const onPulled = vi.fn()
    const h = await renderHook((a: Args) => useFlowSyncPolling(...a), [4, onPulled, { enabled: true, intervalMs: 1000, endpoint: "/x" }])
    await tick(0)
    expect(client.pull).toHaveBeenNthCalledWith(1, 4, 0, "/x")
    expect(h.result.current.status).toBe("idle")
    expect(listFlowEditsForFlow(4).map((e) => e.id).sort()).toEqual(["e1", "e2"])
    expect(onPulled).toHaveBeenCalledTimes(1)

    await tick(1000)
    expect(client.pull).toHaveBeenNthCalledWith(2, 4, 300, "/x")
    expect(onPulled).toHaveBeenCalledTimes(1)

    await tick(1000)
    expect(client.pull).toHaveBeenNthCalledWith(3, 4, 300, "/x")
    expect(onPulled).toHaveBeenCalledTimes(2)
    clearFlowEditsForFlow(4)
  })

  it("surfaces pull failures, then recovers on the next poll", async () => {
    client.pull.mockRejectedValueOnce(new Error("boom")).mockRejectedValueOnce("weird").mockResolvedValue([])
    const h = await renderHook((a: Args) => useFlowSyncPolling(...a), [4, undefined, { enabled: true, intervalMs: 1000 }])
    await tick(0)
    expect(h.result.current).toMatchObject({ status: "error", lastError: "boom" })
    await tick(1000)
    expect(h.result.current.lastError).toBe("Flow sync pull failed.")
    await tick(1000)
    expect(h.result.current).toMatchObject({ status: "idle", lastError: null })
  })

  it("restarts from cursor 0 when the flow changes and stops polling on unmount", async () => {
    client.pull.mockResolvedValueOnce([edit("a", 900)]).mockResolvedValue([])
    const h = await renderHook((a: Args) => useFlowSyncPolling(...a), [4, undefined, { enabled: true, intervalMs: 1000 }])
    await tick(0)
    await h.rerender([5, undefined, { enabled: true, intervalMs: 1000 }])
    await tick(0)
    expect(client.pull).toHaveBeenLastCalledWith(5, 0, undefined)
    h.unmount()
    client.pull.mockClear()
    await tick(5000)
    expect(client.pull).not.toHaveBeenCalled()
    clearFlowEditsForFlow(4)
  })

  it("ignores a pull that resolves after the effect was torn down", async () => {
    let resolve!: (v: FlowEdit[]) => void
    client.pull.mockReturnValueOnce(new Promise<FlowEdit[]>((r) => (resolve = r)))
    const onPulled = vi.fn()
    const h = await renderHook((a: Args) => useFlowSyncPolling(...a), [8, onPulled, { enabled: true }])
    h.unmount()
    await run(() => resolve([edit("late", 1, 8)]))
    expect(onPulled).not.toHaveBeenCalled()
    expect(listFlowEditsForFlow(8)).toEqual([])
  })

  it("pushEdit sends the edit and reports failures without throwing", async () => {
    const h = await renderHook((a: Args) => useFlowSyncPolling(...a), [4, undefined, { endpoint: "/e" }])
    const e = edit("p", 1)
    await run(() => h.result.current.pushEdit(e))
    expect(client.push).toHaveBeenCalledWith(e, "/e")
    expect(h.result.current.lastError).toBeNull()
    client.push.mockRejectedValueOnce(new Error("nope"))
    await run(() => h.result.current.pushEdit(e))
    expect(h.result.current).toMatchObject({ status: "error", lastError: "nope" })
    client.push.mockRejectedValueOnce(42)
    await run(() => h.result.current.pushEdit(e))
    expect(h.result.current.lastError).toBe("Flow sync push failed.")
  })
})
