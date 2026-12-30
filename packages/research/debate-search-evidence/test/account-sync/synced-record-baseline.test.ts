/**
 * @fileoverview The version-aware account baseline for editable records: the
 * exact copy the account held and lost was deleted on another device; an
 * edited, unsaved or unversioned copy never counts as deleted.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createSyncedRecordBaseline, readAccountRecords } from "../../src/account-sync/synced-record-baseline";
import { readSyncedIdBaseline, writeSyncedIdBaseline } from "../../src/account-sync/synced-id-baseline";

const KEY = "drillSets";
const v = (id: string, updatedAt?: number) => ({ id, updatedAt });

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

/** One page load's merge: fresh state, same storage. */
function merge(accountId: string | null, local: ReturnType<typeof v>[], account: ReturnType<typeof v>[]) {
  const baseline = createSyncedRecordBaseline(KEY);
  const deleted = [...baseline.startMerge().settle(accountId, local, account)];
  return { baseline, deleted };
}

describe("settle", () => {
  it("finds the exact copies the account held last time and lacks now", () => {
    expect(merge("alex", [v("a", 1), v("b", 1)], [v("a", 1), v("b", 1)]).deleted).toEqual([]);
    expect(merge("alex", [v("a", 1), v("b", 1), v("new", 1)], [v("b", 1)]).deleted).toEqual(["a"]);
  });

  it("doesn't count a copy edited since, or one with no version", () => {
    merge("alex", [], [v("edited", 1), v("old")]);
    expect(merge("alex", [v("edited", 2), v("old")], []).deleted).toEqual([]);
  });

  it("handles ids holding the separator", () => {
    merge("alex", [], [v("round:1", 1)]);
    expect(merge("alex", [v("round:1", 1), v("1", 1)], []).deleted).toEqual(["round:1"]);
  });

  it("finds nothing for another account, or an answer that names none, which also leaves the baseline alone", () => {
    merge("alex", [], [v("a", 1)]);
    expect(merge(null, [v("a", 1)], []).deleted).toEqual([]);
    expect(merge("alex", [v("a", 1)], []).deleted).toEqual(["a"]);
    merge("alex", [], [v("a", 1)]);
    expect(merge("sam", [v("a", 1)], []).deleted).toEqual([]);
  });

  it("doesn't take a record another tab saved while the account was answering for a deleted one", () => {
    merge("alex", [], []);
    const pending = createSyncedRecordBaseline(KEY).startMerge();
    writeSyncedIdBaseline("alex", KEY, ["1:a"]);
    expect([...pending.settle("alex", [v("a", 1)], [])]).toEqual([]);
  });

  it("finds nothing when storage is out of reach", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {},
    });
    expect(merge("alex", [v("a", 1)], []).deleted).toEqual([]);
  });
});

describe("trackSave", () => {
  it("remembers a copy once its save goes through, in place of the older one", () => {
    const { baseline } = merge("alex", [], [v("a", 1), v("b", 1)]);
    const saved = baseline.trackSave(v("a", 2));
    expect(readSyncedIdBaseline("alex", KEY)).toEqual(new Set(["1:a", "1:b"]));
    saved();
    expect(readSyncedIdBaseline("alex", KEY)).toEqual(new Set(["1:b", "2:a"]));
    baseline.trackSave(v("unversioned"))();
    expect(readSyncedIdBaseline("alex", KEY)?.size).toBe(2);
  });

  it("does nothing before a merge has named the account", () => {
    merge("alex", [], []);
    createSyncedRecordBaseline(KEY).trackSave(v("a", 1))();
    expect(readSyncedIdBaseline("alex", KEY)).toEqual(new Set());
  });

  it("never credits a save to an account that signed in while it was on its way", () => {
    const { baseline } = merge("alex", [], []);
    const saved = baseline.trackSave(v("a", 1));
    baseline.startMerge().settle("sam", [], []);
    saved();
    expect(readSyncedIdBaseline("sam", KEY)).toEqual(new Set());
  });
});

describe("forget", () => {
  it("keeps a record added back with the same version from looking deleted elsewhere", () => {
    const { baseline } = merge("alex", [], [v("a", 1), v("b:1", 1), v("c", 1)]);
    baseline.forget(["a", "b:1", "never-held"]);
    expect(readSyncedIdBaseline("alex", KEY)).toEqual(new Set(["1:c"]));
    expect(merge("alex", [v("a", 1), v("c", 1)], []).deleted).toEqual(["c"]);
  });

  it("does nothing without a baseline", () => {
    createSyncedRecordBaseline(KEY).forget(["a"]);
    expect(readSyncedIdBaseline("alex", KEY)).toBeNull();
  });
});

describe("readAccountRecords", () => {
  it.each([
    [{ "X-Account-Id": "alex" }, "alex"],
    [{}, null],
  ])("reads the records and whose they are (%o)", async (headers, accountId) => {
    const res = Response.json([{ id: "a" }], { headers: headers as Record<string, string> });
    expect(await readAccountRecords(res)).toEqual({ records: [{ id: "a" }], accountId });
  });
});
