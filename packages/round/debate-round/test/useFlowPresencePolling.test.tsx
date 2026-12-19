// @vitest-environment jsdom
/**
 * @fileoverview `useFlowPresencePolling`: heartbeat + presence pull loop —
 * gating on enabled/flow/author, excluding self and stale collaborators,
 * trimming the author id, error surfacing and teardown. The network clients
 * are fakes; presence filtering and the local merge are real.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const client = vi.hoisted(() => ({ pull: vi.fn(), push: vi.fn() }))
vi.mock("../src/flow/flow-presence-client", () => ({
  pullFlowPresence: client.pull,
  pushFlowPresenceHeartbeat: client.push,
}))

import { useFlowPresencePolling } from "../src/hooks/useFlowPresencePolling"
import { listFlowPresenceHeartbeats } from "../src/state/flowPresence"
import { cleanup, renderHook, run } from "./dom-helpers"

type Args = Parameters<typeof useFlowPresencePolling>
const NOW = 1_700_000_000_000

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  localStorage.clear()
  client.pull.mockReset().mockResolvedValue([])
  client.push.mockReset().mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const tick = (ms: number) => run(() => vi.advanceTimersByTimeAsync(ms))

describe("useFlowPresencePolling", () => {
  it.each([
    ["disabled", [3, "me", {}]],
    ["no flow", [undefined, "me", { enabled: true }]],
    ["blank author", [3, "   ", { enabled: true }]],
  ] as [string, Args][])("stays idle when %s", async (_l, args) => {
    const h = await renderHook((a: Args) => useFlowPresencePolling(...a), args)
    await tick(10000)
    expect(client.push).not.toHaveBeenCalled()
    expect(client.pull).not.toHaveBeenCalled()
    expect(h.result.current).toEqual({ status: "idle", lastError: null, activeEditors: [] })
  })

  it("heartbeats as the trimmed author, then lists other fresh editors most recent first", async () => {
    client.pull.mockResolvedValue([
      { flowId: 3, authorId: "me", lastSeenAt: NOW },
      { flowId: 3, authorId: "old", lastSeenAt: NOW - 60_000 },
      { flowId: 3, authorId: "bob", lastSeenAt: NOW - 1000 },
      { flowId: 3, authorId: "amy", lastSeenAt: NOW - 100 },
      { flowId: 9, authorId: "other-flow", lastSeenAt: NOW },
    ])
    const h = await renderHook((a: Args) => useFlowPresencePolling(...a), [3, "  me ", { enabled: true, endpoint: "/p" }])
    await tick(0)
    expect(client.push).toHaveBeenCalledWith({ flowId: 3, authorId: "me", lastSeenAt: NOW }, "/p")
    expect(client.pull).toHaveBeenCalledWith(3, "/p")
    expect(h.result.current.status).toBe("idle")
    expect(h.result.current.activeEditors.map((e) => e.authorId)).toEqual(["amy", "bob"])
    expect(listFlowPresenceHeartbeats().some((b) => b.authorId === "bob")).toBe(true)
  })

  it("polls again on the interval", async () => {
    await renderHook((a: Args) => useFlowPresencePolling(...a), [3, "me", { enabled: true, intervalMs: 500 }])
    await tick(0)
    await tick(1000)
    expect(client.push).toHaveBeenCalledTimes(3)
  })

  it("surfaces failures from the push or the pull and recovers", async () => {
    client.push.mockRejectedValueOnce(new Error("push down")).mockResolvedValueOnce(undefined).mockResolvedValue(undefined)
    client.pull.mockRejectedValueOnce("opaque").mockResolvedValue([])
    const h = await renderHook((a: Args) => useFlowPresencePolling(...a), [3, "me", { enabled: true, intervalMs: 1000 }])
    await tick(0)
    expect(h.result.current).toMatchObject({ status: "error", lastError: "push down" })
    await tick(1000)
    expect(h.result.current.lastError).toBe("Flow presence sync failed.")
    await tick(1000)
    expect(h.result.current).toMatchObject({ status: "idle", lastError: null })
  })

  it("clears the editors when polling is turned off and ignores late responses after unmount", async () => {
    client.pull.mockResolvedValue([{ flowId: 3, authorId: "bob", lastSeenAt: NOW }])
    const h = await renderHook((a: Args) => useFlowPresencePolling(...a), [3, "me", { enabled: true }])
    await tick(0)
    expect(h.result.current.activeEditors).toHaveLength(1)
    await h.rerender([3, "me", { enabled: false }])
    expect(h.result.current.activeEditors).toEqual([])

    let resolve!: (v: unknown[]) => void
    client.pull.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    const h2 = await renderHook((a: Args) => useFlowPresencePolling(...a), [3, "me", { enabled: true }])
    await tick(0)
    h2.unmount()
    await run(() => resolve([{ flowId: 3, authorId: "late", lastSeenAt: NOW }]))
    expect(listFlowPresenceHeartbeats().some((b) => b.authorId === "late")).toBe(false)
  })
})
