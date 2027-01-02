// @vitest-environment jsdom
/**
 * @fileoverview Behavior of `useStrategyRecommendations`: local-first history,
 * the once-per-page account merge (remote-only records adopted, local-only
 * records pushed up), best-effort account sync for each mutation, trimming past
 * the per-matchup cap, recommendations deleted on another device, and cross-tab
 * refresh. The account client is mocked and
 * each test re-imports the hook so its module-level "signed in" flag starts fresh.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import type { StrategyRecommendationRecord } from "../src/state/strategyRecommendations"

/** The rows the account answers with; `accountId` names whose they are. */
const list = vi.fn()
let accountId: string | null = "alex"
const save = vi.fn()
const remove = vi.fn()

vi.mock("../src/round/strategy-recommendations-client", () => ({
  loadSavedStrategyRecommendations: async () => {
    const recommendations = await list()
    return recommendations && { recommendations, accountId }
  },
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
  accountId = "alex"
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
  const pending = () =>
    JSON.parse(localStorage.getItem(PENDING) ?? "[]").map((entry: string | { id: string }) =>
      typeof entry === "string" ? entry : entry.id,
    )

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

    list.mockResolvedValue([...old, save.mock.calls[0][0]])
    await (await open()).flush()
    expect(stored()).toHaveLength(20)
    expect(stored().some((r) => r.id === "old-0")).toBe(false)
  })

  it("keeps a failed delete for the account it was made on when someone else signs in first", async () => {
    list.mockResolvedValue([rec("a", "m1", 1)])
    remove.mockRejectedValue(new Error("503"))
    const first = await open()
    await first.flush()
    await first.run(() => first.hook.result.current.deleteRecommendation("a"))
    await first.flush()
    remove.mockReset().mockResolvedValue(undefined)

    accountId = "blair"
    list.mockResolvedValue([rec("b", "m2", 2)])
    await (await open()).flush()
    expect(remove).not.toHaveBeenCalled()
    expect(pending()).toEqual(["a"])

    accountId = "alex"
    list.mockResolvedValue([rec("a", "m1", 1)])
    await (await open()).flush()
    expect(stored().some((r) => r.id === "a")).toBe(false)
    expect(remove.mock.calls.map((c) => c[0])).toEqual(["a"])
    expect(pending()).toEqual([])
  })

  it("doesn't push back one that another account on this browser also holds", async () => {
    list.mockResolvedValue([rec("a", "m1", 1)])
    remove.mockRejectedValue(new Error("503"))
    const first = await open()
    await first.flush()
    await first.run(() => first.hook.result.current.deleteRecommendation("a"))
    await first.flush()

    accountId = "blair"
    await (await open()).flush()
    expect(stored().map((r) => r.id)).toEqual(["a"])

    accountId = "alex"
    const back = await open()
    await back.flush()
    expect(stored()).toEqual([])
    expect(back.hook.result.current.groups).toEqual([])
    expect(save).not.toHaveBeenCalled()
  })

  it("records nothing once the account said nobody is signed in", async () => {
    localStorage.setItem(KEY, JSON.stringify([rec("a", "m1", 1)]))
    const { hook, flush, run } = await open()
    await flush()
    await run(() => hook.result.current.deleteRecommendation("a"))
    expect(localStorage.getItem(PENDING)).toBeNull()
  })
})

describe("useStrategyRecommendations recommendations deleted on another device", () => {
  const storedIds = () => stored().map((r) => r.id).sort()
  const savedIds = () => save.mock.calls.map((call) => call[0].id)
  const store = (...records: StrategyRecommendationRecord[]) => localStorage.setItem(KEY, JSON.stringify(records))
  const choice = (recommendedCase: string) => ({ recommendedCase, reasoning: "", caseAssessments: [] })

  /** An in-memory `/api/strategy-recommendations`. */
  function mockAccount(...initial: StrategyRecommendationRecord[]) {
    const account = { rows: initial }
    list.mockImplementation(async () => account.rows)
    save.mockImplementation(async (record: StrategyRecommendationRecord) => {
      account.rows = [...account.rows.filter((row) => row.id !== record.id), record]
    })
    return account
  }

  async function open() {
    const { renderHook, flush, run, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    return { hook, flush, run }
  }

  async function visit() {
    const page = await open()
    await page.flush()
    return page
  }

  it("drops the recommendation here instead of pushing it back up", async () => {
    const account = mockAccount(rec("a", "m1", 1), rec("b", "m1", 2))
    store(rec("a", "m1", 1), rec("b", "m1", 2))
    await visit()

    account.rows = [rec("b", "m1", 2)]
    const { hook } = await visit()
    expect(storedIds()).toEqual(["b"])
    expect(hook.result.current.groups?.flatMap((g) => g.recommendations.map((r) => r.id))).toEqual(["b"])
    expect(save).not.toHaveBeenCalled()
  })

  it("also drops ones this browser adopted, pushed, built or added an AI case choice to", async () => {
    const account = mockAccount(rec("adopted", "m1", 1), rec("chosen", "m1", 2))
    store(rec("pushed", "m1", 3), rec("chosen", "m1", 2))
    const page = await visit()
    await page.run(() => page.hook.result.current.appendRecommendation(input("m2", 4)))
    await page.run(() => page.hook.result.current.setAiCaseChoice("chosen", choice("K")))
    await page.flush()
    expect(account.rows).toHaveLength(4)

    account.rows = []
    save.mockClear()
    await visit()
    expect(stored()).toEqual([])
    expect(save).not.toHaveBeenCalled()
  })

  it("pushes an AI case choice that never reached the account, rather than dropping it", async () => {
    const account = mockAccount(rec("a", "m1", 1))
    store(rec("a", "m1", 1))
    const page = await visit()
    save.mockRejectedValueOnce(new Error("503"))
    await page.run(() => page.hook.result.current.setAiCaseChoice("a", choice("K")))
    await page.flush()

    // Still not remembered after a merge that finds the account's older copy and can't send this one.
    save.mockRejectedValueOnce(new Error("503"))
    await visit()
    account.rows = []
    await visit()
    expect(stored()[0]?.aiCaseChoice).toEqual(choice("K"))
    expect(account.rows[0]?.aiCaseChoice).toEqual(choice("K"))
  })

  it("keeps an AI case choice set while the account was answering", async () => {
    const account = mockAccount(rec("a", "m1", 1))
    store(rec("a", "m1", 1))
    await visit()

    let answer!: (records: StrategyRecommendationRecord[]) => void
    list.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    account.rows = []
    const page = await open()
    await page.run(() => page.hook.result.current.setAiCaseChoice("a", choice("K")))
    await page.run(() => answer([]))
    await page.flush()
    expect(stored()[0]?.aiCaseChoice).toEqual(choice("K"))
    expect(account.rows[0]?.aiCaseChoice).toEqual(choice("K"))
  })

  it("doesn't remember an older save that lands after a newer one failed", async () => {
    const account = mockAccount(rec("a", "m1", 1))
    store(rec("a", "m1", 1))
    const page = await visit()
    let landFirst!: () => void
    save.mockReturnValueOnce(new Promise<void>((resolve) => (landFirst = resolve)))
    save.mockRejectedValueOnce(new Error("503"))
    await page.run(() => page.hook.result.current.setAiCaseChoice("a", choice("old")))
    await page.run(() => page.hook.result.current.setAiCaseChoice("a", choice("new")))
    await page.run(() => landFirst())
    await page.flush()

    account.rows = []
    await visit()
    expect(stored()[0]?.aiCaseChoice).toEqual(choice("new"))
    expect(account.rows[0]?.aiCaseChoice).toEqual(choice("new"))
  })

  it("keeps a recommendation another tab synced while the account was answering", async () => {
    mockAccount()
    let answer!: (records: StrategyRecommendationRecord[]) => void
    list.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    store(rec("a", "m1", 1))
    const page = await open()
    localStorage.setItem(
      "toolRecordSyncedIds",
      JSON.stringify({ accountId: "alex", collections: { strategyRecommendations: ["a"] } }),
    )
    await page.run(() => answer([]))
    await page.flush()
    expect(storedIds()).toEqual(["a"])
  })

  it.each([
    ["a different account signs in", "sam"],
    ["the answer doesn't name the account", null],
  ])("keeps recommendations when %s", async (_when, next) => {
    const account = mockAccount(rec("a", "m1", 1))
    store(rec("a", "m1", 1))
    await visit()
    accountId = next
    account.rows = []
    await visit()
    expect(storedIds()).toEqual(["a"])
    expect(savedIds()).toEqual(["a"])
  })

  it("keeps recommendations when the account can't be read", async () => {
    mockAccount(rec("a", "m1", 1))
    store(rec("a", "m1", 1))
    await visit()
    list.mockRejectedValueOnce(new Error("503"))
    await visit()
    expect(storedIds()).toEqual(["a"])
  })
})

describe("useStrategyRecommendations AI evaluations made on another device", () => {
  const store = (...records: StrategyRecommendationRecord[]) => localStorage.setItem(KEY, JSON.stringify(records))
  const choice = (recommendedCase: string) => ({ recommendedCase, reasoning: "", caseAssessments: [] })
  /** Recommendation "a", evaluated at `at` (`null`: evaluated before evaluations were stamped). */
  const evaluated = (recommendedCase: string, at: number | null): StrategyRecommendationRecord => ({
    ...rec("a", "m1", 1),
    aiCaseChoice: choice(recommendedCase),
    ...(at === null ? {} : { aiCaseChoiceAt: at }),
  })

  /** An in-memory `/api/strategy-recommendations`. */
  function mockAccount(...initial: StrategyRecommendationRecord[]) {
    const account = { rows: initial }
    list.mockImplementation(async () => account.rows)
    save.mockImplementation(async (record: StrategyRecommendationRecord) => {
      account.rows = [...account.rows.filter((row) => row.id !== record.id), record]
    })
    return account
  }

  async function open() {
    const { renderHook, flush, run, useStrategyRecommendations } = await load()
    const hook = await renderHook(() => useStrategyRecommendations())
    return { hook, flush, run }
  }

  async function visit() {
    const page = await open()
    await page.flush()
    return page
  }

  const shown = (page: Awaited<ReturnType<typeof visit>>) =>
    page.hook.result.current.groups?.[0].recommendations[0].aiCaseChoice?.recommendedCase

  it("shows an evaluation the account has and this browser doesn't", async () => {
    mockAccount(evaluated("K", 10))
    store(rec("a", "m1", 1))
    const page = await visit()
    expect(shown(page)).toBe("K")
    expect(stored()).toEqual([evaluated("K", 10)])
    expect(save).not.toHaveBeenCalled()
  })

  it("replaces a synced evaluation with the account's, even if this device's clock ran ahead", async () => {
    const account = mockAccount(evaluated("old", 1000))
    store(evaluated("old", 1000))
    await visit()
    account.rows = [evaluated("new", 20)]
    expect(shown(await visit())).toBe("new")
    expect(save).not.toHaveBeenCalled()
  })

  it("sends an evaluation whose save failed again on the next page load, once", async () => {
    const account = mockAccount(rec("a", "m1", 1))
    store(rec("a", "m1", 1))
    const page = await visit()
    save.mockRejectedValueOnce(new Error("503"))
    await page.run(() => page.hook.result.current.setAiCaseChoice("a", choice("K")))
    await page.flush()
    expect(account.rows[0].aiCaseChoice).toBeUndefined()

    save.mockClear()
    await visit()
    expect(account.rows[0].aiCaseChoice).toEqual(choice("K"))
    await visit()
    expect(save).toHaveBeenCalledTimes(1)
  })

  it.each([
    ["this browser's, and sends it, when it is newer", 20, 10, "here"],
    ["the account's when that is newer", 10, 20, "account"],
    ["the account's when neither has a time", null, null, "account"],
    ["this browser's when only it has a time", 10, null, "here"],
  ])("with two evaluations not yet synced, keeps %s", async (_which, localAt, accountAt, winner) => {
    const account = mockAccount(evaluated("account", accountAt))
    store(evaluated("here", localAt))
    expect(shown(await visit())).toBe(winner)
    expect(account.rows[0].aiCaseChoice?.recommendedCase).toBe(winner)
    expect(save).toHaveBeenCalledTimes(winner === "here" ? 1 : 0)
  })

  it("keeps an evaluation another tab made and saved while the account was answering", async () => {
    const account = mockAccount(evaluated("old", 10))
    store(evaluated("old", 10))
    await visit()

    let answer!: (records: StrategyRecommendationRecord[]) => void
    list.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const page = await open()
    // The other tab's save puts the id back in the baseline, which never left here.
    store(evaluated("new", 20))
    account.rows = [evaluated("new", 20)]
    await page.run(() => answer([evaluated("old", 10)]))
    await page.flush()
    expect(stored()).toEqual([evaluated("new", 20)])
    expect(account.rows).toEqual([evaluated("new", 20)])
  })

  it("never replaces an evaluation here with a copy that has none", async () => {
    const account = mockAccount(evaluated("K", 10))
    store(evaluated("K", 10))
    await visit()
    account.rows = [rec("a", "m1", 1)]
    expect(shown(await visit())).toBe("K")
    expect(account.rows).toEqual([evaluated("K", 10)])
  })

  it("drops a recommendation deleted elsewhere after its evaluation was adopted", async () => {
    const account = mockAccount(evaluated("K", 10))
    store(rec("a", "m1", 1))
    await visit()
    account.rows = []
    await visit()
    expect(stored()).toEqual([])
    expect(save).not.toHaveBeenCalled()
  })
})
