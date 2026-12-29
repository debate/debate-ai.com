// @vitest-environment jsdom
/**
 * @fileoverview `createAccountPresetStore`: changes the account hasn't
 * confirmed outlive the page, are sent again, and are dropped once refused.
 * The fake account applies ops with the same `applyWordLimitPresetOp` the
 * `/api/settings` route uses, so refusals are the real ones.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createAccountPresetStore } from "../src/state/accountPresetStore";
import {
  applyWordLimitPresetOp,
  isValidWordLimitPresetsList,
  normalizePresetName,
  type WordLimitPreset,
  type WordLimitPresetOp,
} from "../src/state/wordLimitPresets";

const KEY = "test-presets";
const PENDING = "test-presets:pending";
const AC = { name: "AC", wordLimit: 500 };
const NC = { name: "NC", wordLimit: 800 };

let account: { id: string; presets: WordLimitPreset[] };
let failure: Error | null;
let sent: WordLimitPresetOp[];
const onlineListeners: EventListener[] = [];

const fetchAccount = vi.fn<() => Promise<{ accountId?: string; presets?: WordLimitPreset[] } | null>>();

async function saveOp(op: WordLimitPresetOp) {
  sent.push(op);
  if (failure) throw failure;
  const result = applyWordLimitPresetOp(account.presets, op);
  if (result.failure) throw Object.assign(new Error(result.failure), { status: 400 });
  account.presets = result.next;
}

/** A page load: a new store over the same browser storage. */
function page({ withEdit = true } = {}) {
  // The page before this one is gone, and its listener with it.
  for (const listener of onlineListeners.splice(0)) window.removeEventListener("online", listener);
  return createAccountPresetStore<WordLimitPreset, WordLimitPresetOp>({
    storageKey: KEY,
    pendingKey: PENDING,
    changeEvent: "test-presets-changed",
    maxPresets: 3,
    normalizeName: normalizePresetName,
    isValidList: isValidWordLimitPresetsList,
    fetchAccount,
    saveOp,
    ops: {
      add: (preset) => ({ addWordLimitPreset: preset }),
      ...(withEdit ? { edit: (preset: WordLimitPreset) => ({ updateWordLimitPreset: preset }) } : {}),
      remove: (name) => ({ removeWordLimitPreset: name }),
    },
  });
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const pending = () => JSON.parse(localStorage.getItem(PENDING) ?? "null") as unknown;

beforeEach(() => {
  localStorage.clear();
  account = { id: "u1", presets: [] };
  failure = null;
  sent = [];
  fetchAccount.mockReset().mockImplementation(async () => ({ accountId: account.id, presets: account.presets }));
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, "addEventListener").mockImplementation((type: string, listener: unknown) => {
    if (type === "online") onlineListeners.push(listener as EventListener);
    add(type, listener as EventListener);
  });
});

afterEach(() => {
  for (const listener of onlineListeners.splice(0)) window.removeEventListener("online", listener);
  vi.restoreAllMocks();
});

describe("createAccountPresetStore", () => {
  it("keeps an add, an edit and a remove whose saves failed, and sends them on the next load", async () => {
    account.presets = [NC, { name: "2NC", wordLimit: 900 }];
    let store = page();
    await store.load();
    failure = new Error("offline");
    store.sync({ kind: "add", preset: AC });
    store.sync({ kind: "edit", preset: { name: "NC", wordLimit: 850 } });
    store.sync({ kind: "remove", name: "2nc" });
    await settle();
    expect(account.presets).toHaveLength(2);

    failure = null;
    sent = [];
    store = page();
    await store.load();
    const expected = [{ name: "NC", wordLimit: 850 }, AC];
    expect(store.read()).toEqual(expected);
    await settle();
    // The remove goes first, to make room for the add.
    expect(sent[0]).toEqual({ removeWordLimitPreset: "2nc" });
    expect(account.presets).toEqual(expected);
    expect(pending()).toBeNull();
  });

  it("sends a change made before the account answered", async () => {
    account.presets = [NC];
    const store = page();
    const loading = store.load();
    store.sync({ kind: "add", preset: AC });
    expect(pending()).toEqual({ "": [{ kind: "add", preset: AC }] });
    await loading;
    await settle();
    expect(store.read()).toEqual([NC, AC]);
    expect(sent).toEqual([{ addWordLimitPreset: AC }]);
    expect(pending()).toBeNull();
  });

  it("keeps changes made while the account couldn't be read, across several pages", async () => {
    fetchAccount.mockRejectedValueOnce(new Error("500")).mockRejectedValueOnce(new Error("500"));
    let store = page();
    await store.load();
    store.sync({ kind: "add", preset: AC });

    store = page();
    await store.load();
    store.sync({ kind: "edit", preset: { ...AC, wordLimit: 600 } });

    store = page();
    await store.load();
    await settle();
    expect(account.presets).toEqual([{ ...AC, wordLimit: 600 }]);
    expect(pending()).toBeNull();
  });

  it.each([400, 401, 500, 503])("after a %i, drops the change only if it was refused for good", async (status) => {
    const store = page();
    await store.load();
    failure = Object.assign(new Error("no"), { status });
    store.sync({ kind: "add", preset: AC });
    await settle();
    expect(pending()).toEqual(status === 400 ? null : { u1: [{ kind: "add", preset: AC }] });
  });

  it("gives way to a preset another device added under the same name", async () => {
    let store = page();
    await store.load();
    failure = new Error("offline");
    store.sync({ kind: "add", preset: AC });
    await settle();

    failure = null;
    account.presets = [{ name: "ac", wordLimit: 1200 }];
    store = page();
    await store.load();
    await settle();
    expect(store.read()).toEqual([{ name: "ac", wordLimit: 1200 }]);
    expect(account.presets).toEqual([{ name: "ac", wordLimit: 1200 }]);
    expect(pending()).toBeNull();
  });

  it("doesn't bring back a preset another device removed when only an edit is unsent", async () => {
    account.presets = [AC];
    let store = page();
    await store.load();
    failure = new Error("offline");
    store.sync({ kind: "edit", preset: { ...AC, wordLimit: 600 } });
    await settle();

    failure = null;
    account.presets = [];
    store = page();
    await store.load();
    await settle();
    expect(store.read()).toEqual([]);
    expect(account.presets).toEqual([]);
    expect(pending()).toBeNull();
  });

  it("replaces the account's preset when it was removed and added again offline", async () => {
    account.presets = [AC];
    let store = page({ withEdit: false });
    await store.load();
    failure = new Error("offline");
    store.sync({ kind: "remove", name: "AC" });
    store.sync({ kind: "add", preset: { ...AC, wordLimit: 700 } });
    await settle();

    failure = null;
    store = page({ withEdit: false });
    await store.load();
    expect(store.read()).toEqual([{ ...AC, wordLimit: 700 }]);
    await settle();
    expect(account.presets).toEqual([{ ...AC, wordLimit: 700 }]);
    expect(pending()).toBeNull();
  });

  it("saves an edit even if the add before it reached the account unconfirmed", async () => {
    let store = page();
    await store.load();
    failure = new Error("connection lost");
    store.sync({ kind: "add", preset: AC });
    await settle();
    account.presets = [AC];
    store.sync({ kind: "edit", preset: { ...AC, wordLimit: 600 } });
    await settle();

    failure = null;
    store = page();
    await store.load();
    await settle();
    expect(account.presets).toEqual([{ ...AC, wordLimit: 600 }]);
  });

  it("sends unsaved changes when the browser is back online", async () => {
    const store = page();
    await store.load();
    failure = new Error("offline");
    store.sync({ kind: "add", preset: AC });
    await settle();
    failure = null;
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(account.presets).toEqual([AC]);
    expect(pending()).toBeNull();
  });

  it("does not give one account's unsaved preset to another", async () => {
    let store = page();
    await store.load();
    failure = new Error("offline");
    store.sync({ kind: "add", preset: AC });
    await settle();

    failure = null;
    sent = [];
    account = { id: "u2", presets: [NC] };
    store = page();
    await store.load();
    await settle();
    expect(store.read()).toEqual([NC]);
    expect(sent).toEqual([]);
    expect(pending()).toEqual({ u1: [{ kind: "add", preset: AC }] });
  });

  it("records and sends nothing for a signed-out visitor", async () => {
    fetchAccount.mockResolvedValue(null);
    const store = page();
    const loading = store.load();
    store.sync({ kind: "add", preset: AC });
    await loading;
    store.sync({ kind: "add", preset: NC });
    await settle();
    expect(pending()).toBeNull();
    expect(sent).toEqual([]);
  });

  it("leaves an add out of a full list, and drops it once the account refuses", async () => {
    account.presets = ["A", "B", "C"].map((name) => ({ name, wordLimit: 1 }));
    localStorage.setItem(PENDING, JSON.stringify({ u1: [{ kind: "add", preset: AC }] }));
    failure = Object.assign(new Error("full"), { status: 400 });
    const store = page();
    await store.load();
    await settle();
    expect(store.read()).toEqual(account.presets);
    expect(sent).toEqual([{ addWordLimitPreset: AC }]);
    expect(pending()).toBeNull();
  });

  it("ignores unreadable pending changes", async () => {
    account.presets = [NC];
    for (const raw of [
      "{not json",
      "7",
      JSON.stringify({ u1: { kind: "add" } }),
      JSON.stringify({ u1: [null, { kind: "add", preset: { name: "" } }, { kind: "remove" }, { kind: "other" }] }),
    ]) {
      localStorage.setItem(PENDING, raw);
      const store = page();
      await store.load();
      await settle();
      expect(store.read()).toEqual([NC]);
    }
    expect(sent).toEqual([]);
  });

  it("still sends a change when browser storage refuses it", async () => {
    const store = page();
    await store.load();
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    store.sync({ kind: "add", preset: AC });
    await settle();
    setItem.mockRestore();
    expect(account.presets).toEqual([AC]);
  });

  describe("when the account refuses a change", () => {
    const refusalOf = (name: string, kind: string, reason: string) => ({ name, kind, reason });

    it("shows the account's preset again and says why, when another device took the name", async () => {
      const store = page();
      await store.load();
      const theirs = { name: "ac", wordLimit: 1200 };
      account.presets = [theirs];
      const onChange = vi.fn();
      window.addEventListener("test-presets-changed", onChange);
      store.write([AC]);
      store.sync({ kind: "add", preset: AC });
      await settle();
      window.removeEventListener("test-presets-changed", onChange);
      expect(store.read()).toEqual([theirs]);
      expect(store.refusals()).toEqual([refusalOf("AC", "add", "duplicate-name")]);
      expect(pending()).toBeNull();
      // The local add, the refusal, and the account's list.
      expect(onChange).toHaveBeenCalledTimes(3);
    });

    it("takes an edited preset off the list when another device removed it", async () => {
      account.presets = [AC, NC];
      const store = page();
      await store.load();
      account.presets = [NC];
      const edited = { ...AC, wordLimit: 600 };
      store.write([edited, NC]);
      store.sync({ kind: "edit", preset: edited });
      await settle();
      expect(store.read()).toEqual([NC]);
      expect(store.refusals()).toEqual([refusalOf("AC", "edit", "unknown-preset")]);
    });

    it("keeps changes still waiting to be sent, from this tab and another", async () => {
      const store = page();
      await store.load();
      failure = new Error("offline");
      store.write([NC]);
      store.sync({ kind: "add", preset: NC });
      await settle();
      const otherTab = { name: "2NC", wordLimit: 900 };
      localStorage.setItem(
        PENDING,
        JSON.stringify({ u1: [{ kind: "add", preset: NC }, { kind: "add", preset: otherTab }] }),
      );

      failure = Object.assign(new Error("no"), { status: 400 });
      fetchAccount.mockImplementationOnce(async () => {
        // Only the first change is refused; the rest fail on the way.
        failure = new Error("offline");
        return { accountId: "u1", presets: [] };
      });
      store.write([NC, otherTab, AC]);
      store.sync({ kind: "add", preset: AC });
      await settle();
      expect(store.refusals().map(({ name }) => name)).toEqual(["NC"]);
      expect(store.read()).toEqual([otherTab, AC]);
    });

    it.each([
      ["can't be read", async () => Promise.reject(new Error("500"))],
      ["is signed out", async () => null],
      ["is someone else's", async () => ({ accountId: "u2", presets: [NC] })],
    ])("keeps this browser's list, but still reports it, when the account %s", async (_, answer) => {
      const store = page();
      await store.load();
      failure = Object.assign(new Error("full"), { status: 400 });
      fetchAccount.mockImplementationOnce(answer);
      store.write([AC]);
      store.sync({ kind: "add", preset: AC });
      await settle();
      expect(store.read()).toEqual([AC]);
      expect(store.refusals()).toEqual([refusalOf("AC", "add", "full")]);
    });

    it("forgets a refusal once dismissed, or once that preset is changed again", async () => {
      const store = page();
      await store.load();
      failure = Object.assign(new Error("full"), { status: 400 });
      store.sync({ kind: "add", preset: AC });
      store.sync({ kind: "add", preset: NC });
      await settle();
      expect(store.refusals()).toHaveLength(2);

      failure = null;
      store.sync({ kind: "add", preset: { ...AC, name: "ac" } });
      expect(store.refusals().map(({ name }) => name)).toEqual(["NC"]);
      await settle();
      expect(account.presets).toEqual([{ ...AC, name: "ac" }]);
      store.dismissRefusals();
      expect(store.refusals()).toEqual([]);
    });

    it("doesn't report a change replaced by a newer one before the answer came", async () => {
      const store = page();
      await store.load();
      failure = Object.assign(new Error("full"), { status: 400 });
      store.sync({ kind: "add", preset: AC });
      await Promise.resolve();
      expect(sent).toHaveLength(1);
      failure = null;
      store.sync({ kind: "edit", preset: { ...AC, wordLimit: 600 } });
      await settle();
      expect(store.refusals()).toEqual([]);
      expect(account.presets).toEqual([{ ...AC, wordLimit: 600 }]);
    });

    it("reports nothing for a save that will be retried", async () => {
      const store = page();
      await store.load();
      failure = new Error("offline");
      store.sync({ kind: "add", preset: AC });
      await settle();
      expect(store.refusals()).toEqual([]);
    });
  });
});
