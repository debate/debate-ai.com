/** @vitest-environment jsdom */
/**
 * @fileoverview `useToolRecordSync`: mirroring follows the session, the
 * account merge runs once per tab (and again on `resync`), every collection
 * is baselined as it is merged, the background watcher's flushes fold into
 * the status list, and signing out tears all of it down.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { flush, renderHook, type RenderedHook } from "../../helpers/render-hook"

const session = vi.hoisted(() => ({
  current: { isAuthenticated: false, isLoading: false } as {
    isAuthenticated: boolean
    isLoading: boolean
    user?: { id: string } | null
  },
}))
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => session.current }))

vi.mock("@debate-ai/research-evidence/src/account-sync/toolRecordCollections", () => ({
  TOOL_RECORD_COLLECTIONS: [{ key: "drillSets" }, { key: "judgeDecisions" }],
}))

const mirror = vi.hoisted(() => ({
  beginToolRecordPrefetch: vi.fn(),
  endToolRecordPrefetch: vi.fn(),
  hydrateToolRecords: vi.fn(),
  setToolRecordSyncEnabled: vi.fn(),
}))
vi.mock("@debate-ai/research-evidence/src/account-sync/tool-record-mirror", () => mirror)

type Flushed = { collection: string; pushed: number; error?: string }
const autoSync = vi.hoisted(() => ({
  listToolRecordChangesOnClose: vi.fn<() => () => void>(),
  rememberMergedToolRecords: vi.fn(),
  markToolRecordsSynced: vi.fn(),
  notePendingToolRecordChanges: vi.fn(),
  rememberOpenedToolRecords: vi.fn(),
  resetToolRecordAutoSync: vi.fn(),
  startToolRecordAutoSync: vi.fn<(onFlush: (results: Flushed[]) => void) => () => void>(),
  stopToolRecordAutoSync: vi.fn(),
  toolRecordsBeforeMerge: vi.fn<(key: string) => ReadonlyMap<string, string> | undefined>(),
}))
vi.mock("@debate-ai/research-evidence/src/account-sync/tool-record-auto-sync", () => autoSync)

const signIn = vi.hoisted(() => ({ setSignedIn: vi.fn() }))
vi.mock("@debate-ai/research-evidence/src/account-sync/sign-in-prompt", () => signIn)

import { useToolRecordSync } from "../../../src/lib/hooks/useToolRecordSync"
import {
  PENDING_TOOL_RECORD_CHANGES_KEY,
  readPendingToolRecordChanges,
  updatePendingToolRecordChanges,
} from "@debate-ai/research-evidence/src/account-sync/pending-tool-record-changes"
import { getToolSyncSnapshot } from "../../../src/lib/tools/tool-sync-store"
import {
  getToolRecordPullStatus,
  resetToolRecordPull,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-pull-state"

let rendered: RenderedHook<ReturnType<typeof useToolRecordSync>, undefined> | null = null
let onFlush: ((results: Flushed[]) => void) | null = null
const stopWatcher = vi.fn()
const stopListing = vi.fn()

beforeEach(() => {
  sessionStorage.clear()
  vi.clearAllMocks()
  session.current = { isAuthenticated: false, isLoading: false }
  mirror.hydrateToolRecords.mockImplementation(async (collection: string) => ({
    collection,
    adopted: 1,
    pushed: 0,
    synced: true,
  }))
  autoSync.listToolRecordChangesOnClose.mockReturnValue(stopListing)
  autoSync.startToolRecordAutoSync.mockImplementation((callback) => {
    onFlush = callback
    return stopWatcher
  })
})

afterEach(async () => {
  await rendered?.unmount()
  rendered = null
  onFlush = null
  resetToolRecordPull()
})

async function render() {
  rendered = await renderHook(() => useToolRecordSync())
  await flush()
  return rendered
}

describe("useToolRecordSync", () => {
  it("stays off and unreconciled while signed out", async () => {
    const { result } = await render()
    expect(result.current).toMatchObject({ enabled: false, reconciled: false, results: [] })
    expect(mirror.setToolRecordSyncEnabled).toHaveBeenLastCalledWith(false)
    expect(signIn.setSignedIn).toHaveBeenLastCalledWith(false)
    expect(autoSync.resetToolRecordAutoSync).toHaveBeenCalled()
    expect(mirror.hydrateToolRecords).not.toHaveBeenCalled()
  })

  it("waits for the session to finish loading before merging", async () => {
    session.current = { isAuthenticated: true, isLoading: true }
    const { result } = await render()
    expect(mirror.hydrateToolRecords).not.toHaveBeenCalled()
    expect(result.current.reconciled).toBe(false)
  })

  it("remembers the stores while the session loads, and hands each merge its copy", async () => {
    const before = new Map([["set-1", "{}"]])
    autoSync.toolRecordsBeforeMerge.mockImplementation((key) => (key === "drillSets" ? before : undefined))
    session.current = { isAuthenticated: false, isLoading: true }
    const hook = await render()
    expect(autoSync.rememberOpenedToolRecords).toHaveBeenCalledTimes(1)
    // Not forgotten by the signed-out reset that also runs while the session loads.
    expect(autoSync.rememberOpenedToolRecords.mock.invocationCallOrder[0]).toBeGreaterThan(
      autoSync.resetToolRecordAutoSync.mock.invocationCallOrder.at(-1)!,
    )

    autoSync.resetToolRecordAutoSync.mockClear()
    session.current = { isAuthenticated: true, isLoading: false, user: { id: "user-1" } }
    await hook.rerender(undefined)
    await flush()
    expect(autoSync.resetToolRecordAutoSync).not.toHaveBeenCalled()
    expect(mirror.hydrateToolRecords.mock.calls.map(([key, options]) => [key, options.before])).toEqual([
      ["drillSets", before],
      ["judgeDecisions", undefined],
    ])
    autoSync.toolRecordsBeforeMerge.mockReset()
  })

  it("forgets the remembered stores once the session turns out signed out", async () => {
    session.current = { isAuthenticated: false, isLoading: true }
    const hook = await render()
    autoSync.resetToolRecordAutoSync.mockClear()
    session.current = { isAuthenticated: false, isLoading: false }
    await hook.rerender(undefined)
    expect(autoSync.resetToolRecordAutoSync).toHaveBeenCalled()
  })

  it("merges every collection once, baselining each, then starts the watcher", async () => {
    session.current = { isAuthenticated: true, isLoading: false }
    const { result } = await render()

    expect(mirror.setToolRecordSyncEnabled).toHaveBeenCalledWith(true)
    expect(mirror.beginToolRecordPrefetch).toHaveBeenCalledTimes(1)
    expect(mirror.hydrateToolRecords.mock.calls.map(([key]) => key)).toEqual(["drillSets", "judgeDecisions"])
    expect(autoSync.markToolRecordsSynced.mock.calls.map(([key]) => key)).toEqual(["drillSets", "judgeDecisions"])
    expect(result.current.reconciled).toBe(true)
    expect(result.current.results.map((entry) => entry.collection)).toEqual(["drillSets", "judgeDecisions"])
    expect(autoSync.startToolRecordAutoSync).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem("toolRecordSyncHydratedAt")).not.toBeNull()
    expect(getToolSyncSnapshot()).toMatchObject({ enabled: true, reconciled: true })
  })

  it("passes the signed-in account's id to every merge, and none without one", async () => {
    session.current = { isAuthenticated: true, isLoading: false, user: { id: "user-1" } }
    await render()
    expect(mirror.hydrateToolRecords.mock.calls).toEqual([
      ["drillSets", { accountId: "user-1", onMerged: expect.any(Function) }],
      ["judgeDecisions", { accountId: "user-1", onMerged: expect.any(Function) }],
    ])

    await rendered?.unmount()
    rendered = null
    vi.clearAllMocks()
    sessionStorage.clear()
    session.current = { isAuthenticated: true, isLoading: false, user: null }
    await render()
    expect(mirror.hydrateToolRecords.mock.calls.map(([, options]) => options)).toEqual([
      { accountId: null, onMerged: expect.any(Function) },
      { accountId: null, onMerged: expect.any(Function) },
    ])
  })

  it("lists edits on close from page open until the watcher starts", async () => {
    session.current = { isAuthenticated: false, isLoading: true }
    const hook = await render()
    expect(autoSync.listToolRecordChangesOnClose).toHaveBeenCalledTimes(1)
    expect(stopListing).not.toHaveBeenCalled()

    const merged = new Map([["set-1", "{}"]])
    let finish = () => {}
    mirror.hydrateToolRecords.mockImplementation(async (collection: string, options) => {
      options.onMerged(merged)
      await new Promise<void>((resolve) => (finish = resolve))
      return { collection, adopted: 0, pushed: 0, synced: true }
    })
    session.current = { isAuthenticated: true, isLoading: false, user: { id: "user-1" } }
    await hook.rerender(undefined)
    await flush()
    expect(autoSync.rememberMergedToolRecords.mock.calls).toEqual([["drillSets", merged]])
    expect(stopListing).not.toHaveBeenCalled()

    finish()
    await flush()
    finish()
    await flush()
    expect(hook.result.current.reconciled).toBe(true)
    expect(stopListing).toHaveBeenCalledTimes(1)
    expect(autoSync.startToolRecordAutoSync).toHaveBeenCalledTimes(1)
  })

  it("doesn't list edits on close while signed out", async () => {
    await render()
    expect(autoSync.listToolRecordChangesOnClose).not.toHaveBeenCalled()
  })

  it("leaves what a merge failed to push out of the watcher's baseline", async () => {
    mirror.hydrateToolRecords.mockImplementation(async (collection: string) => ({
      collection,
      adopted: 0,
      pushed: 0,
      synced: true,
      ...(collection === "drillSets" ? { error: "nope", unsent: ["set-1"] } : {}),
    }))
    session.current = { isAuthenticated: true, isLoading: false, user: { id: "user-1" } }
    await render()
    expect(autoSync.markToolRecordsSynced.mock.calls).toEqual([
      ["drillSets", ["set-1"]],
      ["judgeDecisions", undefined],
    ])
  })

  it("keeps unconfirmed changes under the signed-in account, set before the merge reads them", async () => {
    let duringMerge: string[] = []
    localStorage.setItem(
      PENDING_TOOL_RECORD_CHANGES_KEY,
      JSON.stringify({ accountId: "user-1", collections: { drillSets: { saves: ["set-1"] } } }),
    )
    mirror.hydrateToolRecords.mockImplementation(async (collection: string) => {
      if (collection === "drillSets") duringMerge = [...readPendingToolRecordChanges(collection).saves]
      return { collection, adopted: 0, pushed: 0, synced: true }
    })
    session.current = { isAuthenticated: true, isLoading: false, user: { id: "user-1" } }
    await render()
    expect(duringMerge).toEqual(["set-1"])

    await rendered?.unmount()
    rendered = null
    expect(readPendingToolRecordChanges("drillSets").saves.size).toBe(0)
    localStorage.removeItem(PENDING_TOOL_RECORD_CHANGES_KEY)
  })

  it("lists unsent edits before a manual resync merges", async () => {
    session.current = { isAuthenticated: true, isLoading: false }
    const { result } = await render()
    mirror.hydrateToolRecords.mockClear()
    result.current.resync()
    await flush()
    expect(autoSync.notePendingToolRecordChanges).toHaveBeenCalledTimes(1)
    expect(mirror.hydrateToolRecords).toHaveBeenCalledTimes(2)
    expect(autoSync.notePendingToolRecordChanges.mock.invocationCallOrder[0]).toBeLessThan(
      mirror.hydrateToolRecords.mock.invocationCallOrder[0]!,
    )
  })

  it("lists the last edits when the session ends, before forgetting the account and its baseline", async () => {
    localStorage.removeItem(PENDING_TOOL_RECORD_CHANGES_KEY)
    session.current = { isAuthenticated: true, isLoading: false, user: { id: "user-1" } }
    const hook = await render()
    autoSync.resetToolRecordAutoSync.mockClear()
    autoSync.notePendingToolRecordChanges.mockImplementationOnce(() => {
      expect(autoSync.resetToolRecordAutoSync).not.toHaveBeenCalled()
      updatePendingToolRecordChanges("drillSets", { saved: ["set-1"] })
    })

    session.current = { isAuthenticated: false, isLoading: false, user: null }
    await hook.rerender(undefined)
    await flush()
    expect(JSON.parse(localStorage.getItem(PENDING_TOOL_RECORD_CHANGES_KEY)!)).toEqual({
      accountId: "user-1",
      collections: { drillSets: { saves: ["set-1"], deletes: [] } },
    })
    localStorage.removeItem(PENDING_TOOL_RECORD_CHANGES_KEY)
  })

  it("doesn't take a merge's own writes for edits when the session ends during it", async () => {
    mirror.hydrateToolRecords.mockImplementation(() => new Promise(() => {}))
    session.current = { isAuthenticated: true, isLoading: false, user: { id: "user-1" } }
    const hook = await render()
    session.current = { isAuthenticated: false, isLoading: false, user: null }
    await hook.rerender(undefined)
    await flush()
    expect(autoSync.notePendingToolRecordChanges).not.toHaveBeenCalled()
  })

  it("skips the merge when this tab reconciled recently", async () => {
    sessionStorage.setItem("toolRecordSyncHydratedAt", String(Date.now()))
    session.current = { isAuthenticated: true, isLoading: false }
    const { result } = await render()
    expect(mirror.hydrateToolRecords).not.toHaveBeenCalled()
    expect(result.current.reconciled).toBe(true)
  })

  it("merges again after the tab's reconcile has gone stale", async () => {
    sessionStorage.setItem("toolRecordSyncHydratedAt", String(Date.now() - 11 * 60 * 1000))
    session.current = { isAuthenticated: true, isLoading: false }
    await render()
    expect(mirror.hydrateToolRecords).toHaveBeenCalledTimes(2)
  })

  it("re-runs the merge on resync, ignoring the tab's TTL", async () => {
    session.current = { isAuthenticated: true, isLoading: false }
    const { result } = await render()
    await flush(() => result.current.resync())
    await flush()
    expect(mirror.hydrateToolRecords).toHaveBeenCalledTimes(4)
    expect(result.current.reconciled).toBe(true)
  })

  describe("when the tab returns to the foreground", () => {
    function setVisibility(state: "visible" | "hidden") {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state })
      document.dispatchEvent(new Event("visibilitychange"))
    }

    afterEach(() => setVisibility("visible"))

    it("re-merges once the tab's reconcile has gone stale", async () => {
      session.current = { isAuthenticated: true, isLoading: false }
      await render()
      expect(mirror.hydrateToolRecords).toHaveBeenCalledTimes(2)
      sessionStorage.setItem("toolRecordSyncHydratedAt", String(Date.now() - 11 * 60 * 1000))
      await flush(() => setVisibility("visible"))
      await flush()
      expect(mirror.hydrateToolRecords).toHaveBeenCalledTimes(4)
    })

    it("does not re-merge while the reconcile is still fresh", async () => {
      session.current = { isAuthenticated: true, isLoading: false }
      await render()
      await flush(() => setVisibility("visible"))
      expect(mirror.hydrateToolRecords).toHaveBeenCalledTimes(2)
    })

    it("does not re-merge when the tab is hidden", async () => {
      session.current = { isAuthenticated: true, isLoading: false }
      await render()
      sessionStorage.setItem("toolRecordSyncHydratedAt", String(Date.now() - 11 * 60 * 1000))
      await flush(() => setVisibility("hidden"))
      expect(mirror.hydrateToolRecords).toHaveBeenCalledTimes(2)
    })

    it("does nothing while signed out", async () => {
      await render()
      await flush(() => setVisibility("visible"))
      expect(mirror.hydrateToolRecords).not.toHaveBeenCalled()
    })
  })

  it("folds the watcher's flushes into the results, error or not", async () => {
    session.current = { isAuthenticated: true, isLoading: false }
    const { result } = await render()
    await flush(() =>
      onFlush?.([
        { collection: "drillSets", pushed: 2 },
        { collection: "flowSummaries", pushed: 0, error: "too large" },
      ]),
    )
    const byCollection = Object.fromEntries(result.current.results.map((entry) => [entry.collection, entry]))
    expect(byCollection.drillSets).toEqual({ collection: "drillSets", adopted: 0, pushed: 2, synced: true })
    expect(byCollection.flowSummaries).toMatchObject({ synced: false, error: "too large" })
    expect(byCollection.judgeDecisions).toMatchObject({ adopted: 1 })
  })

  it("still reports reconciled when the merge throws", async () => {
    mirror.hydrateToolRecords.mockImplementation(() => {
      const failure = Promise.reject(new Error("boom"))
      failure.catch(() => {})
      return failure
    })
    session.current = { isAuthenticated: true, isLoading: false }
    const { result } = await render()
    expect(result.current.reconciled).toBe(true)
    expect(mirror.endToolRecordPrefetch).toHaveBeenCalled()
  })

  it("tears everything down on sign-out", async () => {
    session.current = { isAuthenticated: true, isLoading: false }
    const hook = await render()
    session.current = { isAuthenticated: false, isLoading: false }
    await hook.rerender(undefined)
    await flush()

    expect(hook.result.current).toMatchObject({ enabled: false, reconciled: false, results: [] })
    expect(stopWatcher).toHaveBeenCalled()
    expect(autoSync.stopToolRecordAutoSync).toHaveBeenCalled()
    expect(sessionStorage.getItem("toolRecordSyncHydratedAt")).toBeNull()
  })
})

describe("useToolRecordSync reports each collection's pull (tool-record-pull-state)", () => {
  it("leaves every collection unchecked, not pending, while signed out", async () => {
    await render()
    expect(getToolRecordPullStatus("drillSets")).toBe("unchecked")
  })

  it("holds collections pending while the session loads", async () => {
    session.current = { isAuthenticated: true, isLoading: true }
    await render()
    expect(getToolRecordPullStatus("drillSets")).toBe("pending")
  })

  it("resets to unchecked when the loaded session is signed out", async () => {
    session.current = { isAuthenticated: false, isLoading: true }
    const hook = await render()
    expect(getToolRecordPullStatus("drillSets")).toBe("pending")
    session.current = { isAuthenticated: false, isLoading: false }
    await hook.rerender(undefined)
    await flush()
    expect(getToolRecordPullStatus("drillSets")).toBe("unchecked")
  })

  it("marks each collection as it is merged, checked or not by its own result", async () => {
    let releaseSecond: () => void = () => {}
    mirror.hydrateToolRecords.mockImplementation(async (collection: string) => {
      if (collection === "judgeDecisions") {
        await new Promise<void>((resolve) => {
          releaseSecond = resolve
        })
        return { collection, adopted: 0, pushed: 0, synced: false, error: "offline" }
      }
      return { collection, adopted: 0, pushed: 0, synced: true }
    })
    session.current = { isAuthenticated: true, isLoading: false }
    await render()

    expect(getToolRecordPullStatus("drillSets")).toBe("checked")
    expect(getToolRecordPullStatus("judgeDecisions")).toBe("pending")

    await flush(() => releaseSecond())
    expect(getToolRecordPullStatus("judgeDecisions")).toBe("unchecked")
    // Not in the catalog, so the merge never reported it.
    expect(getToolRecordPullStatus("flowSummaries")).toBe("unchecked")
  })

  it("counts a tab that reconciled recently as checked", async () => {
    sessionStorage.setItem("toolRecordSyncHydratedAt", String(Date.now()))
    session.current = { isAuthenticated: true, isLoading: false }
    await render()
    expect(mirror.hydrateToolRecords).not.toHaveBeenCalled()
    expect(getToolRecordPullStatus("drillSets")).toBe("checked")
  })

  it("settles as unchecked when the merge throws", async () => {
    mirror.hydrateToolRecords.mockImplementation(() => {
      const failure = Promise.reject(new Error("boom"))
      failure.catch(() => {})
      return failure
    })
    session.current = { isAuthenticated: true, isLoading: false }
    await render()
    expect(getToolRecordPullStatus("drillSets")).toBe("unchecked")
  })

  it("keeps the first pull's answers during a resync", async () => {
    session.current = { isAuthenticated: true, isLoading: false }
    const { result } = await render()
    mirror.hydrateToolRecords.mockImplementation(() => new Promise(() => {}))
    await flush(() => result.current.resync())
    expect(getToolRecordPullStatus("drillSets")).toBe("checked")
  })

  it("forgets the pull on sign-out and on unmount", async () => {
    session.current = { isAuthenticated: true, isLoading: false }
    const hook = await render()
    expect(getToolRecordPullStatus("drillSets")).toBe("checked")
    session.current = { isAuthenticated: false, isLoading: false }
    await hook.rerender(undefined)
    await flush()
    expect(getToolRecordPullStatus("drillSets")).toBe("unchecked")

    session.current = { isAuthenticated: true, isLoading: false }
    await hook.rerender(undefined)
    await flush()
    expect(getToolRecordPullStatus("drillSets")).toBe("checked")
    await hook.unmount()
    rendered = null
    expect(getToolRecordPullStatus("drillSets")).toBe("unchecked")
  })
})
