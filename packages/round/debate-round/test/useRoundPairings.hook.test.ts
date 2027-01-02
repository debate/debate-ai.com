// @vitest-environment jsdom
/**
 * @fileoverview `useRoundPairings`: the once-per-page account merge, account
 * writes, deletes the account hasn't confirmed, and pairings deleted or edited
 * on another device. The account client is
 * mocked, and each `open()` re-imports the hook, like a new page load.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import type { RoundPairingRecord } from "../src/state/roundPairings"

/** The rows the account answers with; `accountId` names whose they are. */
const list = vi.fn()
let accountId: string | null = "alex"
const save = vi.fn()
const remove = vi.fn()

vi.mock("../src/round/round-pairings-client", () => ({
  loadSavedRoundPairings: async () => {
    const pairings = await list()
    return pairings && { pairings, accountId }
  },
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
  accountId = "alex"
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
    list.mockResolvedValue([save.mock.calls[0][0]])
    await (await open()).flush()
    expect(stored().map((record) => record.room)).toEqual(["7"])
    expect(remove).not.toHaveBeenCalled()
  })

  it("doesn't delete the next person's pairing for the same round, and retries for the first one", async () => {
    await failToDelete()
    accountId = "blair"
    await (await open()).flush()
    expect(storedIds()).toEqual(["r1"])
    expect(remove).not.toHaveBeenCalled()

    accountId = "alex"
    await (await open()).flush()
    expect(removedIds()).toEqual(["r1"])
    expect(pendingIds()).toEqual([])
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

/** An in-memory `/api/round-pairings`. */
function mockAccount(...initial: RoundPairingRecord[]) {
  const account = { rows: initial }
  list.mockImplementation(async () => account.rows)
  save.mockImplementation(async (record: RoundPairingRecord) => {
    account.rows = [...account.rows.filter((row) => row.roundId !== record.roundId), record]
  })
  return account
}

async function visit() {
  const page = await open()
  await page.flush()
  return page
}

describe("useRoundPairings pairings deleted on another device", () => {
  const savedIds = () => save.mock.calls.map((call) => call[0].roundId)

  it("drops the pairing here instead of pushing it back up", async () => {
    const account = mockAccount(pairing("r1", 1), pairing("r2", 1))
    store(pairing("r1", 1), pairing("r2", 1))
    await visit()

    account.rows = [pairing("r2", 1)]
    const { hook } = await visit()
    expect(storedIds()).toEqual(["r2"])
    expect(hook.result.current.pairings?.map((record) => record.roundId)).toEqual(["r2"])
    expect(save).not.toHaveBeenCalled()
  })

  it("also drops ones this browser adopted, pushed or saved itself", async () => {
    const account = mockAccount(pairing("adopted", 1))
    store(pairing("pushed", 1))
    const page = await visit()
    await page.run(() => page.hook.result.current.savePairing(pairing("saved")))
    await page.flush()
    expect(account.rows.map((row) => row.roundId)).toEqual(["adopted", "pushed", "saved"])

    account.rows = []
    save.mockClear()
    await visit()
    expect(storedIds()).toEqual([])
    expect(save).not.toHaveBeenCalled()
  })

  it("drops one whose copy here was older than the account's", async () => {
    const account = mockAccount(pairing("r1", 1))
    store(pairing("r1", 1))
    await visit()
    account.rows = [pairing("r1", 2, "204")] // Edited elsewhere, then deleted there.
    await visit()
    account.rows = []
    await visit()
    expect(storedIds()).toEqual([])
  })

  it("pushes an edit that never reached the account, rather than dropping it", async () => {
    const account = mockAccount(pairing("r1", 1))
    store(pairing("r1", 1))
    const page = await visit()
    save.mockRejectedValueOnce(new Error("503"))
    await page.run(() => page.hook.result.current.savePairing(pairing("r1", undefined, "7")))
    await page.flush()

    // Still not remembered after a merge that finds the account's older copy and fails to send the edit again.
    save.mockRejectedValueOnce(new Error("503"))
    await visit()
    expect(account.rows.map((row) => row.room)).toEqual(["1"])
    account.rows = []
    await visit()
    expect(stored().map((record) => record.room)).toEqual(["7"])
    expect(account.rows.map((row) => row.room)).toEqual(["7"])
  })

  it("keeps an edit made while the account was answering", async () => {
    const account = mockAccount(pairing("r1", 1))
    store(pairing("r1", 1))
    await visit()

    let answer!: (records: RoundPairingRecord[]) => void
    list.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    account.rows = []
    const page = await open()
    await page.run(() => page.hook.result.current.savePairing(pairing("r1", undefined, "7")))
    await page.run(() => answer([]))
    await page.flush()
    expect(stored().map((record) => record.room)).toEqual(["7"])
    expect(account.rows.map((row) => row.room)).toEqual(["7"])
  })

  it("doesn't remember an older save that lands after a newer one failed", async () => {
    const account = mockAccount()
    const page = await visit()
    let landFirst!: () => void
    save.mockReturnValueOnce(new Promise<void>((resolve) => (landFirst = resolve)))
    save.mockRejectedValueOnce(new Error("503"))
    await page.run(() => page.hook.result.current.savePairing(pairing("r1", undefined, "1")))
    await page.run(() => page.hook.result.current.savePairing(pairing("r1", undefined, "7")))
    await page.run(() => landFirst())
    await page.flush()

    await visit()
    expect(stored().map((record) => record.room)).toEqual(["7"])
    expect(account.rows.map((row) => row.room)).toEqual(["7"])
  })

  it("keeps a pairing another tab synced while the account was answering", async () => {
    mockAccount()
    let answer!: (records: RoundPairingRecord[]) => void
    list.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    store(pairing("r1", 1))
    const page = await open()
    localStorage.setItem(
      "toolRecordSyncedIds",
      JSON.stringify({ accountId: "alex", collections: { roundPairings: ["r1"] } }),
    )
    await page.run(() => answer([]))
    await page.flush()
    expect(storedIds()).toEqual(["r1"])
  })

  it.each([
    ["a different account signs in", "sam"],
    ["the answer doesn't name the account", null],
  ])("keeps pairings when %s", async (_when, next) => {
    const account = mockAccount(pairing("r1", 1))
    store(pairing("r1", 1))
    await visit()
    accountId = next
    account.rows = []
    await visit()
    expect(storedIds()).toEqual(["r1"])
    expect(savedIds()).toEqual(["r1"])
  })

  it("keeps pairings when the account can't be read", async () => {
    mockAccount(pairing("r1", 1))
    store(pairing("r1", 1))
    await visit()
    list.mockRejectedValueOnce(new Error("503"))
    await visit()
    expect(storedIds()).toEqual(["r1"])
  })
})

describe("useRoundPairings pairings edited on two devices", () => {
  const rooms = (records: RoundPairingRecord[]) => records.map((record) => record.room)
  const LATER = Date.now() + 60_000

  /** A browser whose copy of `r1` is known to be in the account. */
  async function syncedBrowser() {
    const account = mockAccount(pairing("r1", 1))
    store(pairing("r1", 1))
    await visit()
    return account
  }

  /** Edits `r1` to room 7 on a page whose save to the account fails. */
  async function failToSave() {
    const page = await visit()
    save.mockRejectedValueOnce(new Error("503"))
    await page.run(() => page.hook.result.current.savePairing(pairing("r1", undefined, "7")))
    await page.flush()
    save.mockClear()
  }

  it("shows a room changed on another device, and sends nothing back", async () => {
    const account = await syncedBrowser()
    account.rows = [pairing("r1", 2, "204")]
    const { hook } = await visit()
    expect(rooms(hook.result.current.pairings ?? [])).toEqual(["204"])
    expect(rooms(stored())).toEqual(["204"])
    expect(save).not.toHaveBeenCalled()
  })

  it("takes the other device's change even when that device's clock runs behind", async () => {
    const account = mockAccount()
    const page = await visit()
    await page.run(() => page.hook.result.current.savePairing(pairing("r1")))
    await page.flush()
    account.rows = [pairing("r1", 1, "204")]
    await visit()
    expect(rooms(stored())).toEqual(["204"])
  })

  it("sends an edit whose save failed again on the next load", async () => {
    const account = await syncedBrowser()
    await failToSave()
    await visit()
    expect(rooms(account.rows)).toEqual(["7"])
    expect(rooms(stored())).toEqual(["7"])

    // It reached the account, so a later change elsewhere is taken again.
    account.rows = [pairing("r1", 2, "204")]
    await visit()
    expect(rooms(stored())).toEqual(["204"])
  })

  it("keeps the later of an unsent edit and another device's change", async () => {
    const account = await syncedBrowser()
    await failToSave()
    account.rows = [pairing("r1", LATER, "204")]
    await visit()
    expect(rooms(stored())).toEqual(["204"])
    expect(rooms(account.rows)).toEqual(["204"])
    expect(save).not.toHaveBeenCalled()
  })

  it("sends an edit made while the account was answering", async () => {
    const account = mockAccount(pairing("r1", 1))
    store(pairing("r1", 1))
    let answer!: (records: RoundPairingRecord[]) => void
    list.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const page = await open()
    await page.run(() => page.hook.result.current.savePairing(pairing("r1", undefined, "7")))
    await page.run(() => answer(account.rows))
    await page.flush()
    expect(rooms(stored())).toEqual(["7"])
    expect(rooms(account.rows)).toEqual(["7"])
  })

  it("keeps an edit another tab saved after the account had answered", async () => {
    await syncedBrowser()
    let answer!: (records: RoundPairingRecord[]) => void
    list.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const page = await open()
    store(pairing("r1", LATER, "7")) // The other tab's save landed, so the id is still in the baseline.
    await page.run(() => answer([pairing("r1", 1)]))
    await page.flush()
    expect(rooms(stored())).toEqual(["7"])
  })

  it("doesn't overwrite the next person's pairing for the same round", async () => {
    await syncedBrowser()
    await failToSave()
    accountId = "blair"
    const account = mockAccount(pairing("r1", 1, "31"))
    await visit()
    await visit()
    expect(rooms(account.rows)).toEqual(["31"])
    expect(rooms(stored())).toEqual(["31"])
    expect(save).not.toHaveBeenCalled()
  })

  it("leaves both copies alone when the answer doesn't name the account", async () => {
    const account = await syncedBrowser()
    accountId = null
    account.rows = [pairing("r1", 2, "204")]
    await visit()
    expect(rooms(stored())).toEqual(["1"])
    expect(save).not.toHaveBeenCalled()
  })
})
