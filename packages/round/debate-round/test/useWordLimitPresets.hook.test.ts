// @vitest-environment jsdom
/**
 * @fileoverview Behavior tests for the `useWordLimitPresets` hook itself:
 * local-first state, the one-time account load, same-tab and cross-tab
 * refresh, and best-effort account op sync. The settings client is mocked;
 * each test re-imports the hook so its module-level "signed in" flag and
 * deduped account fetch start fresh.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const fetchUserSettings = vi.fn()
const saveWordLimitPresetOp = vi.fn()

vi.mock("../src/round/user-settings-client", () => ({
  fetchUserSettings: (...args: unknown[]) => fetchUserSettings(...args),
  saveWordLimitPresetOp: (...args: unknown[]) => saveWordLimitPresetOp(...args),
}))

const KEY = "word-limit-presets"

async function load() {
  vi.resetModules()
  const helpers = await import("./dom-helpers")
  const mod = await import("../src/hooks/useWordLimitPresets")
  return { ...helpers, useWordLimitPresets: mod.useWordLimitPresets }
}

beforeEach(() => {
  localStorage.clear()
  fetchUserSettings.mockReset().mockResolvedValue(null)
  saveWordLimitPresetOp.mockReset().mockResolvedValue({})
})

afterEach(async () => {
  const { cleanup } = await import("./dom-helpers")
  cleanup()
})

describe("useWordLimitPresets", () => {
  it("starts empty and loaded when nothing is stored and the user is signed out", async () => {
    const { renderHook, flush, useWordLimitPresets } = await load()
    const hook = await renderHook(() => useWordLimitPresets())
    await flush()
    expect(hook.result.current.loaded).toBe(true)
    expect(hook.result.current.presets).toEqual([])
    expect(fetchUserSettings).toHaveBeenCalledTimes(1)
  })

  it("reads valid stored presets and ignores corrupt or invalid ones", async () => {
    localStorage.setItem(KEY, JSON.stringify([{ name: "AC", wordLimit: 1500 }]))
    let ctx = await load()
    let hook = await ctx.renderHook(() => ctx.useWordLimitPresets())
    await ctx.flush()
    expect(hook.result.current.presets).toEqual([{ name: "AC", wordLimit: 1500 }])
    ctx.cleanup()

    localStorage.setItem(KEY, "{not json")
    ctx = await load()
    hook = await ctx.renderHook(() => ctx.useWordLimitPresets())
    await ctx.flush()
    expect(hook.result.current.presets).toEqual([])
    ctx.cleanup()

    localStorage.setItem(KEY, JSON.stringify([{ name: "AC", wordLimit: -4 }]))
    ctx = await load()
    hook = await ctx.renderHook(() => ctx.useWordLimitPresets())
    await ctx.flush()
    expect(hook.result.current.presets).toEqual([])
  })

  it("adds, rejects duplicates (case-insensitive), updates and removes presets, persisting each change", async () => {
    const { renderHook, run, flush, useWordLimitPresets } = await load()
    const hook = await renderHook(() => useWordLimitPresets())
    await flush()

    let ok = false
    await run(() => {
      ok = hook.result.current.addPreset("  1AC ", 1200)
    })
    expect(ok).toBe(true)
    expect(hook.result.current.presets).toEqual([{ name: "1AC", wordLimit: 1200 }])
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual([{ name: "1AC", wordLimit: 1200 }])

    await run(() => {
      ok = hook.result.current.addPreset("1ac", 900)
    })
    expect(ok).toBe(false)
    expect(hook.result.current.presets).toHaveLength(1)

    await run(() => hook.result.current.updatePreset("1Ac", 1300))
    expect(hook.result.current.presets).toEqual([{ name: "1AC", wordLimit: 1300 }])

    await run(() => hook.result.current.updatePreset("missing", 5))
    expect(hook.result.current.presets).toEqual([{ name: "1AC", wordLimit: 1300 }])

    await run(() => hook.result.current.removePreset("1ac"))
    expect(hook.result.current.presets).toEqual([])
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual([])
  })

  it("refuses to add past the capacity limit", async () => {
    const full = Array.from({ length: 50 }, (_, i) => ({ name: `S${i}`, wordLimit: 100 + i }))
    localStorage.setItem(KEY, JSON.stringify(full))
    const { renderHook, run, flush, useWordLimitPresets } = await load()
    const hook = await renderHook(() => useWordLimitPresets())
    await flush()
    expect(hook.result.current.presets).toHaveLength(50)
    let ok = true
    await run(() => {
      ok = hook.result.current.addPreset("EXTRA", 100)
    })
    expect(ok).toBe(false)
    expect(hook.result.current.presets).toHaveLength(50)
  })

  it("does not call the account while signed out", async () => {
    const { renderHook, run, flush, useWordLimitPresets } = await load()
    const hook = await renderHook(() => useWordLimitPresets())
    await flush()
    await run(() => {
      hook.result.current.addPreset("AC", 500)
    })
    expect(saveWordLimitPresetOp).not.toHaveBeenCalled()
  })

  it("adopts the account's list once loaded and syncs single ops afterwards", async () => {
    fetchUserSettings.mockResolvedValue({ wordLimitPresets: [{ name: "NC", wordLimit: 800 }] })
    const { renderHook, run, flush, useWordLimitPresets } = await load()
    const hook = await renderHook(() => useWordLimitPresets())
    await flush(5)
    expect(hook.result.current.presets).toEqual([{ name: "NC", wordLimit: 800 }])

    await run(() => {
      hook.result.current.addPreset("2NC", 900)
    })
    expect(saveWordLimitPresetOp).toHaveBeenLastCalledWith({ addWordLimitPreset: { name: "2NC", wordLimit: 900 } })
    await run(() => hook.result.current.updatePreset("NC", 850))
    expect(saveWordLimitPresetOp).toHaveBeenLastCalledWith({ updateWordLimitPreset: { name: "NC", wordLimit: 850 } })
    await run(() => hook.result.current.removePreset("2NC"))
    expect(saveWordLimitPresetOp).toHaveBeenLastCalledWith({ removeWordLimitPreset: "2NC" })
  })

  it("keeps working locally when an account op sync fails", async () => {
    fetchUserSettings.mockResolvedValue({})
    saveWordLimitPresetOp.mockRejectedValue(new Error("offline"))
    const { renderHook, run, flush, useWordLimitPresets } = await load()
    const hook = await renderHook(() => useWordLimitPresets())
    await flush(5)
    await run(() => {
      hook.result.current.addPreset("AC", 500)
    })
    expect(saveWordLimitPresetOp).toHaveBeenCalledTimes(1)
    expect(hook.result.current.presets).toEqual([{ name: "AC", wordLimit: 500 }])
  })

  it("keeps a preset whose save failed through a reload, and sends it again", async () => {
    fetchUserSettings.mockResolvedValue({ wordLimitPresets: [{ name: "NC", wordLimit: 800 }], accountId: "u1" })
    saveWordLimitPresetOp.mockRejectedValueOnce(new Error("offline"))
    const first = await load()
    const before = await first.renderHook(() => first.useWordLimitPresets())
    await first.flush(5)
    await first.run(() => {
      before.result.current.addPreset("AC", 500)
    })
    first.cleanup()

    const second = await load()
    const after = await second.renderHook(() => second.useWordLimitPresets())
    await second.flush(5)
    expect(after.result.current.presets).toEqual([
      { name: "NC", wordLimit: 800 },
      { name: "AC", wordLimit: 500 },
    ])
    expect(saveWordLimitPresetOp).toHaveBeenCalledTimes(2)
    expect(saveWordLimitPresetOp).toHaveBeenLastCalledWith({ addWordLimitPreset: { name: "AC", wordLimit: 500 } })
    expect(localStorage.getItem("word-limit-presets:pendingAccountChanges")).toBeNull()
  })

  it("keeps local presets when the account load fails, and loads only once across instances", async () => {
    localStorage.setItem(KEY, JSON.stringify([{ name: "AC", wordLimit: 1500 }]))
    fetchUserSettings.mockRejectedValue(new Error("boom"))
    const { renderHook, flush, useWordLimitPresets } = await load()
    const a = await renderHook(() => useWordLimitPresets())
    const b = await renderHook(() => useWordLimitPresets())
    await flush(5)
    expect(a.result.current.presets).toEqual([{ name: "AC", wordLimit: 1500 }])
    expect(b.result.current.presets).toEqual([{ name: "AC", wordLimit: 1500 }])
    expect(fetchUserSettings).toHaveBeenCalledTimes(1)
  })

  it("keeps sibling instances and other tabs in sync", async () => {
    const { renderHook, run, flush, useWordLimitPresets } = await load()
    const a = await renderHook(() => useWordLimitPresets())
    const b = await renderHook(() => useWordLimitPresets())
    await flush()

    await run(() => {
      a.result.current.addPreset("AC", 1000)
    })
    expect(b.result.current.presets).toEqual([{ name: "AC", wordLimit: 1000 }])

    localStorage.setItem(KEY, JSON.stringify([{ name: "OTHER", wordLimit: 10 }]))
    await run(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }))
    })
    expect(a.result.current.presets).toEqual([{ name: "AC", wordLimit: 1000 }])
    await run(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: KEY }))
    })
    expect(a.result.current.presets).toEqual([{ name: "OTHER", wordLimit: 10 }])
    expect(b.result.current.presets).toEqual([{ name: "OTHER", wordLimit: 10 }])
  })

  it("puts the account's list back when it refuses an add, and reports it to every instance", async () => {
    const theirs = [{ name: "ac", wordLimit: 700 }]
    fetchUserSettings.mockResolvedValueOnce({ wordLimitPresets: [], accountId: "u1" })
    fetchUserSettings.mockResolvedValue({ wordLimitPresets: theirs, accountId: "u1" })
    saveWordLimitPresetOp.mockRejectedValueOnce(Object.assign(new Error("Taken."), { status: 400 }))
    const { renderHook, run, flush, useWordLimitPresets } = await load()
    const a = await renderHook(() => useWordLimitPresets())
    const b = await renderHook(() => useWordLimitPresets())
    await flush(5)
    await run(() => {
      a.result.current.addPreset("AC", 500)
    })
    await flush(5)
    for (const { result } of [a, b]) {
      expect(result.current.presets).toEqual(theirs)
      expect(result.current.refusals).toEqual([{ name: "AC", kind: "add", reason: "Taken." }])
    }
    await run(() => a.result.current.dismissRefusals())
    expect(b.result.current.refusals).toEqual([])
  })
})
