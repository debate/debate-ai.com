// @vitest-environment jsdom
/** @fileoverview `state/pendingSprintSessionDeletes.ts`: the persisted list of cancels the account hasn't confirmed. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

type Pending = typeof import("../src/state/pendingSprintSessionDeletes");

/** A fresh copy of the module, as after a page reload. */
async function load(): Promise<Pending> {
  vi.resetModules();
  return import("../src/state/pendingSprintSessionDeletes");
}

const KEY = "sprintSessions:pendingAccountDeletes";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("pending sprint session deletes", () => {
  it("adds once, survives a reload, and removes the key when empty", async () => {
    const first = await load();
    first.addPendingSprintSessionDelete("a");
    first.addPendingSprintSessionDelete("a");
    first.addPendingSprintSessionDelete("b");

    const reloaded = await load();
    expect(reloaded.listPendingSprintSessionDeletes()).toEqual(["a", "b"]);
    reloaded.removePendingSprintSessionDelete("missing");
    reloaded.removePendingSprintSessionDelete("a");
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(["b"]);
    reloaded.removePendingSprintSessionDelete("b");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("ignores corrupt storage, non-lists and entries that aren't ids", async () => {
    const pending = await load();
    for (const raw of ["{not json", '{"a":1}', "null"]) {
      localStorage.setItem(KEY, raw);
      expect(pending.listPendingSprintSessionDeletes()).toEqual([]);
    }
    localStorage.setItem(KEY, JSON.stringify(["a", 1, null, "  ", "a", "b"]));
    expect(pending.listPendingSprintSessionDeletes()).toEqual(["a", "b"]);
  });

  it("keeps only the newest ids past the cap", async () => {
    const pending = await load();
    const max = pending.MAX_PENDING_SPRINT_SESSION_DELETES;
    localStorage.setItem(KEY, JSON.stringify(Array.from({ length: max }, (_, i) => `s${i}`)));
    pending.addPendingSprintSessionDelete("newest");
    const ids = pending.listPendingSprintSessionDeletes();
    expect(ids).toHaveLength(max);
    expect(ids[0]).toBe("s1");
    expect(ids.at(-1)).toBe("newest");
  });

  it("falls back to memory when storage can't be written or read", async () => {
    const pending = await load();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    pending.addPendingSprintSessionDelete("a");
    expect(pending.listPendingSprintSessionDeletes()).toEqual(["a"]);

    vi.restoreAllMocks();
    const blocked = await load();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(blocked.listPendingSprintSessionDeletes()).toEqual([]);
  });
});
