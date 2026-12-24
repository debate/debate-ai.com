// @vitest-environment jsdom
/**
 * @fileoverview Behavior of `useStrategyRecommendations`: local-first history,
 * the once-per-page account merge (remote-only records adopted, local-only
 * records pushed up), best-effort account sync for each mutation, trimming past
 * the per-matchup cap, and cross-tab refresh. The account client is mocked and
 * each test re-imports the hook so its module-level "signed in" flag starts fresh.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import type { StrategyRecommendationRecord } from "../src/state/strategyRecommendations"

const list = vi.fn()
const save = vi.fn()
const remove = vi.fn()

vi.mock("../src/round/strategy-recommendations-client", () => ({
  listSavedStrategyRecommendations: (...args: unknown[]) => list(...args),
  saveStrategyRecommendationToAccount: (...args: unknown[]) => save(...args),
  deleteSavedStrategyRecommendationFromAccount: (...args: unknown[]) => remove(...args),
}))

const KEY = "strategyRecommendations"

const rec = (id: string, matchupId: string, generatedAt: number): StrategyRecommendationRecord => ({
  id,
  matchupId,
  generatedAt,
  recommendation: { summary: id } as unknown as StrategyRecommendationRecord["recommendation"],
})

const input = (matchupId: string, generatedAt: number) => {
  const { id: _id, ...rest } = rec("x", matchupId, generatedAt)
  return rest
}

const stored = (): StrategyRecommendationRecord[] => JSON.parse(localStorage.getItem(KEY) ?? "[]")

async function load() {
  vi.resetModules()
  const helpers = await import("./dom-helpers")
  const mod = await import("../src/hooks/useStrategyRecommendations")
  return { ...helpers, useStrategyRecommendations: mod.useStrategyRecommendations }
}

beforeEach(() => {
  localStorage.clear()
  list.mockReset().mockResolvedValue(null)
  save.mockReset().mockResolvedValue(undefined)
  remove.mockReset().mockResolvedValue(undefined)
})

afterEach(async () => {
  const { cleanup } = await import("./dom-helpers")
  cleanup()
})

describe("useStrategyRecommendations settled", () => {
  it("is not settled until the account merge finishes, then settled whatever it found", async () => {
    let finish!: (records: StrategyRecommendationRecord[] | null) => void
    list.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const { renderHook, flush, run, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    await flush()
    expect(hook.result.current.groups).toEqual([])
    expect(hook.result.current.settled).toBe(false)
    await run(() => finish(null))
    await flush()
    expect(hook.result.current.settled).toBe(true)
    expect(hook.result.current.synced).toBe(false)
  })

  it("is settled after a failed account load", async () => {
    list.mockRejectedValue(new Error("offline"))
    const { renderHook, flush, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    await flush()
    expect(hook.result.current.settled).toBe(true)
    expect(hook.result.current.synced).toBe(false)
  })
})

describe("useStrategyRecommendations signed out", () => {
  it("groups stored history by matchup, newest first, and is not synced", async () => {
    localStorage.setItem(KEY, JSON.stringify([rec("a", "m2", 1), rec("b", "m1", 1), rec("c", "m1", 5)]))
    const { renderHook, flush, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    await flush()
    expect(hook.result.current.synced).toBe(false)
    expect(hook.result.current.groups?.map((g) => [g.matchupId, g.recommendations.map((r) => r.id)])).toEqual([
      ["m1", ["c", "b"]],
      ["m2", ["a"]],
    ])
  })

  it("appends, deletes and clears history locally without touching the account", async () => {
    const { renderHook, flush, run, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    await flush()

    await run(() => hook.result.current.appendRecommendation(input("m1", 10)))
    await run(() => hook.result.current.appendRecommendation(input("m1", 20)))
    await run(() => hook.result.current.appendRecommendation(input("m2", 30)))
    expect(hook.result.current.groups?.map((g) => g.recommendations.length)).toEqual([2, 1])

    const first = hook.result.current.groups![0].recommendations[0].id
    await run(() => hook.result.current.deleteRecommendation(first))
    expect(stored().some((r) => r.id === first)).toBe(false)
    expect(stored()).toHaveLength(2)

    await run(() => hook.result.current.deleteMatchupHistory("m2"))
    expect(stored().map((r) => r.matchupId)).toEqual(["m1"])
    expect(hook.result.current.groups?.map((g) => g.matchupId)).toEqual(["m1"])

    expect(save).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
  })

  it("leaves the view alone when clearing a matchup that has no history", async () => {
    const { renderHook, flush, run, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    await flush()
    const before = hook.result.current.groups
    await run(() => hook.result.current.deleteMatchupHistory("nope"))
    expect(hook.result.current.groups).toBe(before)
  })

  it("ignores an AI case choice for a recommendation that was never stored", async () => {
    const { renderHook, flush, run, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    await flush()
    const before = hook.result.current.groups
    await run(() => hook.result.current.setAiCaseChoice("missing", { winner: "aff" } as never))
    expect(hook.result.current.groups).toBe(before)
    expect(save).not.toHaveBeenCalled()
  })

  it("refreshes when another tab changes the history, and ignores unrelated storage keys", async () => {
    const { renderHook, flush, run, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    await flush()
    expect(hook.result.current.groups).toEqual([])

    localStorage.setItem(KEY, JSON.stringify([rec("remote-tab", "m1", 1)]))
    await run(() => window.dispatchEvent(new StorageEvent("storage", { key: "somethingElse" })))
    expect(hook.result.current.groups).toEqual([])

    await run(() => window.dispatchEvent(new StorageEvent("storage", { key: KEY })))
    expect(hook.result.current.groups?.[0].recommendations[0].id).toBe("remote-tab")

    localStorage.clear()
    await run(() => window.dispatchEvent(new StorageEvent("storage", { key: null })))
    expect(hook.result.current.groups).toEqual([])
  })

  it("stops listening for storage events once unmounted", async () => {
    const { renderHook, flush, run, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    await flush()
    hook.unmount()
    localStorage.setItem(KEY, JSON.stringify([rec("late", "m1", 1)]))
    await run(() => window.dispatchEvent(new StorageEvent("storage", { key: KEY })))
    expect(hook.result.current.groups).toEqual([])
  })
})

describe("useStrategyRecommendations signed in", () => {
  it("adopts remote-only records and pushes local-only records up, keeping shared ones as they are", async () => {
    localStorage.setItem(KEY, JSON.stringify([rec("both", "m1", 1), rec("local-only", "m1", 2)]))
    list.mockResolvedValue([rec("both", "m1", 1), rec("remote-only", "m2", 3)])
    const { renderHook, flush, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    await flush()

    expect(hook.result.current.synced).toBe(true)
    expect(stored().map((r) => r.id).sort()).toEqual(["both", "local-only", "remote-only"])
    expect(hook.result.current.groups?.flatMap((g) => g.recommendations.map((r) => r.id)).sort()).toEqual([
      "both",
      "local-only",
      "remote-only",
    ])
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0]).toMatchObject({ id: "local-only" })
  })

  it("fetches the account once however many components mount the hook", async () => {
    const { renderHook, flush, useStrategyRecommendations } = await load()
    await renderHook(() => useStrategyRecommendations())
    await renderHook(() => useStrategyRecommendations())
    await flush()
    expect(list).toHaveBeenCalledTimes(1)
  })

  it("stays local-only and unsynced when the account fetch fails", async () => {
    list.mockRejectedValue(new Error("offline"))
    localStorage.setItem(KEY, JSON.stringify([rec("a", "m1", 1)]))
    const { renderHook, flush, run, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    await flush()
    expect(hook.result.current.synced).toBe(false)
    await run(() => hook.result.current.deleteRecommendation("a"))
    expect(remove).not.toHaveBeenCalled()
  })

  it("pushes an appended record and removes the ids trimmed past the 20-per-matchup cap", async () => {
    list.mockResolvedValue([])
    const old = Array.from({ length: 20 }, (_, i) => rec(`old-${i}`, "m1", i + 1))
    localStorage.setItem(KEY, JSON.stringify(old))
    const { renderHook, flush, run, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    await flush()
    save.mockClear()

    await run(() => hook.result.current.appendRecommendation(input("m1", 1000)))

    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0]).toMatchObject({ matchupId: "m1", generatedAt: 1000 })
    expect(remove.mock.calls.map((c) => c[0])).toEqual(["old-0"])
    expect(stored().filter((r) => r.matchupId === "m1")).toHaveLength(20)
  })

  it("mirrors single deletes, matchup clears and AI case choices to the account", async () => {
    list.mockResolvedValue([])
    localStorage.setItem(KEY, JSON.stringify([rec("a", "m1", 1), rec("b", "m1", 2), rec("c", "m2", 3)]))
    const { renderHook, flush, run, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    await flush()
    save.mockClear()

    await run(() => hook.result.current.deleteRecommendation("c"))
    expect(remove.mock.calls.map((c) => c[0])).toEqual(["c"])

    remove.mockClear()
    await run(() => hook.result.current.deleteMatchupHistory("m1"))
    expect(remove.mock.calls.map((c) => c[0])).toEqual(["b", "a"])

    localStorage.setItem(KEY, JSON.stringify([rec("d", "m3", 4)]))
    const choice = { winner: "neg" } as never
    await run(() => hook.result.current.setAiCaseChoice("d", choice))
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0]).toMatchObject({ id: "d", aiCaseChoice: choice })
    expect(stored()[0].aiCaseChoice).toEqual(choice)
  })

  it("keeps working locally when an account write rejects", async () => {
    list.mockResolvedValue([])
    save.mockRejectedValue(new Error("500"))
    remove.mockRejectedValue(new Error("500"))
    const { renderHook, flush, run, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    await flush()
    await run(() => hook.result.current.appendRecommendation(input("m1", 1)))
    const id = stored()[0].id
    await run(() => hook.result.current.deleteRecommendation(id))
    expect(stored()).toEqual([])
  })
})

describe("useStrategyRecommendations deletes the account hasn't confirmed", () => {
  const PENDING = "strategyRecommendations:pendingAccountDeletes"
  const pending = () => JSON.parse(localStorage.getItem(PENDING) ?? "[]")

  async function open() {
    const { renderHook, flush, run, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    return { hook, flush, run }
  }

  it("doesn't adopt back a recommendation deleted during the account merge, and deletes it", async () => {
    localStorage.setItem(KEY, JSON.stringify([rec("a", "m1", 1), rec("b", "m1", 2)]))
    let finish!: (records: StrategyRecommendationRecord[]) => void
    list.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const { hook, flush, run } = await open()
    await run(() => hook.result.current.deleteRecommendation("a"))
    expect(remove).not.toHaveBeenCalled()

    await run(() => finish([rec("a", "m1", 1), rec("b", "m1", 2)]))
    await flush()
    expect(stored().map((r) => r.id)).toEqual(["b"])
    expect(remove.mock.calls.map((c) => c[0])).toEqual(["a"])
    expect(pending()).toEqual([])
  })

  it("retries a failed matchup clear on the next page load, then forgets it", async () => {
    const records = [rec("a", "m1", 1), rec("b", "m1", 2)]
    localStorage.setItem(KEY, JSON.stringify(records))
    list.mockResolvedValue(records)
    remove.mockRejectedValue(new Error("503"))
    const first = await open()
    await first.flush()
    await first.run(() => first.hook.result.current.deleteMatchupHistory("m1"))
    await first.flush()
    expect(pending().sort()).toEqual(["a", "b"])

    remove.mockReset().mockResolvedValue(undefined)
    const second = await open()
    await second.flush()
    expect(stored()).toEqual([])
    expect(remove.mock.calls.map((c) => c[0]).sort()).toEqual(["a", "b"])
    expect(pending()).toEqual([])
  })

  it("doesn't adopt back a recommendation trimmed by the cap whose delete failed", async () => {
    const old = Array.from({ length: 20 }, (_, i) => rec(`old-${i}`, "m1", i + 1))
    localStorage.setItem(KEY, JSON.stringify(old))
    list.mockResolvedValue(old)
    remove.mockRejectedValue(new Error("503"))
    const first = await open()
    await first.flush()
    await first.run(() => first.hook.result.current.appendRecommendation(input("m1", 1000)))
    await first.flush()

    await (await open()).flush()
    expect(stored()).toHaveLength(20)
    expect(stored().some((r) => r.id === "old-0")).toBe(false)
  })

  it("records nothing once the account said nobody is signed in", async () => {
    localStorage.setItem(KEY, JSON.stringify([rec("a", "m1", 1)]))
    const { hook, flush, run } = await open()
    await flush()
    await run(() => hook.result.current.deleteRecommendation("a"))
    expect(localStorage.getItem(PENDING)).toBeNull()
  })
})
