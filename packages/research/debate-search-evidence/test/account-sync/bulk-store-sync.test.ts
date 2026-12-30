/**
 * @fileoverview Flow history is kept in the bulk store (IndexedDB), not
 * `localStorage`, and still has to sync like every other tool. Each test runs
 * the real merge, watcher and bulk store against an in-memory account and an
 * in-memory IndexedDB. "A page load" drops everything but what a browser keeps:
 * `localStorage` and IndexedDB.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  type BulkStorageBackend,
  configureBulkStorage,
  getBulkItem,
  hydrateBulkStorage,
  removeBulkItem,
  resetBulkStorageForTests,
  setBulkItem,
  settleBulkWrites,
} from "../../src/account-sync/bulk-storage";
import {
  readPendingToolRecordChanges,
  setPendingToolRecordAccount,
} from "../../src/account-sync/pending-tool-record-changes";
import {
  flushToolRecords,
  markToolRecordsSynced,
  rememberOpenedToolRecords,
  resetToolRecordAutoSync,
  startToolRecordAutoSync,
  stopToolRecordAutoSync,
  toolRecordsBeforeMerge,
} from "../../src/account-sync/tool-record-auto-sync";
import { hydrateToolRecords, setToolRecordSyncEnabled } from "../../src/account-sync/tool-record-mirror";
import { resetToolRecordWriteBackoff } from "../../src/account-sync/tool-records-client";

const KEY = "flowHistory";
const STORAGE_KEY = "flow-history";

type Entry = { id: string; label: string };
const entry = (id: string, label = id): Entry => ({ id, label });

let account: Map<string, Entry>;
let disk: Map<string, string>;
let legacy: Map<string, string>;
let requests: string[];
/** Whether IndexedDB refuses writes. */
let diskFull: boolean;

const backend: BulkStorageBackend = {
  getMany: async (keys) => Object.fromEntries(keys.map((key) => [key, disk.get(key) ?? null])),
  set: async (key, value) => {
    if (diskFull) throw new DOMException("full", "QuotaExceededError");
    disk.set(key, value);
  },
  remove: async (key) => void disk.delete(key),
};

/** The history as the flow workspace reads and writes it. */
const readHistory = (): Entry[] => JSON.parse(getBulkItem(STORAGE_KEY) ?? "[]");
const saveHistory = async (entries: Entry[]) => {
  setBulkItem(STORAGE_KEY, JSON.stringify(entries));
  await settleBulkWrites();
};
const onDisk = (): Entry[] => JSON.parse(disk.get(STORAGE_KEY) ?? "[]");
const ids = (entries: Iterable<Entry>) => [...entries].map(({ id }) => id).sort();

/** A fresh page, before its account merge. */
function openPage() {
  stopToolRecordAutoSync();
  resetToolRecordAutoSync();
  resetToolRecordWriteBackoff();
  resetBulkStorageForTests();
  configureBulkStorage({ primary: backend });
  setPendingToolRecordAccount("user-1");
  setToolRecordSyncEnabled(true);
  rememberOpenedToolRecords();
}

/** The account merge, as `useToolRecordSync` runs it. */
async function merge() {
  const result = await hydrateToolRecords(KEY, { accountId: "user-1", before: toolRecordsBeforeMerge(KEY) });
  markToolRecordsSynced(KEY, result.unsent);
  await settleBulkWrites();
  return result;
}

beforeEach(() => {
  account = new Map();
  disk = new Map();
  legacy = new Map();
  requests = [];
  diskFull = false;
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => legacy.get(key) ?? null,
    setItem: (key: string, value: string) => void legacy.set(key, value),
    removeItem: (key: string) => void legacy.delete(key),
  });
  vi.stubGlobal("window", undefined);
  vi.stubGlobal("StorageEvent", undefined);
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const [collection, id] = url.replace("/api/tool-records/", "").split("/").map(decodeURIComponent);
    if (method === "GET") return Response.json(collection === KEY ? [...account.values()] : []);
    requests.push(id ? `${method} ${id}` : method);
    if (method === "DELETE") account.delete(id!);
    else for (const record of JSON.parse(String(init!.body)).records) account.set(record.id, record);
    return Response.json({ ok: true });
  });
});

afterEach(() => {
  stopToolRecordAutoSync();
  resetToolRecordAutoSync();
  resetToolRecordWriteBackoff();
  resetBulkStorageForTests();
  setToolRecordSyncEnabled(false);
  setPendingToolRecordAccount(null);
  vi.unstubAllGlobals();
});

describe("flow history in the bulk store", () => {
  it("keeps the account's history when the workspace opens after the merge", async () => {
    account = new Map([["1", entry("1")], ["2", entry("2")]]);
    openPage();
    await merge();
    await hydrateBulkStorage(); // Opening /debate, which also moves old localStorage copies out.
    await flushToolRecords();
    expect(requests).toEqual([]);
    expect(ids(account.values())).toEqual(["1", "2"]);
    expect(ids(readHistory())).toEqual(["1", "2"]);
  });

  it("keeps the account's history when the workspace saves a new entry, and uploads that entry", async () => {
    account = new Map([["1", entry("1")]]);
    openPage();
    await hydrateBulkStorage();
    await merge();
    await saveHistory([entry("2"), ...readHistory()]);
    await flushToolRecords();
    expect(ids(account.values())).toEqual(["1", "2"]);
  });

  it("uploads history this device already had", async () => {
    disk.set(STORAGE_KEY, JSON.stringify([entry("mine")]));
    account = new Map([["theirs", entry("theirs")]]);
    openPage();
    await merge();
    expect(ids(account.values())).toEqual(["mine", "theirs"]);
    expect(ids(onDisk())).toEqual(["mine", "theirs"]);
  });

  it("still deletes from the account what the user clears", async () => {
    account = new Map([["1", entry("1")], ["2", entry("2")]]);
    openPage();
    await merge();
    removeBulkItem(STORAGE_KEY);
    await flushToolRecords();
    expect(account.size).toBe(0);
  });

  it("leaves no second copy in localStorage", async () => {
    legacy.set(STORAGE_KEY, JSON.stringify([entry("old build")]));
    account = new Map([["1", entry("1")]]);
    openPage();
    await merge();
    expect(legacy.has(STORAGE_KEY)).toBe(false);
    expect(ids(onDisk())).toEqual(["1", "old build"]);
  });

  it("deletes and lists nothing while the store is still loading", async () => {
    account = new Map([["1", entry("1")]]);
    disk.set(STORAGE_KEY, JSON.stringify([entry("1")]));
    openPage();
    await merge();
    // The same baseline, with a store that has not been read yet.
    resetBulkStorageForTests();
    configureBulkStorage({ primary: backend });
    await flushToolRecords();
    expect(requests).toEqual([]);
    expect(readPendingToolRecordChanges(KEY).deletes.size).toBe(0);
  });

  it("keeps what another tab saved since this page opened", async () => {
    openPage();
    await merge();
    disk.set(STORAGE_KEY, JSON.stringify([entry("other tab")]));
    account = new Map([["phone", entry("phone")]]);
    await merge();
    expect(ids(onDisk())).toEqual(["other tab", "phone"]);
    expect(ids(account.values())).toEqual(["other tab", "phone"]);
  });

  it("keeps an entry IndexedDB refused, and uploads it", async () => {
    disk.set(STORAGE_KEY, JSON.stringify([entry("1")]));
    openPage();
    await merge();
    diskFull = true;
    await saveHistory([entry("2"), ...readHistory()]);
    await merge();
    expect(ids(readHistory())).toEqual(["1", "2"]);
    expect(ids(account.values())).toEqual(["1", "2"]);
  });

  it("doesn't read an evicted store as a delete of every entry", async () => {
    account = new Map([["1", entry("1")]]);
    openPage();
    await merge();
    disk.clear();
    await merge();
    expect(ids(account.values())).toEqual(["1"]);
    expect(ids(onDisk())).toEqual(["1"]);
  });

  it("gives up on a store that never answers, and changes nothing", async () => {
    vi.useFakeTimers();
    try {
      account = new Map([["1", entry("1")]]);
      openPage();
      configureBulkStorage({ primary: { ...backend, getMany: () => new Promise(() => {}) } });
      const result = hydrateToolRecords(KEY, { accountId: "user-1" });
      await vi.advanceTimersByTimeAsync(5_000);
      expect(await result).toMatchObject({ synced: false, error: expect.stringContaining("storage") });
      markToolRecordsSynced(KEY);
      await flushToolRecords();
      expect(requests).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("never asks for persistent storage, which only the workspace should", async () => {
    const persist = vi.fn(async () => true);
    vi.stubGlobal("navigator", { storage: { persist, persisted: async () => false } });
    openPage();
    await merge();
    expect(persist).not.toHaveBeenCalled();
    await hydrateBulkStorage();
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("loads the store for a page that skipped its merge", async () => {
    disk.set(STORAGE_KEY, JSON.stringify([entry("1")]));
    const target = { addEventListener: () => {}, removeEventListener: () => {} };
    vi.stubGlobal("window", target);
    vi.stubGlobal("document", { ...target, visibilityState: "visible" });
    openPage();
    startToolRecordAutoSync();
    await vi.waitFor(() => expect(readHistory()).toHaveLength(1));
    await flushToolRecords();
    expect(ids(account.values())).toEqual(["1"]);
  });
});
