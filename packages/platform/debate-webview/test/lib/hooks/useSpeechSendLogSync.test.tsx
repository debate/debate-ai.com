/** @vitest-environment jsdom */
/**
 * @fileoverview `useSpeechSendLogSync`: the once-per-page-load merge between
 * the local speech-send log and the account, pushing new local entries as the
 * store changes, the two mutators that also delete from the account, and
 * keeping a removed entry removed when its account delete is late or fails.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { flush, renderHook, type RenderedHook } from "../../helpers/render-hook"

type Entry = { id: string; title: string }

const store = vi.hoisted(() => {
  let entries: Entry[] = []
  const listeners = new Set<(entries: Entry[]) => void>()
  const emit = () => {
    for (const listener of listeners) listener(entries)
  }
  return {
    reset(next: Entry[] = []) {
      entries = next
      listeners.clear()
    },
    emit,
    speechSendLogStore: {
      init: vi.fn(async () => {}),
      list: () => entries,
      mergeRemote: vi.fn(async (incoming: Entry[]) => {
        entries = [...entries, ...incoming]
        emit()
      }),
      remove: vi.fn(async (id: string) => {
        entries = entries.filter((entry) => entry.id !== id)
        emit()
      }),
      clear: vi.fn(async () => {
        entries = []
        emit()
      }),
      subscribe: (listener: (entries: Entry[]) => void) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      add(entry: Entry) {
        entries = [...entries, entry]
        emit()
      },
    },
  }
})
vi.mock("@debate-ai/editor/engine", () => ({ speechSendLogStore: store.speechSendLogStore }))

const client = vi.hoisted(() => ({
  /** The rows the account answers with; `accountId` below names whose they are. */
  listSavedSpeechSendLog: vi.fn<() => Promise<Entry[] | null>>(),
  accountId: "alex" as string | null,
  saveSpeechSendLogEntryToAccount: vi.fn<(entry: Entry) => Promise<void>>(),
  deleteSavedSpeechSendLogEntryFromAccount: vi.fn<(id: string) => Promise<void>>(),
}))
vi.mock("../../../src/lib/speech-send-log-client", () => ({
  ...client,
  listSavedSpeechSendLog: async () => {
    const entries = await client.listSavedSpeechSendLog()
    return entries && { entries, accountId: client.accountId }
  },
}))

type Hook = typeof import("../../../src/lib/hooks/useSpeechSendLogSync")
let hookModule: Hook
let rendered: RenderedHook<ReturnType<Hook["useSpeechSendLogSync"]>, undefined> | null = null

beforeEach(async () => {
  vi.clearAllMocks()
  localStorage.clear()
  store.reset()
  client.accountId = "alex"
  client.saveSpeechSendLogEntryToAccount.mockResolvedValue(undefined)
  client.deleteSavedSpeechSendLogEntryFromAccount.mockResolvedValue(undefined)
  // The merge and the "known synced" set are module-level.
  vi.resetModules()
  hookModule = await import("../../../src/lib/hooks/useSpeechSendLogSync")
})

afterEach(async () => {
  await rendered?.unmount()
  rendered = null
})

async function render() {
  rendered = await renderHook(() => hookModule.useSpeechSendLogSync())
  for (let i = 0; i < 3; i++) await flush()
  return rendered.result
}

describe("useSpeechSendLogSync signed out", () => {
  it("stays local-only and never calls the account", async () => {
    client.listSavedSpeechSendLog.mockResolvedValue(null)
    store.reset([{ id: "a", title: "1AC" }])
    const result = await render()
    expect(result.current.synced).toBe(false)

    await flush(() => store.speechSendLogStore.add({ id: "b", title: "2AC" }))
    await flush(() => result.current.removeEntry("a"))
    await flush(() => result.current.clearAll())
    expect(store.speechSendLogStore.list()).toEqual([])
    expect(client.saveSpeechSendLogEntryToAccount).not.toHaveBeenCalled()
    expect(client.deleteSavedSpeechSendLogEntryFromAccount).not.toHaveBeenCalled()
  })
})

describe("useSpeechSendLogSync signed in", () => {
  it("adopts remote-only entries and pushes local-only ones", async () => {
    store.reset([
      { id: "local", title: "1NC" },
      { id: "both", title: "1AC" },
    ])
    client.listSavedSpeechSendLog.mockResolvedValue([
      { id: "both", title: "1AC" },
      { id: "remote", title: "2NC" },
    ])
    const result = await render()

    expect(result.current.synced).toBe(true)
    expect(store.speechSendLogStore.init).toHaveBeenCalled()
    expect(store.speechSendLogStore.mergeRemote).toHaveBeenCalledWith([{ id: "remote", title: "2NC" }])
    expect(client.saveSpeechSendLogEntryToAccount.mock.calls.map(([entry]) => entry.id)).toEqual(["local"])
  })

  it("pushes each new entry once as the store changes", async () => {
    client.listSavedSpeechSendLog.mockResolvedValue([])
    await render()
    await flush(() => store.speechSendLogStore.add({ id: "new", title: "1AR" }))
    await flush(() => store.emit())
    expect(client.saveSpeechSendLogEntryToAccount.mock.calls.map(([entry]) => entry.id)).toEqual(["new"])
  })

  it("deletes removed and cleared entries from the account", async () => {
    client.listSavedSpeechSendLog.mockResolvedValue([
      { id: "a", title: "1AC" },
      { id: "b", title: "1NC" },
    ])
    const result = await render()

    await flush(() => result.current.removeEntry("a"))
    expect(client.deleteSavedSpeechSendLogEntryFromAccount).toHaveBeenCalledWith("a")

    await flush(() => result.current.clearAll())
    expect(client.deleteSavedSpeechSendLogEntryFromAccount.mock.calls.map(([id]) => id)).toEqual(["a", "b"])
    expect(store.speechSendLogStore.clear).toHaveBeenCalled()
  })
})

describe("useSpeechSendLogSync settled", () => {
  it("is false while the account merge runs and true once it resolves", async () => {
    let resolve: (entries: Entry[] | null) => void = () => {}
    client.listSavedSpeechSendLog.mockReturnValue(new Promise((r) => (resolve = r)))
    const result = await render()
    expect(result.current.settled).toBe(false)
    await flush(() => resolve([]))
    for (let i = 0; i < 3; i++) await flush()
    expect(result.current.settled).toBe(true)
    expect(result.current.synced).toBe(true)
  })

  it("is true after a failed merge, and a later mount starts out settled", async () => {
    client.listSavedSpeechSendLog.mockRejectedValue(new Error("offline"))
    const result = await render()
    expect(result.current.settled).toBe(true)
    expect(result.current.synced).toBe(false)

    const second = await renderHook(() => hookModule.useSpeechSendLogSync())
    expect(second.result.current.settled).toBe(true)
    await second.unmount()
  })
})

const ids = (entries: Entry[]) => entries.map((entry) => entry.id)

/** An in-memory `/api/speech-send-log`; `down` fails deletes the way a 5xx or an expired login does. */
function mockAccount(initial: Entry[]) {
  const account = { rows: initial, down: false }
  client.listSavedSpeechSendLog.mockImplementation(async () => account.rows)
  client.saveSpeechSendLogEntryToAccount.mockImplementation(async (entry) => {
    account.rows = [...account.rows.filter((row) => row.id !== entry.id), entry]
  })
  client.deleteSavedSpeechSendLogEntryFromAccount.mockImplementation(async (id) => {
    if (account.down) throw new Error("503")
    account.rows = account.rows.filter((row) => row.id !== id)
  })
  return account
}

/** The same browser opens the page again: module state is gone, the local log and localStorage stay. */
async function reload() {
  await rendered?.unmount()
  vi.resetModules()
  hookModule = await import("../../../src/lib/hooks/useSpeechSendLogSync")
  return render()
}

const a = { id: "a", title: "1AC" }
const b = { id: "b", title: "1NC" }

describe("useSpeechSendLogSync keeps removed entries removed", () => {
  /** The pending ids; each is stored with its account, or bare when that isn't known. */
  const pending = () =>
    (
      JSON.parse(localStorage.getItem(hookModule.PENDING_SPEECH_SEND_LOG_DELETES_KEY) ?? "[]") as (
        | string
        | { id: string }
      )[]
    ).map((item) => (typeof item === "string" ? item : item.id))

  it("doesn't adopt back an entry removed while the merge is in flight, and deletes it from the account", async () => {
    const account = mockAccount([a, b])
    let answer: (entries: Entry[]) => void = () => {}
    client.listSavedSpeechSendLog.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    store.reset([a, b])
    const result = await render()

    await flush(() => result.current.removeEntry("a"))
    expect(client.deleteSavedSpeechSendLogEntryFromAccount).not.toHaveBeenCalled()
    await flush(() => answer([a, b]))
    await flush()

    expect(ids(store.speechSendLogStore.list())).toEqual(["b"])
    expect(ids(account.rows)).toEqual(["b"])
    expect(pending()).toEqual([])
  })

  it("keeps an entry removed across reloads until the account confirms the delete", async () => {
    const account = mockAccount([a, b])
    store.reset([a, b])
    account.down = true
    const result = await render()
    await flush(() => result.current.removeEntry("a"))
    expect(pending()).toEqual(["a"])

    await reload()
    expect(ids(store.speechSendLogStore.list())).toEqual(["b"])
    expect(pending()).toEqual(["a"])

    account.down = false
    await reload()
    expect(ids(store.speechSendLogStore.list())).toEqual(["b"])
    expect(ids(account.rows)).toEqual(["b"])
    expect(pending()).toEqual([])
  })

  it("keeps a cleared history cleared when the account deletes failed", async () => {
    const account = mockAccount([a, b])
    store.reset([a, b])
    account.down = true
    const result = await render()
    await flush(() => result.current.clearAll())

    account.down = false
    await reload()
    expect(store.speechSendLogStore.list()).toEqual([])
    expect(account.rows).toEqual([])
  })

  it("deletes an entry removed after the account couldn't be read, on the next page load", async () => {
    const account = mockAccount([a, b])
    client.listSavedSpeechSendLog.mockRejectedValueOnce(new Error("503"))
    store.reset([a, b])
    const result = await render()
    await flush(() => result.current.removeEntry("a"))

    await reload()
    expect(ids(store.speechSendLogStore.list())).toEqual(["b"])
    expect(ids(account.rows)).toEqual(["b"])
  })

  it("never pushes an entry that is waiting to be deleted", async () => {
    const account = mockAccount([])
    account.down = true
    // The local removal didn't persist either, so the reloaded log still lists it.
    localStorage.setItem(hookModule.PENDING_SPEECH_SEND_LOG_DELETES_KEY, JSON.stringify(["a"]))
    store.reset([a, b])
    await render()
    expect(ids(account.rows)).toEqual(["b"])
  })

  it("records nothing once the browser is known to be signed out", async () => {
    client.listSavedSpeechSendLog.mockResolvedValue(null)
    store.reset([a])
    const result = await render()
    await flush(() => result.current.removeEntry("a"))
    expect(pending()).toEqual([])
  })

  it("pushes a local-only entry once when the merge also adopts one", async () => {
    mockAccount([b])
    store.reset([a])
    await render()
    expect(client.saveSpeechSendLogEntryToAccount.mock.calls.map(([entry]) => entry.id)).toEqual(["a"])
  })

  it("reports a failed delete, and a retry that works clears the report and the pending id", async () => {
    const account = mockAccount([a, b])
    store.reset([a, b])
    account.down = true
    const result = await render()
    expect(result.current.deleteFailures.count()).toBe(0)
    await flush(() => result.current.clearAll())
    expect(result.current.deleteFailures.count()).toBe(2)

    // Still down: the retry fails and the report comes back, each entry counted once.
    await flush(() => result.current.deleteFailures.retry())
    await flush()
    expect(result.current.deleteFailures.count()).toBe(2)
    expect(pending()).toEqual(["a", "b"])

    account.down = false
    await flush(() => result.current.deleteFailures.retry())
    await flush()
    expect(result.current.deleteFailures.count()).toBe(0)
    expect(account.rows).toEqual([])
    expect(pending()).toEqual([])
  })

  it("reports a delete the page-load merge couldn't send, and keeps it across a remount", async () => {
    const account = mockAccount([a, b])
    account.down = true
    localStorage.setItem(hookModule.PENDING_SPEECH_SEND_LOG_DELETES_KEY, JSON.stringify(["a"]))
    store.reset([b])
    expect((await render()).current.deleteFailures.count()).toBe(1)

    await rendered?.unmount()
    expect((await render()).current.deleteFailures.count()).toBe(1)
  })

  it("dismissing hides the report but still deletes the entry on the next page load", async () => {
    const account = mockAccount([a, b])
    store.reset([a, b])
    account.down = true
    const result = await render()
    await flush(() => result.current.removeEntry("a"))
    await flush(() => result.current.deleteFailures.dismiss())
    expect(result.current.deleteFailures.count()).toBe(0)
    expect(pending()).toEqual(["a"])

    account.down = false
    expect((await reload()).current.deleteFailures.count()).toBe(0)
    expect(ids(account.rows)).toEqual(["b"])
  })

  it("doesn't resend a failed delete another tab has already got through", async () => {
    const account = mockAccount([a, b])
    store.reset([a, b])
    account.down = true
    const result = await render()
    await flush(() => result.current.removeEntry("a"))
    client.deleteSavedSpeechSendLogEntryFromAccount.mockClear()

    localStorage.removeItem(hookModule.PENDING_SPEECH_SEND_LOG_DELETES_KEY)
    await flush(() => result.current.deleteFailures.retry())
    expect(client.deleteSavedSpeechSendLogEntryFromAccount).not.toHaveBeenCalled()
    expect(result.current.deleteFailures.count()).toBe(0)
  })
})

describe("useSpeechSendLogSync when the account couldn't be loaded", () => {
  const c = { id: "c", title: "2AC" }
  const local = () => ids(store.speechSendLogStore.list())

  /** A browser that has synced as Alex, on a page whose account load fails `failures` times. */
  async function openWithAccountDown(failures = 1) {
    const account = mockAccount([a, b])
    store.reset([a, b])
    await render()
    for (let i = 0; i < failures; i++) client.listSavedSpeechSendLog.mockRejectedValueOnce(new Error("503"))
    return { account, result: await reload() }
  }

  it("reports the removal, and Try again loads the account, sends it and syncs what was missed", async () => {
    const { account, result } = await openWithAccountDown()
    await flush(() => result.current.removeEntry("a"))
    expect(result.current.deleteFailures.count()).toBe(1)
    expect(client.deleteSavedSpeechSendLogEntryFromAccount).not.toHaveBeenCalled()

    await flush(() => store.speechSendLogStore.add(c)) // Sent here while the account was down.
    account.rows = [...account.rows, { id: "d", title: "1AR" }] // Sent from another device.
    await flush(() => result.current.deleteFailures.retry())
    for (let i = 0; i < 3; i++) await flush()

    expect(result.current.deleteFailures.count()).toBe(0)
    expect(result.current.synced).toBe(true)
    expect(ids(account.rows)).toEqual(["b", "d", "c"])
    expect(local()).toEqual(["b", "c", "d"])
  })

  it("reports a history cleared while the failing load was still running", async () => {
    mockAccount([a, b])
    store.reset([a, b])
    await render()
    let fail: (error: Error) => void = () => {}
    client.listSavedSpeechSendLog.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)))
    const result = await reload()
    await flush(() => result.current.clearAll())
    expect(result.current.deleteFailures.count()).toBe(0)
    await flush(() => fail(new Error("503")))
    await flush()
    expect(result.current.deleteFailures.count()).toBe(2)
  })

  it("reports it again when the retry can't load the account either", async () => {
    const { account, result } = await openWithAccountDown(2)
    await flush(() => result.current.removeEntry("a"))
    await flush(() => result.current.deleteFailures.retry())
    await flush()
    expect(result.current.deleteFailures.count()).toBe(1)

    await flush(() => result.current.deleteFailures.retry())
    for (let i = 0; i < 3; i++) await flush()
    expect(result.current.deleteFailures.count()).toBe(0)
    expect(ids(account.rows)).toEqual(["b"])
  })

  it("never sends the removal to someone who signed in before the retry", async () => {
    const { account, result } = await openWithAccountDown()
    await flush(() => result.current.removeEntry("a"))

    client.accountId = "sam"
    await flush(() => result.current.deleteFailures.retry())
    for (let i = 0; i < 3; i++) await flush()
    expect(client.deleteSavedSpeechSendLogEntryFromAccount).not.toHaveBeenCalled()

    client.accountId = "alex"
    await reload()
    expect(client.deleteSavedSpeechSendLogEntryFromAccount.mock.calls).toEqual([["a"]])
    expect(ids(account.rows)).not.toContain("a")
  })
})

describe("useSpeechSendLogSync when the local removal didn't persist", () => {
  it("removes the entry here again and doesn't push it back once its delete goes through", async () => {
    const account = mockAccount([a, b])
    // Adopting an entry gives the delete time to finish before local entries are pushed.
    account.rows = [a, b, { id: "c", title: "2AC" }]
    localStorage.setItem(hookModule.PENDING_SPEECH_SEND_LOG_DELETES_KEY, JSON.stringify(["a"]))
    store.reset([a, b])
    await render()
    expect(ids(store.speechSendLogStore.list())).toEqual(["b", "c"])
    expect(ids(account.rows)).toEqual(["b", "c"])
    expect(client.saveSpeechSendLogEntryToAccount).not.toHaveBeenCalled()
  })
})

describe("useSpeechSendLogSync entries removed on another device", () => {
  const c = { id: "c", title: "2AC" }
  const local = () => ids(store.speechSendLogStore.list())
  const pushed = () => client.saveSpeechSendLogEntryToAccount.mock.calls.map(([entry]) => entry.id)

  it("drops the entry here instead of pushing it back up", async () => {
    const account = mockAccount([a, b])
    store.reset([a, b])
    await render()

    account.rows = [b]
    await reload()
    expect(local()).toEqual(["b"])
    expect(ids(account.rows)).toEqual(["b"])
    expect(pushed()).toEqual([])
  })

  it("drops several while adopting a new one, without pushing any of them on the way", async () => {
    const account = mockAccount([a, b])
    store.reset([a, b, c])
    await render() // Pushes c.
    client.saveSpeechSendLogEntryToAccount.mockClear()

    account.rows = [c, { id: "d", title: "1AR" }]
    await reload()
    expect(local()).toEqual(["c", "d"])
    expect(pushed()).toEqual([])
  })

  it("clears the history here when it was cleared elsewhere, including entries this browser pushed", async () => {
    const account = mockAccount([a])
    store.reset([a, b]) // The merge pushes b.
    await render()
    await flush(() => store.speechSendLogStore.add(c)) // Sent while the page is open.
    expect(ids(account.rows)).toEqual(["a", "b", "c"])

    account.rows = []
    await reload()
    expect(local()).toEqual([])
    expect(account.rows).toEqual([])
    expect(store.speechSendLogStore.clear).toHaveBeenCalledTimes(1)
  })

  it("drops it again when the first drop didn't persist", async () => {
    const account = mockAccount([a, b])
    store.reset([a, b])
    await render()
    account.rows = [b]
    await reload()

    store.reset([a, b])
    await reload()
    expect(local()).toEqual(["b"])
    expect(ids(account.rows)).toEqual(["b"])
  })

  it("still pushes an entry whose save never reached the account", async () => {
    const account = mockAccount([a])
    store.reset([a, b])
    client.saveSpeechSendLogEntryToAccount.mockRejectedValueOnce(new Error("503"))
    await render()
    expect(ids(account.rows)).toEqual(["a"])

    await reload()
    expect(local()).toEqual(["a", "b"])
    expect(ids(account.rows)).toEqual(["a", "b"])
  })

  it.each([
    ["a different account signs in", "sam"],
    ["the answer doesn't name the account", null],
  ])("keeps entries when %s", async (_when, accountId) => {
    const account = mockAccount([a])
    store.reset([a])
    await render()

    client.accountId = accountId
    account.rows = []
    await reload()
    expect(local()).toEqual(["a"])
    expect(ids(account.rows)).toEqual(["a"])
  })

  it("keeps entries when the account can't be read", async () => {
    mockAccount([a])
    store.reset([a])
    await render()
    client.listSavedSpeechSendLog.mockRejectedValueOnce(new Error("503"))
    await reload()
    expect(local()).toEqual(["a"])
  })

  it("keeps an entry another tab synced while the account was answering", async () => {
    mockAccount([])
    let answer: (entries: Entry[]) => void = () => {}
    client.listSavedSpeechSendLog.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    store.reset([a])
    await render()
    localStorage.setItem(
      "toolRecordSyncedIds",
      JSON.stringify({ accountId: "alex", collections: { speechSendLog: ["a"] } }),
    )
    await flush(() => answer([])) // Read before the other tab's save landed.
    await flush()
    expect(local()).toEqual(["a"])
  })
})
