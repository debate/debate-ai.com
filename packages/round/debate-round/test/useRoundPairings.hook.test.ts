// @vitest-environment jsdom
/**
 * @fileoverview `useRoundPairings`: the once-per-page account merge, account
 * writes, and deletes the account hasn't confirmed. The account client is
 * mocked, and each `open()` re-imports the hook, like a new page load.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import type { RoundPairingRecord } from "../src/state/roundPairings"

const list = vi.fn()
const save = vi.fn()
const remove = vi.fn()

vi.mock("../src/round/round-pairings-client", () => ({
  listSavedRoundPairings: (...args: unknown[]) => list(...args),
  saveRoundPairingToAccount: (...args: unknown[]) => save(...args),
  deleteSavedRoundPairingFromAccount: (...args: unknown[]) => remove(...args),
}))

const KEY = "roundPairings"
const PENDING = "roundPairings:pendingAccountDeletes"

const pairing = (roundId: string, updatedAt?: number, room = "1"): RoundPairingRecord => ({
  roundId,
  tournamentName: "Test Open",
  division: "Varsity",
  roundLabel: "Round 1",
  side: "aff" as RoundPairingRecord["side"],
  room,
  ...(updatedAt !== undefined && { updatedAt }),
})

const store = (...records: RoundPairingRecord[]) => localStorage.setItem(KEY, JSON.stringify(records))
const stored = (): RoundPairingRecord[] => JSON.parse(localStorage.getItem(KEY) ?? "[]")
const storedIds = () => stored().map((record) => record.roundId)
const pendingIds = () =>
  (JSON.parse(localStorage.getItem(PENDING) ?? "[]") as { id: string }[]).map((entry) => entry.id)
const removedIds = () => remove.mock.calls.map((call) => call[0])

async function open() {
  vi.resetModules()
  const { renderHook, flush, run } = await import("./dom-helpers")
  const { useRoundPairings } = await import("../src/hooks/useRoundPairings")
  const hook = await renderHook(() => useRoundPairings())
  return { hook, flush, run }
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

describe("useRoundPairings account sync", () => {
  it("adopts account-only pairings and pushes local-only ones up", async () => {
    store(pairing("both", 1), pairing("local", 2))
    list.mockResolvedValue([pairing("both", 1), pairing("remote", 3)])
    const { hook, flush } = await open()
    await flush()
    expect(hook.result.current.synced).toBe(true)
    expect(hook.result.current.pairings?.map((record) => record.roundId)).toEqual(["both", "local", "remote"])
    expect(save.mock.calls.map((call) => call[0].roundId)).toEqual(["local"])
  })

  it("saves the account copy with the time it was saved", async () => {
    list.mockResolvedValue([])
    const { hook, flush, run } = await open()
    await flush()
    await run(() => hook.result.current.savePairing(pairing("r1")))
    expect(save.mock.calls[0][0]).toEqual(stored()[0])
    expect(save.mock.calls[0][0].updatedAt).toEqual(expect.any(Number))
  })
})

describe("useRoundPairings deletes the account hasn't confirmed", () => {
  it("doesn't adopt back a pairing deleted during the account merge, and deletes it", async () => {
    store(pairing("r1", 1), pairing("r2", 1))
    let finish!: (records: RoundPairingRecord[]) => void
    list.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const { hook, flush, run } = await open()
    await run(() => hook.result.current.deletePairing("r1"))
    expect(remove).not.toHaveBeenCalled()

    await run(() => finish([pairing("r1", 1), pairing("r2", 1)]))
    await flush()
    expect(storedIds()).toEqual(["r2"])
    expect(removedIds()).toEqual(["r1"])
    expect(pendingIds()).toEqual([])
  })

  /** Deletes `r1` on a page where the account answers 503, leaving the delete pending. */
  async function failToDelete() {
    store(pairing("r1", 1))
    list.mockResolvedValue([pairing("r1", 1)])
    remove.mockRejectedValue(new Error("503"))
    const page = await open()
    await page.flush()
    await page.run(() => page.hook.result.current.deletePairing("r1"))
    await page.flush()
    expect(pendingIds()).toEqual(["r1"])
    remove.mockReset().mockResolvedValue(undefined)
    return page
  }

  it("retries a failed delete on the next page load, then forgets it", async () => {
    await failToDelete()
    await (await open()).flush()
    expect(storedIds()).toEqual([])
    expect(removedIds()).toEqual(["r1"])
    expect(pendingIds()).toEqual([])
  })

  it("keeps a pairing another device saved for the round after the delete", async () => {
    await failToDelete()
    list.mockResolvedValue([pairing("r1", Date.now() + 60_000, "204")])
    await (await open()).flush()
    expect(stored().map((record) => record.room)).toEqual(["204"])
    expect(remove).not.toHaveBeenCalled()
    expect(pendingIds()).toEqual([])
  })

  it("cancels the pending delete when the round's pairing is saved again here", async () => {
    const page = await failToDelete()
    await page.run(() => page.hook.result.current.savePairing(pairing("r1", undefined, "7")))
    expect(pendingIds()).toEqual([])
    await (await open()).flush()
    expect(stored().map((record) => record.room)).toEqual(["7"])
    expect(remove).not.toHaveBeenCalled()
  })

  it("records nothing once the account said nobody is signed in", async () => {
    store(pairing("r1", 1))
    const { hook, flush, run } = await open()
    await flush()
    await run(() => hook.result.current.deletePairing("r1"))
    expect(storedIds()).toEqual([])
    expect(localStorage.getItem(PENDING)).toBeNull()
    expect(remove).not.toHaveBeenCalled()
  })
})
