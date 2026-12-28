// @vitest-environment jsdom
/**
 * @fileoverview The write-once history baseline: which local records count as
 * deleted on another device, and what each merge and save remembers.
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createSyncedHistoryBaseline } from "../../src/account-sync/synced-history-baseline";
import { readSyncedIdBaseline, writeSyncedIdBaseline } from "../../src/account-sync/synced-id-baseline";

const KEY = "history";
const held = (account = "alex") => readSyncedIdBaseline(account, KEY);

beforeEach(() => localStorage.clear());

describe("createSyncedHistoryBaseline", () => {
  it("takes nothing for a delete on the first merge, and remembers the account's ids", () => {
    const merge = createSyncedHistoryBaseline(KEY).startMerge();
    expect(merge.settle("alex", ["a", "b"], ["a"])).toEqual(new Set());
    expect(held()).toEqual(new Set(["a"]));
  });

  it("names the local ids the account held and no longer holds", () => {
    writeSyncedIdBaseline("alex", KEY, ["gone", "kept", "gone-here-too"]);
    const merge = createSyncedHistoryBaseline(KEY).startMerge();
    expect(merge.settle("alex", ["gone", "kept", "new"], ["kept"])).toEqual(new Set(["gone"]));
    expect(held()).toEqual(new Set(["kept"]));
  });

  it("doesn't take a record another tab saved during the request for a delete", () => {
    writeSyncedIdBaseline("alex", KEY, []);
    const merge = createSyncedHistoryBaseline(KEY).startMerge();
    writeSyncedIdBaseline("alex", KEY, ["other-tab"]);
    expect(merge.settle("alex", ["other-tab"], [])).toEqual(new Set());
  });

  it("changes nothing when the answer doesn't name its account", () => {
    writeSyncedIdBaseline("alex", KEY, ["a"]);
    const baseline = createSyncedHistoryBaseline(KEY);
    expect(baseline.startMerge().settle(null, ["a"], [])).toEqual(new Set());
    baseline.saved("b");
    expect(held()).toEqual(new Set(["a"]));
  });

  it("remembers a save under the merged account only", () => {
    const baseline = createSyncedHistoryBaseline(KEY);
    baseline.saved("too-early");
    expect(held()).toBeNull();
    baseline.startMerge().settle("alex", [], []);
    baseline.saved("a");
    expect(held()).toEqual(new Set(["a"]));

    writeSyncedIdBaseline("sam", KEY, ["s"]); // Another tab merged a different account.
    baseline.saved("b");
    expect(held("sam")).toEqual(new Set(["s"]));
  });

  it("takes nothing for a delete when storage can't be read", () => {
    writeSyncedIdBaseline("alex", KEY, ["a"]);
    const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const merge = createSyncedHistoryBaseline(KEY).startMerge();
    expect(merge.settle("alex", ["a"], [])).toEqual(new Set());
    read.mockRestore();
  });
});
