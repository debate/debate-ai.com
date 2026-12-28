import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  getFlowAccountStatus,
  getFlowAccountStatusVersion,
  getRoundAccountStatus,
  getRoundAccountUpdatedAt,
  newerAccountVersion,
  noteFlowAccount,
  recordFlowRemovedFromAccount,
  recordFlowSavedToAccount,
  recordRoundRemovedFromAccount,
  recordRoundSavedToAccount,
  resetFlowAccountStatus,
  restoreFlowAccountBaselines,
  subscribeFlowAccountStatus,
} from "../src/state/flowAccountStatus";
import type { Flow, Round } from "../src/types/flow";

function makeFlow(overrides: Partial<Flow> = {}): Flow {
  return {
    content: "1AC",
    level: 0,
    columns: ["1AC", "1NC"],
    invert: false,
    focus: false,
    index: 0,
    lastFocus: [0],
    children: [],
    id: 1,
    ...overrides,
  };
}

function makeRound(overrides: Partial<Round> = {}): Round {
  return {
    id: 1,
    tournamentName: "Glenbrooks",
    roundLevel: "Octos",
    debaters: { aff: ["A", "B"], neg: ["C", "D"] },
    judges: [],
    flowIds: [1],
    timestamp: 1,
    status: "active",
    ...overrides,
  };
}

function stubLocalStorage(): Map<string, string> {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
  return store;
}

afterEach(() => {
  resetFlowAccountStatus();
  vi.unstubAllGlobals();
});

describe("flowAccountStatus", () => {
  it("is unknown until a save has been recorded this session", () => {
    expect(getFlowAccountStatus(makeFlow())).toBe("unknown");
  });

  it("reports saved while the content matches the last account save", () => {
    const flow = makeFlow();
    recordFlowSavedToAccount(flow);
    expect(getFlowAccountStatus(makeFlow())).toBe("saved");
  });

  it("reports unsaved once the flow is edited after a save", () => {
    recordFlowSavedToAccount(makeFlow());
    expect(getFlowAccountStatus(makeFlow({ content: "1AC (edited)" }))).toBe("unsaved");
  });

  it("tracks flows independently by id", () => {
    recordFlowSavedToAccount(makeFlow({ id: 1 }));
    expect(getFlowAccountStatus(makeFlow({ id: 2 }))).toBe("unknown");
  });

  it("marks a single flow removed, or forgets everything", () => {
    recordFlowSavedToAccount(makeFlow({ id: 1 }));
    recordFlowSavedToAccount(makeFlow({ id: 2 }));
    recordFlowRemovedFromAccount({ id: 1 });
    expect(getFlowAccountStatus(makeFlow({ id: 1 }))).toBe("removed");
    expect(getFlowAccountStatus(makeFlow({ id: 2 }))).toBe("saved");
    resetFlowAccountStatus();
    expect(getFlowAccountStatus(makeFlow({ id: 1 }))).toBe("unknown");
    expect(getFlowAccountStatus(makeFlow({ id: 2 }))).toBe("unknown");
  });

  it("notifies subscribers and bumps the version only on real changes", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeFlowAccountStatus(listener);
    const before = getFlowAccountStatusVersion();
    recordFlowSavedToAccount(makeFlow());
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getFlowAccountStatusVersion()).toBe(before + 1);
    restoreFlowAccountBaselines([{ clientId: 999, updatedAt: "2026-01-01T00:00:00.000Z" }]);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    resetFlowAccountStatus();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  describe("rounds", () => {
    it("is unknown, saved, then unsaved as the round changes", () => {
      expect(getRoundAccountStatus(makeRound())).toBe("unknown");
      recordRoundSavedToAccount(makeRound());
      expect(getRoundAccountStatus(makeRound())).toBe("saved");
      expect(getRoundAccountStatus(makeRound({ status: "completed" }))).toBe("unsaved");
    });

    it("keeps round and flow baselines separate even with the same id", () => {
      recordRoundSavedToAccount(makeRound({ id: 1 }));
      expect(getFlowAccountStatus(makeFlow({ id: 1 }))).toBe("unknown");
    });

    it("marks one round removed, and reset clears rounds too", () => {
      recordRoundSavedToAccount(makeRound({ id: 1 }));
      recordRoundSavedToAccount(makeRound({ id: 2 }));
      recordRoundRemovedFromAccount({ id: 1 });
      expect(getRoundAccountStatus(makeRound({ id: 1 }))).toBe("removed");
      expect(getRoundAccountStatus(makeRound({ id: 2 }))).toBe("saved");
      resetFlowAccountStatus();
      expect(getRoundAccountStatus(makeRound({ id: 2 }))).toBe("unknown");
    });
  });

  describe("removed from the account", () => {
    it("is removed, for flows and rounds apart, until saved or reset", () => {
      recordFlowSavedToAccount(makeFlow());
      recordFlowRemovedFromAccount(makeFlow());
      expect(getFlowAccountStatus(makeFlow({ content: "edited" }))).toBe("removed");
      expect(getRoundAccountStatus(makeRound())).toBe("unknown");
      recordFlowSavedToAccount(makeFlow());
      expect(getFlowAccountStatus(makeFlow())).toBe("saved");

      recordRoundRemovedFromAccount(makeRound());
      expect(getRoundAccountStatus(makeRound())).toBe("removed");
      recordRoundSavedToAccount(makeRound());
      expect(getRoundAccountStatus(makeRound())).toBe("saved");

      recordFlowRemovedFromAccount(makeFlow());
      resetFlowAccountStatus();
      expect(getFlowAccountStatus(makeFlow())).toBe("unknown");
    });

    it("is cleared when the account lists the item again", () => {
      recordFlowRemovedFromAccount(makeFlow());
      restoreFlowAccountBaselines([]);
      expect(getFlowAccountStatus(makeFlow())).toBe("removed");
      restoreFlowAccountBaselines([{ clientId: 1, updatedAt: "2026-01-01T00:00:00.000Z" }]);
      expect(getFlowAccountStatus(makeFlow())).toBe("unknown");
    });

    const REMOVED_KEY = "debate:account-removed-items";

    /** What a reload does: a fresh copy of the module over the same localStorage. */
    async function reloadedModule() {
      vi.resetModules();
      return import("../src/state/flowAccountStatus");
    }

    it("is still removed after a reload, until the item is saved again", async () => {
      stubLocalStorage();
      recordFlowSavedToAccount(makeFlow(), "2026-01-01T00:00:00.000Z");
      recordFlowRemovedFromAccount({ id: 1 });
      recordRoundRemovedFromAccount({ id: 7 });

      const reloaded = await reloadedModule();
      expect(reloaded.getFlowAccountStatus(makeFlow({ content: "edited" }))).toBe("removed");
      expect(reloaded.getFlowAccountStatus(makeFlow({ id: 7 }))).toBe("unknown");
      expect(reloaded.getRoundAccountStatus(makeRound({ id: 7 }))).toBe("removed");

      reloaded.recordFlowSavedToAccount(makeFlow());
      const again = await reloadedModule();
      expect(again.getFlowAccountStatus(makeFlow())).toBe("unknown");
      expect(again.getRoundAccountStatus(makeRound({ id: 7 }))).toBe("removed");
    });

    it("follows a removal, and a new save, made in another tab", async () => {
      stubLocalStorage();
      recordFlowSavedToAccount(makeFlow());
      const otherTab = await reloadedModule();
      otherTab.recordFlowRemovedFromAccount({ id: 1 });
      expect(getFlowAccountStatus(makeFlow())).toBe("removed");
      otherTab.recordFlowSavedToAccount(makeFlow());
      expect(getFlowAccountStatus(makeFlow())).toBe("saved");
    });

    it("holds for the session when storage refuses the write, and ignores corrupt storage", () => {
      const store = stubLocalStorage();
      for (const raw of ["{not json", "null", JSON.stringify({ flows: "1", rounds: ["1", 1.5] })]) {
        store.set(REMOVED_KEY, raw);
        expect(getFlowAccountStatus(makeFlow())).toBe("unknown");
        expect(getRoundAccountStatus(makeRound())).toBe("unknown");
      }
      vi.stubGlobal("localStorage", {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: () => {
          throw new Error("quota");
        },
      });
      recordFlowRemovedFromAccount(makeFlow());
      expect(getFlowAccountStatus(makeFlow())).toBe("removed");
    });
  });

  describe("removals per account", () => {
    const REMOVED_KEY = "debate:account-removed-items";

    /** What a reload does: a fresh copy of the module over the same localStorage. */
    async function reloadedModule() {
      vi.resetModules();
      return import("../src/state/flowAccountStatus");
    }

    it("doesn't apply one account's removals to the next, and still has them when it returns", async () => {
      stubLocalStorage();
      noteFlowAccount("alex");
      recordFlowRemovedFromAccount({ id: 1 });
      recordRoundRemovedFromAccount({ id: 7 });

      const asSam = await reloadedModule();
      asSam.noteFlowAccount("sam");
      expect(asSam.getFlowAccountStatus(makeFlow())).toBe("unknown");
      expect(asSam.getRoundAccountStatus(makeRound({ id: 7 }))).toBe("unknown");
      // Sam saving, then removing, the same ids leaves Alex's removals alone.
      asSam.recordFlowSavedToAccount(makeFlow());
      asSam.recordFlowRemovedFromAccount({ id: 2 });

      const asAlex = await reloadedModule();
      asAlex.noteFlowAccount("alex");
      expect(asAlex.getFlowAccountStatus(makeFlow())).toBe("removed");
      expect(asAlex.getFlowAccountStatus(makeFlow({ id: 2 }))).toBe("unknown");
      expect(asAlex.getRoundAccountStatus(makeRound({ id: 7 }))).toBe("removed");
    });

    it("counts any account's removal until the account is known, then tells subscribers", async () => {
      stubLocalStorage();
      noteFlowAccount("alex");
      recordFlowRemovedFromAccount({ id: 1 });

      const reloaded = await reloadedModule();
      expect(reloaded.getFlowAccountStatus(makeFlow())).toBe("removed");
      const listener = vi.fn();
      reloaded.subscribeFlowAccountStatus(listener);
      reloaded.noteFlowAccount(null);
      expect(reloaded.getFlowAccountStatus(makeFlow())).toBe("removed");
      expect(listener).not.toHaveBeenCalled();
      reloaded.noteFlowAccount("sam");
      reloaded.noteFlowAccount("sam");
      expect(reloaded.getFlowAccountStatus(makeFlow())).toBe("unknown");
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("gives removals stored without an account to the first account that answers", async () => {
      const store = stubLocalStorage();
      store.set(REMOVED_KEY, JSON.stringify({ flows: [1], rounds: [7] }));
      noteFlowAccount("alex");
      expect(getFlowAccountStatus(makeFlow())).toBe("removed");
      expect(getRoundAccountStatus(makeRound({ id: 7 }))).toBe("removed");

      const asSam = await reloadedModule();
      asSam.noteFlowAccount("sam");
      expect(asSam.getFlowAccountStatus(makeFlow())).toBe("unknown");
      expect(asSam.getRoundAccountStatus(makeRound({ id: 7 }))).toBe("unknown");
    });

    it("records a removal made before the account is known, even if another account removed the item too", async () => {
      stubLocalStorage();
      noteFlowAccount("alex");
      recordFlowRemovedFromAccount({ id: 1 });
      const asSam = await reloadedModule();
      asSam.recordFlowRemovedFromAccount({ id: 1 });
      asSam.noteFlowAccount("sam");
      expect(asSam.getFlowAccountStatus(makeFlow())).toBe("removed");
    });

    it("a save made before the account is known clears the removal", async () => {
      stubLocalStorage();
      noteFlowAccount("alex");
      recordFlowRemovedFromAccount({ id: 1 });
      const reloaded = await reloadedModule();
      reloaded.recordFlowSavedToAccount(makeFlow());
      expect(reloaded.getFlowAccountStatus(makeFlow())).toBe("saved");
      reloaded.noteFlowAccount("alex");
      expect(reloaded.getFlowAccountStatus(makeFlow())).toBe("saved");
    });

    it("drops the session's baselines when another account answers", () => {
      noteFlowAccount("alex");
      recordFlowSavedToAccount(makeFlow());
      recordRoundSavedToAccount(makeRound());
      noteFlowAccount("alex");
      expect(getFlowAccountStatus(makeFlow())).toBe("saved");
      noteFlowAccount("sam");
      expect(getFlowAccountStatus(makeFlow())).toBe("unknown");
      expect(getRoundAccountStatus(makeRound())).toBe("unknown");
    });

    it("ignores an accounts entry of the wrong shape", () => {
      const store = stubLocalStorage();
      for (const accounts of ["x", 5, null, { alex: null }, { alex: { flows: "1" } }]) {
        store.set(REMOVED_KEY, JSON.stringify({ accounts }));
        expect(getFlowAccountStatus(makeFlow())).toBe("unknown");
      }
    });
  });

  it("newerAccountVersion picks the later version, or whichever is known", () => {
    const [older, newer] = ["2026-10-05T10:00:00.000Z", "2026-10-05T10:00:01.000Z"];
    expect(newerAccountVersion(older, newer)).toBe(newer);
    expect(newerAccountVersion(newer, older)).toBe(newer);
    expect(newerAccountVersion(undefined, older)).toBe(older);
    expect(newerAccountVersion(older, null)).toBe(older);
    expect(newerAccountVersion(undefined, null)).toBeNull();
  });

  describe("persisted baselines", () => {
    const savedAt = "2026-10-05T10:00:00.000Z";

    it("answers a round's confirmed version until the round is removed", () => {
      stubLocalStorage();
      recordRoundSavedToAccount(makeRound(), savedAt);
      expect(getRoundAccountUpdatedAt(makeRound({ status: "completed" }))).toBe(savedAt);
      recordRoundRemovedFromAccount(makeRound());
      expect(getRoundAccountUpdatedAt(makeRound())).toBeNull();
    });

    /** Simulates a reload: in-memory baselines gone, localStorage kept. */
    function reload(store: Map<string, string>): void {
      const kept = store.get("debate:account-save-baselines");
      resetFlowAccountStatus();
      if (kept) store.set("debate:account-save-baselines", kept);
    }

    it("restores a baseline the account confirms by updatedAt", () => {
      const store = stubLocalStorage();
      recordFlowSavedToAccount(makeFlow(), savedAt);
      recordRoundSavedToAccount(makeRound(), savedAt);
      reload(store);
      expect(getFlowAccountStatus(makeFlow())).toBe("unknown");

      restoreFlowAccountBaselines([{ clientId: 1, updatedAt: savedAt }], [{ clientId: 1, updatedAt: savedAt }]);
      expect(getFlowAccountStatus(makeFlow())).toBe("saved");
      expect(getFlowAccountStatus(makeFlow({ content: "edited" }))).toBe("unsaved");
      expect(getRoundAccountStatus(makeRound())).toBe("saved");
    });

    it("does not restore when the account holds a different version or no copy", () => {
      const store = stubLocalStorage();
      recordFlowSavedToAccount(makeFlow(), savedAt);
      reload(store);
      restoreFlowAccountBaselines([{ clientId: 1, updatedAt: "2026-10-06T00:00:00.000Z" }]);
      expect(getFlowAccountStatus(makeFlow())).toBe("unknown");
      restoreFlowAccountBaselines([{ clientId: 2, updatedAt: savedAt }]);
      expect(getFlowAccountStatus(makeFlow())).toBe("unknown");
    });

    it("does not persist a save that has no updatedAt", () => {
      const store = stubLocalStorage();
      recordFlowSavedToAccount(makeFlow());
      reload(store);
      restoreFlowAccountBaselines([{ clientId: 1, updatedAt: savedAt }]);
      expect(getFlowAccountStatus(makeFlow())).toBe("unknown");
    });

    it("never overrides a baseline recorded this session", () => {
      stubLocalStorage();
      recordFlowSavedToAccount(makeFlow(), savedAt);
      recordFlowSavedToAccount(makeFlow({ content: "newer" }));
      restoreFlowAccountBaselines([{ clientId: 1, updatedAt: savedAt }]);
      expect(getFlowAccountStatus(makeFlow({ content: "newer" }))).toBe("saved");
      expect(getFlowAccountStatus(makeFlow())).toBe("unsaved");
    });

    it("removing and reset drop the persisted entries", () => {
      const store = stubLocalStorage();
      recordFlowSavedToAccount(makeFlow({ id: 1 }), savedAt);
      recordFlowSavedToAccount(makeFlow({ id: 2 }), savedAt);
      recordFlowRemovedFromAccount({ id: 1 });
      reload(store);
      restoreFlowAccountBaselines([
        { clientId: 1, updatedAt: savedAt },
        { clientId: 2, updatedAt: savedAt },
      ]);
      expect(getFlowAccountStatus(makeFlow({ id: 1 }))).toBe("unknown");
      expect(getFlowAccountStatus(makeFlow({ id: 2 }))).toBe("saved");

      resetFlowAccountStatus();
      restoreFlowAccountBaselines([{ clientId: 2, updatedAt: savedAt }]);
      expect(getFlowAccountStatus(makeFlow({ id: 2 }))).toBe("unknown");
    });

    it("ignores corrupt storage and a throwing localStorage", () => {
      const store = stubLocalStorage();
      store.set("debate:account-save-baselines", "{not json");
      expect(() => restoreFlowAccountBaselines([{ clientId: 1, updatedAt: savedAt }])).not.toThrow();
      store.set("debate:account-save-baselines", JSON.stringify({ flows: { 1: { hash: 5 } } }));
      restoreFlowAccountBaselines([{ clientId: 1, updatedAt: savedAt }]);
      expect(getFlowAccountStatus(makeFlow())).toBe("unknown");

      vi.stubGlobal("localStorage", {
        getItem: () => {
          throw new Error("blocked");
        },
        setItem: () => {
          throw new Error("blocked");
        },
      });
      expect(() => recordFlowSavedToAccount(makeFlow(), savedAt)).not.toThrow();
      expect(getFlowAccountStatus(makeFlow())).toBe("saved");
    });
  });
});
