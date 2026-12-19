// @vitest-environment jsdom
/**
 * @fileoverview The real IndexedDB backend and the browser-environment
 * detection in `hydrateBulkStorage` / `getBulkStorageStatus`, against a small
 * fake `indexedDB` (the other bulk-storage tests use in-memory backends).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  getBulkItem,
  getBulkStorageStatus,
  hydrateBulkStorage,
  openIndexedDbBackend,
  resetBulkStorageForTests,
  subscribeBulkStorage,
} from "../../src/account-sync/bulk-storage"

interface FakeOptions {
  openError?: boolean
  transactionError?: boolean
}

/** Just enough of IndexedDB: async open/upgrade, one object store, requests that complete a transaction. */
function fakeIndexedDb(options: FakeOptions = {}, seed: Record<string, unknown> = {}) {
  const stores = new Map<string, Map<string, unknown>>()
  const opens: Array<[string, number | undefined]> = []
  const created: string[] = []

  const indexedDB = {
    open(name: string, version?: number) {
      opens.push([name, version])
      const request: any = { result: undefined, error: null }
      const database = {
        createObjectStore(storeName: string) {
          created.push(storeName)
          stores.set(storeName, new Map(Object.entries(seed)))
          return {}
        },
        transaction(storeName: string, mode: string) {
          const tx: any = { error: null, mode }
          const data = stores.get(storeName)!
          let pending = 0
          const operate = (apply: () => unknown) => {
            const req: any = {}
            pending++
            setTimeout(() => {
              if (options.transactionError) {
                tx.error = new Error("transaction failed")
                tx.onerror?.()
                return
              }
              req.result = apply()
              req.onsuccess?.()
              if (--pending === 0) setTimeout(() => tx.oncomplete?.(), 0)
            }, 0)
            return req
          }
          tx.objectStore = () => ({
            get: (key: string) => operate(() => data.get(key)),
            put: (value: unknown, key: string) =>
              operate(() => {
                data.set(key, value)
                return key
              }),
            delete: (key: string) => operate(() => void data.delete(key)),
          })
          return tx
        },
      }
      setTimeout(() => {
        if (options.openError) {
          request.error = new Error("blocked")
          request.onerror?.()
          return
        }
        request.result = database
        if (!stores.has("kv")) request.onupgradeneeded?.()
        request.onsuccess?.()
      }, 0)
      return request
    },
  }
  return { indexedDB, stores, opens, created }
}

beforeEach(() => {
  resetBulkStorageForTests()
  localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  resetBulkStorageForTests()
})

describe("openIndexedDbBackend", () => {
  it("is null where IndexedDB does not exist", () => {
    vi.stubGlobal("indexedDB", undefined)
    expect(openIndexedDbBackend()).toBeNull()
  })

  it("is null where merely reading indexedDB throws", () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "indexedDB")
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      get() {
        throw new Error("denied")
      },
    })
    try {
      expect(openIndexedDbBackend()).toBeNull()
    } finally {
      if (original) Object.defineProperty(globalThis, "indexedDB", original)
      else delete (globalThis as { indexedDB?: unknown }).indexedDB
    }
  })

  it("opens one versioned database lazily and creates the kv store on first open", async () => {
    const fake = fakeIndexedDb()
    vi.stubGlobal("indexedDB", fake.indexedDB)
    const backend = openIndexedDbBackend()!
    expect(fake.opens).toEqual([])

    await backend.set("flows", "[1]")
    await backend.set("rounds", "[2]")
    await backend.remove("rounds")

    expect(fake.opens).toEqual([["debate-ai-bulk-storage", 1]])
    expect(fake.created).toEqual(["kv"])
  })

  it("stores, reads back and removes values", async () => {
    const fake = fakeIndexedDb()
    vi.stubGlobal("indexedDB", fake.indexedDB)
    const backend = openIndexedDbBackend()!

    await backend.set("flows", "[1]")
    await backend.set("rounds", "[2]")
    expect(await backend.getMany(["flows", "rounds", "flow-history"])).toEqual({
      flows: "[1]",
      rounds: "[2]",
      "flow-history": null,
    })

    await backend.remove("flows")
    expect(await backend.getMany(["flows", "rounds"])).toEqual({ flows: null, rounds: "[2]" })
  })

  it("reads anything that is not a string as missing", async () => {
    const fake = fakeIndexedDb({}, { flows: { not: "a string" }, rounds: "[2]" })
    vi.stubGlobal("indexedDB", fake.indexedDB)
    expect(await openIndexedDbBackend()!.getMany(["flows", "rounds"])).toEqual({ flows: null, rounds: "[2]" })
  })

  it("rejects every call when the database cannot be opened", async () => {
    vi.stubGlobal("indexedDB", fakeIndexedDb({ openError: true }).indexedDB)
    const backend = openIndexedDbBackend()!
    await expect(backend.set("flows", "x")).rejects.toThrow("blocked")
    await expect(backend.getMany(["flows"])).rejects.toThrow("blocked")
  })

  it("rejects a write whose transaction fails", async () => {
    vi.stubGlobal("indexedDB", fakeIndexedDb({ transactionError: true }).indexedDB)
    await expect(openIndexedDbBackend()!.set("flows", "x")).rejects.toThrow("transaction failed")
  })
})

describe("hydrateBulkStorage choosing its own backends", () => {
  it("opens IndexedDB, migrates legacy values into it and frees localStorage", async () => {
    const fake = fakeIndexedDb()
    vi.stubGlobal("indexedDB", fake.indexedDB)
    localStorage.setItem("flows", "[legacy]")
    const listener = vi.fn()
    subscribeBulkStorage(listener)

    await hydrateBulkStorage({ extensionId: "" })

    expect(getBulkItem("flows")).toBe("[legacy]")
    expect(fake.stores.get("kv")!.get("flows")).toBe("[legacy]")
    expect(localStorage.getItem("flows")).toBeNull()
    expect(listener).toHaveBeenCalledTimes(1)
    expect((await getBulkStorageStatus()).backend).toBe("indexeddb")
  })

  it("stops notifying a listener that unsubscribed", async () => {
    vi.stubGlobal("indexedDB", undefined)
    const listener = vi.fn()
    subscribeBulkStorage(listener)()
    await hydrateBulkStorage({ extensionId: "" })
    expect(listener).not.toHaveBeenCalled()
  })

  it("with no IndexedDB and no extension, reads straight from localStorage", async () => {
    vi.stubGlobal("indexedDB", undefined)
    localStorage.setItem("rounds", "[kept]")
    const listener = vi.fn()
    subscribeBulkStorage(listener)

    await hydrateBulkStorage({ extensionId: "" })

    expect(listener).toHaveBeenCalledTimes(1)
    expect(getBulkItem("rounds")).toBe("[kept]")
    expect(localStorage.getItem("rounds")).toBe("[kept]")
    expect((await getBulkStorageStatus()).backend).toBe("memory")
  })

  it("does not look for the extension from inside it", async () => {
    vi.stubGlobal("indexedDB", fakeIndexedDb().indexedDB)
    vi.stubGlobal("location", { protocol: "chrome-extension:" })
    const sendMessage = vi.fn()
    vi.stubGlobal("chrome", { runtime: { sendMessage } })

    await hydrateBulkStorage()

    expect(sendMessage).not.toHaveBeenCalled()
    const status = await getBulkStorageStatus()
    expect(status.insideExtension).toBe(true)
    expect(status.extensionConnected).toBe(false)
  })

  it("treats a moz-extension page as inside the extension too", async () => {
    vi.stubGlobal("indexedDB", fakeIndexedDb().indexedDB)
    vi.stubGlobal("location", { protocol: "moz-extension:" })
    await hydrateBulkStorage()
    expect((await getBulkStorageStatus()).insideExtension).toBe(true)
  })

  it("pings the extension from a normal page, and stays unconnected when it does not answer", async () => {
    vi.stubGlobal("indexedDB", fakeIndexedDb().indexedDB)
    const sendMessage = vi.fn((_id: string, _message: unknown, callback: (response: unknown) => void) => callback(undefined))
    vi.stubGlobal("chrome", { runtime: { sendMessage } })

    await hydrateBulkStorage({ extensionId: "abc" })

    expect(sendMessage).toHaveBeenCalledTimes(1)
    expect(sendMessage.mock.calls[0]![0]).toBe("abc")
    expect(sendMessage.mock.calls[0]![1]).toMatchObject({ type: "debate-ai:bulk-storage", op: "ping" })
    const status = await getBulkStorageStatus()
    expect(status.insideExtension).toBe(false)
    expect(status.extensionConnected).toBe(false)
  })
})

describe("persistent storage and usage reporting", () => {
  const stubStorage = (storage: unknown) => vi.stubGlobal("navigator", { storage })

  it("asks for persistence and reports it granted", async () => {
    vi.stubGlobal("indexedDB", fakeIndexedDb().indexedDB)
    const persist = vi.fn().mockResolvedValue(true)
    stubStorage({ persist, persisted: vi.fn().mockResolvedValue(false) })
    await hydrateBulkStorage({ extensionId: "" })
    expect(persist).toHaveBeenCalledTimes(1)
    expect((await getBulkStorageStatus()).persisted).toBe(true)
  })

  it("does not ask again when storage is already persisted", async () => {
    vi.stubGlobal("indexedDB", fakeIndexedDb().indexedDB)
    const persist = vi.fn().mockResolvedValue(false)
    stubStorage({ persist, persisted: vi.fn().mockResolvedValue(true) })
    await hydrateBulkStorage({ extensionId: "" })
    expect(persist).not.toHaveBeenCalled()
    expect((await getBulkStorageStatus()).persisted).toBe(true)
  })

  it("reports not persisted when the browser has no persist API or it throws", async () => {
    vi.stubGlobal("indexedDB", fakeIndexedDb().indexedDB)
    stubStorage({})
    await hydrateBulkStorage({ extensionId: "" })
    expect((await getBulkStorageStatus()).persisted).toBe(false)

    resetBulkStorageForTests()
    stubStorage({ persist: vi.fn().mockRejectedValue(new Error("no")) })
    await hydrateBulkStorage({ extensionId: "" })
    expect((await getBulkStorageStatus()).persisted).toBe(false)
  })

  it("reports usage and quota from the storage estimate", async () => {
    stubStorage({ estimate: vi.fn().mockResolvedValue({ usage: 1024, quota: 4096 }) })
    expect(await getBulkStorageStatus()).toMatchObject({ usage: 1024, quota: 4096 })
  })

  it("reports null usage when the estimate is missing or throws", async () => {
    stubStorage({})
    expect(await getBulkStorageStatus()).toMatchObject({ usage: null, quota: null })
    stubStorage({ estimate: vi.fn().mockRejectedValue(new Error("no")) })
    expect(await getBulkStorageStatus()).toMatchObject({ usage: null, quota: null })
  })
})
