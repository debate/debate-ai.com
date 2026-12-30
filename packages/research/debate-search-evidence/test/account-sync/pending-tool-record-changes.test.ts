/**
 * @fileoverview A tool record changed or deleted while signed in must survive a
 * save that never reached the account. Each test runs the real merge and
 * watcher against an in-memory account, and "a page load" drops everything but
 * `localStorage`, as a reload does.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  MAX_PENDING_TOOL_RECORD_CHANGES,
  PENDING_TOOL_RECORD_CHANGES_KEY,
  readPendingToolRecordChanges,
  setPendingToolRecordAccount,
  updatePendingToolRecordChanges,
} from "../../src/account-sync/pending-tool-record-changes";
import {
  flushToolRecords,
  getToolRecordCollectionSyncStatus,
  listToolRecordChangesOnClose,
  markToolRecordsSynced,
  notePendingToolRecordChanges,
  rememberMergedToolRecords,
  rememberOpenedToolRecords,
  resetToolRecordAutoSync,
  startToolRecordAutoSync,
  stopToolRecordAutoSync,
  toolRecordsBeforeMerge,
} from "../../src/account-sync/tool-record-auto-sync";
import {
  hydrateToolRecords,
  isToolRecordSyncEnabled,
  mirrorToolRecordSave,
  setToolRecordSyncEnabled,
} from "../../src/account-sync/tool-record-mirror";
import { resetToolRecordWriteBackoff } from "../../src/account-sync/tool-records-client";
import {
  MAX_TOOL_RECORDS_PER_PUSH,
  MAX_TOOL_RECORD_BYTES,
  findToolRecordCollection,
} from "../../src/account-sync/toolRecordCollections";

const KEY = "prepNotes";
const { storageKey, idField } = findToolRecordCollection(KEY)!;

type Note = Record<string, unknown>;
const note = (id: string, text: string): Note => ({ [idField]: id, text });

let account: Map<string, Note>;
/** What the server does with a write: apply it, refuse it, or apply it and lose the answer. */
let writes: "ok" | "down" | "answer-lost" | "signed-out";
let requests: string[];
/** Runs while a write is in flight. */
let duringWrite: (() => void) | null;
/** Runs after the account has read its records but before the page gets them. */
let duringRead: (() => void) | null;
/** Whether the account refuses to be read. */
let readsDown: boolean;

const readLocal = (): Note[] => JSON.parse(localStorage.getItem(storageKey) ?? "[]");
const writeLocal = (notes: Note[]) => localStorage.setItem(storageKey, JSON.stringify(notes));
const texts = (notes: Iterable<Note>) => Object.fromEntries([...notes].map((n) => [n[idField], n.text]));
const accountTexts = () => texts(account.values());
const pendingIds = () => {
  const { saves, deletes } = readPendingToolRecordChanges(KEY);
  return { saves: [...saves], deletes: [...deletes] };
};

/** A fresh page: in-memory state is gone, then the account merge runs. */
async function loadPage(accountId = "user-1") {
  stopToolRecordAutoSync();
  resetToolRecordAutoSync();
  resetToolRecordWriteBackoff();
  setPendingToolRecordAccount(accountId);
  setToolRecordSyncEnabled(true);
  rememberOpenedToolRecords();
  return mergeAccount(accountId);
}

/** The account merge on a page that is already open, as `useToolRecordSync` runs it. */
async function mergeAccount(accountId = "user-1") {
  const result = await hydrateToolRecords(KEY, {
    accountId,
    before: toolRecordsBeforeMerge(KEY),
    onMerged: (records) => rememberMergedToolRecords(KEY, records),
  });
  markToolRecordsSynced(KEY, result.unsent);
  return result;
}

beforeEach(async () => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
  vi.stubGlobal("window", undefined);
  vi.stubGlobal("StorageEvent", undefined);
  account = new Map([
    ["a", note("a", "a1")],
    ["b", note("b", "b1")],
  ]);
  writes = "ok";
  requests = [];
  duringWrite = null;
  duringRead = null;
  readsDown = false;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const [collection, id] = url.replace("/api/tool-records/", "").split("/").map(decodeURIComponent);
    if (method === "GET") {
      if (readsDown) {
        duringRead?.();
        return Response.json({ error: "down" }, { status: 503 });
      }
      const answer = Response.json(collection === KEY ? [...account.values()] : []);
      duringRead?.();
      return answer;
    }
    requests.push(id ? `${method} ${id}` : method);
    duringWrite?.();
    if (writes === "signed-out") return Response.json({ error: "Sign in to sync" }, { status: 401 });
    if (writes === "down") return Response.json({ error: "down" }, { status: 503 });
    if (method === "DELETE") account.delete(id!);
    else {
      const { records } = JSON.parse(String(init!.body)) as { records: Note[] };
      if (records.length > MAX_TOOL_RECORDS_PER_PUSH) return Response.json({ error: "too many" }, { status: 413 });
      if (records.some((r) => JSON.stringify(r).length > MAX_TOOL_RECORD_BYTES)) {
        return Response.json({ error: "too large" }, { status: 413 });
      }
      for (const record of records) account.set(record[idField] as string, record);
    }
    if (writes === "answer-lost") throw new TypeError("Failed to fetch");
    return Response.json({ ok: true });
  });
  await loadPage();
  requests = [];
});

afterEach(() => {
  stopToolRecordAutoSync();
  resetToolRecordAutoSync();
  resetToolRecordWriteBackoff();
  setToolRecordSyncEnabled(false);
  setPendingToolRecordAccount(null);
  vi.unstubAllGlobals();
});

describe("changes the account never confirmed", () => {
  it("keeps an edit whose save failed, and sends it on the next page load", async () => {
    writeLocal([note("a", "a2"), note("b", "b1")]);
    writes = "down";
    await flushToolRecords();
    expect(pendingIds()).toEqual({ saves: ["a"], deletes: [] });

    writes = "ok";
    await loadPage();
    expect(texts(readLocal())).toEqual({ a: "a2", b: "b1" });
    expect(accountTexts()).toEqual({ a: "a2", b: "b1" });
    expect(localStorage.getItem(PENDING_TOOL_RECORD_CHANGES_KEY)).toBeNull();
  });

  it("keeps a delete that failed, and sends it on the next page load", async () => {
    writeLocal([note("b", "b1")]);
    writes = "down";
    await flushToolRecords();

    writes = "ok";
    await loadPage();
    expect(texts(readLocal())).toEqual({ b: "b1" });
    expect(accountTexts()).toEqual({ b: "b1" });
    expect(localStorage.getItem(PENDING_TOOL_RECORD_CHANGES_KEY)).toBeNull();
  });

  it("keeps an edit made just before the page closed, whose save never went out", async () => {
    writeLocal([note("a", "a2")]);
    notePendingToolRecordChanges();
    expect(requests).toEqual([]);

    await loadPage();
    expect(texts(readLocal())).toEqual({ a: "a2" });
    expect(accountTexts()).toEqual({ a: "a2" });
  });

  it("lists every changed tool before the first request, even during another flush", async () => {
    const other = findToolRecordCollection("coachingPrograms")!;
    markToolRecordsSynced(other.key);
    writeLocal([note("a", "a2"), note("b", "b1")]);
    duringWrite = () => {
      duringWrite = null;
      localStorage.setItem(other.storageKey, JSON.stringify([{ [other.idField]: "p1" }]));
      void flushToolRecords();
      expect([...readPendingToolRecordChanges(other.key).saves]).toEqual(["p1"]);
    };
    await flushToolRecords();
    expect(requests.length).toBeGreaterThan(0);
  });

  it("stays pending, and says so, while the account keeps failing", async () => {
    writeLocal([note("a", "a2")]);
    writes = "down";
    await flushToolRecords();
    const result = await loadPage();
    expect(result).toMatchObject({ synced: true, error: "down", unsent: ["a"] });
    expect(texts(readLocal())).toEqual({ a: "a2" });
    expect(pendingIds()).toEqual({ saves: ["a"], deletes: ["b"] });
    expect(getToolRecordCollectionSyncStatus(KEY)).toBe("pending");

    writes = "ok";
    await flushToolRecords();
    expect(accountTexts()).toEqual({ a: "a2" });
    expect(pendingIds()).toEqual({ saves: [], deletes: [] });
    expect(getToolRecordCollectionSyncStatus(KEY)).toBe("synced");
  });

  it("sends pending changes from a page that skipped the merge", async () => {
    writeLocal([note("b", "b1")]);
    writes = "down";
    await flushToolRecords();

    // A reload within the tab's merge window starts the watcher with no baseline.
    resetToolRecordAutoSync();
    resetToolRecordWriteBackoff();
    writes = "ok";
    await flushToolRecords();
    expect(accountTexts()).toEqual({ b: "b1" });
    expect(pendingIds()).toEqual({ saves: [], deletes: [] });
  });

  it("doesn't take a page's untouched records for edits when their upload fails", async () => {
    resetToolRecordAutoSync();
    vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal("document", { addEventListener() {}, removeEventListener() {}, visibilityState: "visible" });
    startToolRecordAutoSync();
    writes = "down";
    await flushToolRecords();
    await flushToolRecords();
    expect(pendingIds()).toEqual({ saves: [], deletes: [] });

    writeLocal([note("a", "a2"), note("b", "b1")]);
    await flushToolRecords();
    expect(pendingIds()).toEqual({ saves: ["a"], deletes: [] });
  });

  it("re-sends a record changed back after a save that landed without an answer", async () => {
    writeLocal([note("a", "a2"), note("b", "b1")]);
    writes = "answer-lost";
    await flushToolRecords();
    expect(accountTexts().a).toBe("a2");

    writes = "ok";
    writeLocal([note("a", "a1"), note("b", "b1")]);
    await flushToolRecords();
    expect(accountTexts().a).toBe("a1");
    expect(pendingIds()).toEqual({ saves: [], deletes: [] });
  });

  it("keeps a record pending when it changed again while its save was in flight", async () => {
    writeLocal([note("a", "a2"), note("b", "b1")]);
    duringWrite = () => writeLocal([note("a", "a3"), note("b", "b1")]);
    await flushToolRecords();
    expect(accountTexts().a).toBe("a2");
    expect(pendingIds().saves).toEqual(["a"]);

    duringWrite = null;
    await loadPage();
    expect(texts(readLocal()).a).toBe("a3");
    expect(accountTexts().a).toBe("a3");
  });

  it("keeps an edit too large for the account instead of the account's older copy", async () => {
    const big = "x".repeat(MAX_TOOL_RECORD_BYTES);
    writeLocal([note("a", big), note("b", "b1")]);
    await flushToolRecords();
    const result = await loadPage();
    expect(result.error).toMatch(/too large/);
    expect(texts(readLocal()).a).toBe(big);
    expect(accountTexts().a).toBe("a1");
  });
});

describe("edits made while the account is still loading", () => {
  it("keeps an edit, a new record and a delete, and sends all three", async () => {
    duringRead = () => writeLocal([note("a", "a2"), note("c", "c1")]);
    await loadPage();
    expect(texts(readLocal())).toEqual({ a: "a2", c: "c1" });
    expect(accountTexts()).toEqual({ a: "a2", c: "c1" });
    expect(pendingIds()).toEqual({ saves: [], deletes: [] });
  });

  it("still takes another device's edits of the records left alone", async () => {
    account.set("b", note("b", "from phone"));
    duringRead = () => writeLocal([note("a", "a2"), note("b", "b1")]);
    await loadPage();
    expect(texts(readLocal())).toEqual({ a: "a2", b: "from phone" });
    expect(accountTexts()).toEqual({ a: "a2", b: "from phone" });
  });

  it("keeps an edit made during a later merge of the same page", async () => {
    duringRead = () => writeLocal([note("a", "a2"), note("b", "b1")]);
    await mergeAccount();
    expect(texts(readLocal()).a).toBe("a2");
    expect(accountTexts().a).toBe("a2");
  });

  it("keeps the edit when the account doesn't answer, and sends it at the next flush", async () => {
    readsDown = true;
    duringRead = () => writeLocal([note("a", "a2"), note("b", "b1")]);
    expect((await loadPage()).synced).toBe(false);
    expect(pendingIds()).toEqual({ saves: ["a"], deletes: [] });

    await flushToolRecords();
    expect(accountTexts()).toEqual({ a: "a2", b: "b1" });
    expect(pendingIds()).toEqual({ saves: [], deletes: [] });
  });

  it("keeps an edit made while the merge was sending something else", async () => {
    writeLocal([note("a", "a1"), note("b", "b1"), note("c", "c1")]);
    duringWrite = () => writeLocal([note("a", "a2"), note("c", "c1")]);
    await loadPage();
    expect(pendingIds()).toEqual({ saves: ["a"], deletes: ["b"] });

    duringWrite = null;
    await flushToolRecords();
    expect(accountTexts()).toEqual({ a: "a2", c: "c1" });
  });

  it("doesn't send back what another frame's merge adopted meanwhile", async () => {
    account = new Map([["a", note("a", "from phone")], ["c", note("c", "new on phone")]]);
    duringRead = () => writeLocal([...account.values()]);
    await loadPage();
    expect(requests).toEqual([]);
    expect(texts(readLocal())).toEqual({ a: "from phone", c: "new on phone" });
  });
});

describe("a page closed before the account merge finished", () => {
  let listeners: Map<string, (event?: unknown) => void>;
  let stopListing: () => void;
  let answerFetch: typeof fetch;

  const fire = (type: string, event?: unknown) => listeners.get(type)!(event);

  /** Another frame's write, whose `storage` event the browser delivers here. */
  const otherFrameWrites = (notes: Note[]) => {
    const oldValue = localStorage.getItem(storageKey);
    writeLocal(notes);
    fire("storage", { key: storageKey, oldValue, newValue: localStorage.getItem(storageKey), isTrusted: true });
  };

  /** Opens a page whose requests are never answered, as one closed early sees them. */
  const openPage = async () => {
    answerFetch = fetch;
    await new Promise<void>((asked) => {
      vi.stubGlobal("fetch", () => {
        asked();
        return new Promise(() => {});
      });
      void loadPage();
    });
  };

  /** Closes that page and opens another, which the account does answer. */
  const reopen = async () => {
    stopListing();
    vi.stubGlobal("fetch", answerFetch);
    await loadPage();
  };

  beforeEach(() => {
    listeners = new Map();
    const target = {
      addEventListener: (type: string, listener: () => void) => void listeners.set(type, listener),
      removeEventListener: (type: string) => void listeners.delete(type),
    };
    vi.stubGlobal("window", target);
    vi.stubGlobal("document", { ...target, visibilityState: "visible" });
    stopListing = listToolRecordChangesOnClose();
  });

  afterEach(() => stopListing());

  it("keeps an edit, a new record and a delete, and sends them on the next page load", async () => {
    await openPage();
    writeLocal([note("a", "a2"), note("c", "c1")]);
    fire("pagehide");
    expect(pendingIds()).toEqual({ saves: ["a", "c"], deletes: ["b"] });

    await reopen();
    expect(texts(readLocal())).toEqual({ a: "a2", c: "c1" });
    expect(accountTexts()).toEqual({ a: "a2", c: "c1" });
    expect(pendingIds()).toEqual({ saves: [], deletes: [] });
  });

  it("lists edits when the tab is hidden, but not when it is shown again", async () => {
    await openPage();
    writeLocal([note("a", "a2"), note("b", "b1")]);
    fire("visibilitychange");
    expect(pendingIds().saves).toEqual([]);
    (document as unknown as { visibilityState: string }).visibilityState = "hidden";
    fire("visibilitychange");
    expect(pendingIds().saves).toEqual(["a"]);
  });

  it("doesn't list what another frame wrote, but does list its own edits around it", async () => {
    await openPage();
    writeLocal([note("a", "a2"), note("b", "b1")]);
    otherFrameWrites([note("a", "a2"), note("c", "from the account")]);
    writeLocal([note("a", "a2"), note("c", "from the account"), note("d", "d1")]);
    fire("pagehide");
    expect(pendingIds()).toEqual({ saves: ["a", "d"], deletes: [] });

    account = new Map([["a", note("a", "a1")], ["c", note("c", "newer on phone")]]);
    await reopen();
    expect(accountTexts()).toEqual({ a: "a2", c: "newer on phone", d: "d1" });
  });

  it("lists a record edited here after another frame wrote it", async () => {
    await openPage();
    otherFrameWrites([note("a", "from the account"), note("b", "b1")]);
    writeLocal([note("a", "edited here"), note("b", "b1")]);
    fire("pagehide");
    expect(pendingIds()).toEqual({ saves: ["a"], deletes: [] });
  });

  it("takes a panel's hand-made storage event for an edit made here", async () => {
    await openPage();
    const oldValue = localStorage.getItem(storageKey);
    writeLocal([note("a", "a2"), note("b", "b1")]);
    fire("storage", { key: storageKey, oldValue, newValue: localStorage.getItem(storageKey), isTrusted: false });
    fire("pagehide");
    expect(pendingIds().saves).toEqual(["a"]);
  });

  it("doesn't take a cleared browser for a delete of every record", async () => {
    await openPage();
    localStorage.removeItem(storageKey);
    fire("storage", { key: null, oldValue: null, newValue: null, isTrusted: true });
    fire("pagehide");
    expect(pendingIds()).toEqual({ saves: [], deletes: [] });
  });

  it("doesn't list what the merge itself adopted, closed while it is sending", async () => {
    writeLocal([note("a", "a1"), note("b", "b1"), note("mine", "m1")]);
    account.set("b", note("b", "from phone"));
    account.set("c", note("c", "new on phone"));
    let listed: ReturnType<typeof pendingIds> | undefined;
    duringWrite = () => {
      writeLocal(readLocal().map((n) => (n[idField] === "a" ? note("a", "a2") : n)));
      fire("pagehide");
      listed = pendingIds();
    };
    await loadPage();
    expect(listed).toEqual({ saves: ["a"], deletes: [] });

    duringWrite = null;
    await flushToolRecords();
    expect(accountTexts()).toEqual({ a: "a2", b: "from phone", c: "new on phone", mine: "m1" });
    expect(pendingIds()).toEqual({ saves: [], deletes: [] });
  });

  it("lists nothing before the account is known, and stops when told to", async () => {
    await openPage();
    setPendingToolRecordAccount(null);
    writeLocal([note("a", "a2"), note("b", "b1")]);
    fire("pagehide");
    expect(localStorage.getItem(PENDING_TOOL_RECORD_CHANGES_KEY)).toBeNull();
    stopListing();
    expect([...listeners.keys()]).toEqual([]);
  });
});

describe("changes made after the login expired mid-visit", () => {
  let listeners: Map<string, (event?: unknown) => void>;

  /** Runs the watcher's own listener, as the browser would. */
  const fire = (type: string, event?: unknown) => listeners.get(type)!(event);

  /** Another tab's write, whose `storage` event the browser delivers here. */
  const otherTabWrites = (notes: Note[]) => {
    const oldValue = localStorage.getItem(storageKey);
    writeLocal(notes);
    fire("storage", { key: storageKey, oldValue, newValue: localStorage.getItem(storageKey), isTrusted: true });
  };

  beforeEach(async () => {
    listeners = new Map();
    const target = {
      addEventListener: (type: string, listener: () => void) => void listeners.set(type, listener),
      removeEventListener: (type: string) => void listeners.delete(type),
    };
    vi.stubGlobal("window", target);
    vi.stubGlobal("document", { ...target, visibilityState: "visible" });
    startToolRecordAutoSync();
    writes = "signed-out";
  });

  /** A save the account refuses, after which this page stops sending. */
  async function expire() {
    writeLocal([note("a", "a2"), note("b", "b1")]);
    await flushToolRecords();
    expect(isToolRecordSyncEnabled()).toBe(false);
    requests = [];
  }

  it("keeps a later edit and delete, sends nothing meanwhile, and sends both after signing in", async () => {
    await expire();
    writeLocal([note("a", "a3")]);
    fire("pagehide");
    expect(requests).toEqual([]);
    expect(pendingIds()).toEqual({ saves: ["a"], deletes: ["b"] });

    writes = "ok";
    await loadPage();
    expect(texts(readLocal())).toEqual({ a: "a3" });
    expect(accountTexts()).toEqual({ a: "a3" });
    expect(pendingIds()).toEqual({ saves: [], deletes: [] });
  });

  it("keeps the edit whose own instant save found the login expired", async () => {
    writeLocal([note("a", "a2"), note("b", "b1")]);
    mirrorToolRecordSave(KEY, note("a", "a2"));
    await vi.waitFor(() => expect(isToolRecordSyncEnabled()).toBe(false));
    fire("pagehide");

    writes = "ok";
    await loadPage();
    expect(accountTexts().a).toBe("a2");
  });

  it("doesn't list what another tab wrote, but does list its own edits around it", async () => {
    await expire();
    writeLocal([note("a", "a2")]); // This page deletes b, and hasn't ticked yet.
    otherTabWrites([note("a", "a2"), note("c", "from the account")]);
    fire("pagehide");
    expect(pendingIds()).toEqual({ saves: ["a"], deletes: ["b"] });

    writeLocal([note("a", "a2"), note("c", "edited here")]);
    fire("pagehide");
    expect(pendingIds()).toEqual({ saves: ["a", "c"], deletes: ["b"] });
  });

  it("lists an edit made between another tab's write and hearing of it", async () => {
    await expire();
    const oldValue = localStorage.getItem(storageKey);
    const newValue = JSON.stringify([note("a", "a2"), note("b", "from the account")]);
    writeLocal([note("a", "a2"), note("b", "edited here")]);
    fire("storage", { key: storageKey, oldValue, newValue, isTrusted: true });
    fire("pagehide");
    expect(pendingIds()).toEqual({ saves: ["a", "b"], deletes: [] });
  });

  it("takes a panel's hand-made storage event for an edit made here", async () => {
    await expire();
    writeLocal([note("a", "a2"), note("b", "b2")]);
    fire("storage", { key: storageKey, isTrusted: false });
    expect(pendingIds().saves).toEqual(["a", "b"]);
  });

  it("doesn't take a cleared browser for a delete of every record", async () => {
    await expire();
    localStorage.removeItem(storageKey);
    localStorage.removeItem(PENDING_TOOL_RECORD_CHANGES_KEY);
    fire("storage", { key: null, oldValue: null, newValue: null, isTrusted: true });
    fire("pagehide");
    expect(pendingIds()).toEqual({ saves: [], deletes: [] });
  });
});

describe("what the pending list must not do", () => {
  it("still adopts another device's edits and deletes nothing once everything is confirmed", async () => {
    writeLocal([note("a", "a2"), note("b", "b1")]);
    await flushToolRecords();
    account.set("a", note("a", "from phone"));
    account.set("c", note("c", "new on phone"));
    requests = [];
    await loadPage();
    expect(texts(readLocal())).toEqual({ a: "from phone", b: "b1", c: "new on phone" });
    expect(requests).toEqual([]);
  });

  it("never applies one account's pending changes to another", async () => {
    writeLocal([note("b", "b1")]);
    writes = "down";
    await flushToolRecords();

    writes = "ok";
    requests = [];
    await loadPage("user-2");
    expect(requests).toEqual([]);
    expect(accountTexts()).toEqual({ a: "a1", b: "b1" });
  });

  it("doesn't baseline the next account from a flush that outlived a sign-out", async () => {
    writeLocal([note("a", "a2"), note("b", "b1")]);
    duringWrite = () => resetToolRecordAutoSync();
    await flushToolRecords();
    expect(getToolRecordCollectionSyncStatus(KEY)).toBe("unknown");
  });

  it("keeps a pending edit of a record another device deleted, except where deletes propagate", async () => {
    writeLocal([note("a", "a2"), note("b", "b1")]);
    notePendingToolRecordChanges();
    account.delete("a");
    await loadPage();
    expect(accountTexts()).toEqual({ a: "a2", b: "b1" });

    const pins = findToolRecordCollection("pinnedDebates")!;
    expect(pins.propagateRemoteDeletes).toBe(true);
    let held: Note[] = [{ roundId: "r1", pinnedAt: 1 }];
    const sent: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
      if (init?.method) sent.push(init.method);
      return Response.json(init?.method ? { ok: true } : held);
    });
    await hydrateToolRecords(pins.key, { accountId: "user-1" });
    markToolRecordsSynced(pins.key);
    localStorage.setItem(pins.storageKey, JSON.stringify([{ roundId: "r1", pinnedAt: 2 }]));
    notePendingToolRecordChanges();
    held = [];
    expect(await hydrateToolRecords(pins.key, { accountId: "user-1" })).toMatchObject({ removed: 1 });
    expect(localStorage.getItem(pins.storageKey)).toBe("[]");
    expect(readPendingToolRecordChanges(pins.key).saves.size).toBe(0);
    expect(sent).toEqual([]);
  });
});

describe("the first push of a browser's own records", () => {
  it("goes up in batches, past one oversized record", async () => {
    account.clear();
    localStorage.removeItem(storageKey);
    await loadPage();
    const many = Array.from({ length: MAX_TOOL_RECORDS_PER_PUSH + 1 }, (_, i) => note(`n${i}`, "t"));
    writeLocal([note("big", "x".repeat(MAX_TOOL_RECORD_BYTES)), ...many]);
    const result = await loadPage();
    expect(result.pushed).toBe(many.length);
    expect(account.size).toBe(many.length);
    expect(result.error).toMatch(/1 record\(s\) too large/);
  });
});

describe("the stored list", () => {
  it("records nothing without a known account", () => {
    setPendingToolRecordAccount(null);
    updatePendingToolRecordChanges(KEY, { saved: ["a"] });
    expect(localStorage.getItem(PENDING_TOOL_RECORD_CHANGES_KEY)).toBeNull();
  });

  it("holds an id as a save or a delete, never both, and keeps the newest", () => {
    updatePendingToolRecordChanges(KEY, { saved: ["a"] });
    updatePendingToolRecordChanges(KEY, { deleted: ["a"] });
    expect(pendingIds()).toEqual({ saves: [], deletes: ["a"] });
    const ids = Array.from({ length: MAX_PENDING_TOOL_RECORD_CHANGES + 1 }, (_, i) => `n${i}`);
    updatePendingToolRecordChanges(KEY, { saved: ids });
    expect(pendingIds().saves).toEqual(ids.slice(1));
  });

  it("reads damaged storage as nothing pending", () => {
    for (const raw of ["{", "[]", '{"accountId":"user-1"}', '{"accountId":"user-1","collections":{"prepNotes":{"saves":5}}}']) {
      localStorage.setItem(PENDING_TOOL_RECORD_CHANGES_KEY, raw);
      expect(pendingIds()).toEqual({ saves: [], deletes: [] });
    }
  });

  it("doesn't throw when storage is full", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {},
    });
    expect(() => updatePendingToolRecordChanges(KEY, { saved: ["a"] })).not.toThrow();
  });
});
