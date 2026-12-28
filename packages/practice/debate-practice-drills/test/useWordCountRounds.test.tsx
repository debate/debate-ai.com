// @vitest-environment jsdom
/**
 * @fileoverview `useWordCountRounds` — word-count round history: local save,
 * delete and clear, the cross-tab `storage` refresh, and, signed in, the
 * account merge on first mount (newer `updatedAt` wins), the re-merge when a
 * stale tab returns to the foreground, plus the best-effort account writes
 * after each change.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { WordCountRoundRecord } from "@debate-ai/round/src/state/wordCountRounds";
import { flush } from "./helpers/mount";
import { renderHook, type RenderedHook } from "./helpers/render-hook";

const client = vi.hoisted(() => ({
  listSavedWordCountRounds: vi.fn<() => Promise<WordCountRoundRecord[] | null>>(),
  saveWordCountRoundToAccount: vi.fn<(record: WordCountRoundRecord) => Promise<void>>(),
  deleteSavedWordCountRoundFromAccount: vi.fn<(roundId: string) => Promise<void>>(),
}));
/** Whose account answers; `null` for an answer that doesn't say. */
const account = vi.hoisted(() => ({ id: "alex" as string | null }));
const listOverride = vi.hoisted(() => ({
  current: null as null | (() => Promise<WordCountRoundRecord[] | null>),
}));
vi.mock("../src/round/word-count-rounds-client", () => ({
  ...client,
  // A plain rejecting function rather than a rejecting `vi.fn` result,
  // which Vitest reports as a test error even once the hook has caught it.
  loadSavedWordCountRounds: async () => {
    const records = await (listOverride.current ? listOverride.current() : client.listSavedWordCountRounds());
    return records && { records, accountId: account.id };
  },
}));

function round(overrides: Partial<WordCountRoundRecord> = {}): WordCountRoundRecord {
  return {
    roundId: "round-1",
    styleKey: "practicePublicForum",
    submittedSpeeches: [{ name: "AC", speaker: "A1", text: "Contention one is..." }],
    ...overrides,
  };
}

type Hook = typeof import("../src/hooks/useWordCountRounds");
type State = typeof import("@debate-ai/round/src/state/wordCountRounds");

let hookModule: Hook;
let state: State;
let rendered: RenderedHook<ReturnType<Hook["useWordCountRounds"]>> | null = null;

beforeEach(async () => {
  localStorage.clear();
  vi.clearAllMocks();
  listOverride.current = null;
  account.id = "alex";
  client.saveWordCountRoundToAccount.mockResolvedValue(undefined);
  client.deleteSavedWordCountRoundFromAccount.mockResolvedValue(undefined);
  vi.resetModules();
  hookModule = await import("../src/hooks/useWordCountRounds");
  state = await import("@debate-ai/round/src/state/wordCountRounds");
});

afterEach(async () => {
  await rendered?.unmount();
  rendered = null;
});

async function render() {
  rendered = await renderHook(() => hookModule.useWordCountRounds());
  await flush(async () => {});
  return rendered.result;
}

describe("useWordCountRounds signed out", () => {
  beforeEach(() => client.listSavedWordCountRounds.mockResolvedValue(null));

  it("lists local rounds sorted by id, unsynced", async () => {
    state.adoptWordCountRound(round({ roundId: "b" }));
    state.adoptWordCountRound(round({ roundId: "a" }));
    const result = await render();
    expect(result.current.synced).toBe(false);
    expect(result.current.syncNotice).toBe("");
    expect(result.current.rounds?.map((record) => record.roundId)).toEqual(["a", "b"]);
  });

  it("saves, deletes and clears locally without calling the account", async () => {
    const result = await render();

    await flush(() => result.current.saveRound(round()));
    expect(result.current.rounds).toHaveLength(1);

    await flush(() => result.current.deleteRound("round-1"));
    expect(result.current.rounds).toEqual([]);

    await flush(() => result.current.saveRound(round({ roundId: "round-2" })));
    await flush(() => result.current.clearAllRounds());
    expect(result.current.rounds).toEqual([]);

    expect(client.saveWordCountRoundToAccount).not.toHaveBeenCalled();
    expect(client.deleteSavedWordCountRoundFromAccount).not.toHaveBeenCalled();
  });

  it("re-reads on another tab's write to the rounds store", async () => {
    const result = await render();
    state.adoptWordCountRound(round());
    await flush(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "wordCountRounds" }));
    });
    expect(result.current.rounds).toHaveLength(1);
  });
});

describe("useWordCountRounds signed in", () => {
  it("adopts account-only rounds, pushes local-only ones and shows a sync notice", async () => {
    state.adoptWordCountRound(round({ roundId: "local-only", updatedAt: 5 }));
    client.listSavedWordCountRounds.mockResolvedValue([round({ roundId: "remote-only", updatedAt: 7 })]);

    const result = await render();

    expect(result.current.synced).toBe(true);
    expect(result.current.rounds?.map((record) => record.roundId)).toEqual(["local-only", "remote-only"]);
    expect(state.getWordCountRound("remote-only")?.updatedAt).toBe(7);
    expect(client.saveWordCountRoundToAccount).toHaveBeenCalledTimes(1);
    expect(client.saveWordCountRoundToAccount.mock.calls[0][0].roundId).toBe("local-only");
    expect(result.current.syncNotice).toContain("remote-only");

    await flush(() => result.current.dismissSyncNotice());
    expect(result.current.syncNotice).toBe("");
  });

  it("keeps the newer copy when a round exists on both sides", async () => {
    state.adoptWordCountRound(round({ roundId: "newer-here", updatedAt: 20, submittedSpeeches: [] }));
    state.adoptWordCountRound(round({ roundId: "newer-there", updatedAt: 1, submittedSpeeches: [] }));
    client.listSavedWordCountRounds.mockResolvedValue([
      round({ roundId: "newer-here", updatedAt: 10 }),
      round({ roundId: "newer-there", updatedAt: 30 }),
    ]);

    await render();

    expect(state.getWordCountRound("newer-there")?.updatedAt).toBe(30);
    expect(state.getWordCountRound("newer-here")?.updatedAt).toBe(20);
    expect(client.saveWordCountRoundToAccount.mock.calls.map(([record]) => record.roundId)).toEqual(["newer-here"]);
  });

  it("shows no notice when the merge adopts nothing", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    const result = await render();
    expect(result.current.synced).toBe(true);
    expect(result.current.syncNotice).toBe("");
  });

  it("pushes each save with its fresh timestamps and deletes from the account", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    const result = await render();

    await flush(() => result.current.saveRound(round()));
    expect(client.saveWordCountRoundToAccount).toHaveBeenCalledTimes(1);
    const pushed = client.saveWordCountRoundToAccount.mock.calls[0][0];
    expect(pushed.roundId).toBe("round-1");
    expect(typeof pushed.updatedAt).toBe("number");
    expect(typeof pushed.createdAt).toBe("number");

    await flush(() => result.current.deleteRound("round-1"));
    expect(client.deleteSavedWordCountRoundFromAccount).toHaveBeenCalledWith("round-1");
  });

  it("clears every round from the account too, and does nothing when there is nothing to clear", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    const result = await render();

    await flush(() => result.current.clearAllRounds());
    expect(client.deleteSavedWordCountRoundFromAccount).not.toHaveBeenCalled();

    await flush(() => result.current.saveRound(round({ roundId: "a" })));
    await flush(() => result.current.saveRound(round({ roundId: "b" })));
    await flush(() => result.current.clearAllRounds());
    expect(result.current.rounds).toEqual([]);
    expect(client.deleteSavedWordCountRoundFromAccount.mock.calls.map(([id]) => id).sort()).toEqual(["a", "b"]);
  });

  it("keeps the local change when an account write fails", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    client.saveWordCountRoundToAccount.mockImplementation(() => Promise.reject(new Error("offline")));
    const result = await render();

    await flush(() => result.current.saveRound(round()));
    expect(result.current.rounds).toHaveLength(1);
    expect(state.getWordCountRound("round-1")).toBeDefined();
  });

  it("falls back to local rounds when the account list fails", async () => {
    state.adoptWordCountRound(round());
    listOverride.current = () => Promise.reject(new Error("Server error"));
    const result = await render();

    expect(result.current.synced).toBe(false);
    expect(result.current.rounds).toHaveLength(1);
    await flush(() => result.current.saveRound(round({ roundId: "round-2" })));
    expect(client.saveWordCountRoundToAccount).not.toHaveBeenCalled();
  });

  it("fetches the account list once for several mounts", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    await render();
    const second = await renderHook(() => hookModule.useWordCountRounds());
    await flush(async () => {});
    expect(second.result.current.synced).toBe(true);
    expect(client.listSavedWordCountRounds).toHaveBeenCalledTimes(1);
    await second.unmount();
  });
});

describe("useWordCountRounds re-merge on refocus", () => {
  const TTL = 10 * 60 * 1000;
  let now = 1_000_000;
  let visibility: DocumentVisibilityState = "visible";

  beforeEach(() => {
    now = 1_000_000;
    visibility = "visible";
    vi.spyOn(Date, "now").mockImplementation(() => now);
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function setVisibility(next: DocumentVisibilityState) {
    visibility = next;
    await flush(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  }

  it("exports the same 10-minute TTL as the generic tool-record sync", () => {
    expect(hookModule.WORD_COUNT_REMERGE_TTL_MS).toBe(TTL);
  });

  it("adopts a round another device saved once the tab is refocused past the TTL", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    const result = await render();
    expect(client.listSavedWordCountRounds).toHaveBeenCalledTimes(1);

    client.listSavedWordCountRounds.mockResolvedValue([round({ roundId: "from-phone", updatedAt: 9 })]);
    now += TTL;
    await setVisibility("hidden");
    await setVisibility("visible");

    expect(client.listSavedWordCountRounds).toHaveBeenCalledTimes(2);
    expect(result.current.rounds?.map((record) => record.roundId)).toEqual(["from-phone"]);
    expect(result.current.syncNotice).toContain("from-phone");
    expect(result.current.synced).toBe(true);
  });

  it("does not re-merge inside the TTL or while the tab is hidden", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    await render();

    now += TTL - 1;
    await setVisibility("visible");
    now += TTL * 2;
    await setVisibility("hidden");

    expect(client.listSavedWordCountRounds).toHaveBeenCalledTimes(1);
  });

  it("never re-merges a signed-out tab", async () => {
    client.listSavedWordCountRounds.mockResolvedValue(null);
    const result = await render();

    now += TTL * 3;
    await setVisibility("visible");

    expect(client.listSavedWordCountRounds).toHaveBeenCalledTimes(1);
    expect(result.current.synced).toBe(false);
  });

  it("retries a failed merge on refocus and starts saving to the account", async () => {
    listOverride.current = () => Promise.reject(new Error("offline"));
    const result = await render();
    expect(result.current.synced).toBe(false);

    listOverride.current = null;
    client.listSavedWordCountRounds.mockResolvedValue([]);
    now += TTL;
    await setVisibility("visible");

    expect(result.current.synced).toBe(true);
    await flush(() => result.current.saveRound(round()));
    expect(client.saveWordCountRoundToAccount).toHaveBeenCalledTimes(1);
  });

  it("re-pushes a round whose earlier account write failed", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    client.saveWordCountRoundToAccount.mockImplementationOnce(() => Promise.reject(new Error("offline")));
    const result = await render();
    await flush(() => result.current.saveRound(round({ roundId: "unsent" })));
    expect(client.saveWordCountRoundToAccount).toHaveBeenCalledTimes(1);

    now += TTL;
    await setVisibility("visible");

    expect(client.saveWordCountRoundToAccount).toHaveBeenCalledTimes(2);
    expect(client.saveWordCountRoundToAccount.mock.calls[1][0].roundId).toBe("unsent");
  });

  it("stops saving to the account when the session has ended by the re-merge", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    const result = await render();
    expect(result.current.synced).toBe(true);

    client.listSavedWordCountRounds.mockResolvedValue(null);
    now += TTL;
    await setVisibility("visible");

    expect(result.current.synced).toBe(false);
    await flush(() => result.current.saveRound(round()));
    expect(client.saveWordCountRoundToAccount).not.toHaveBeenCalled();
  });

  it("shares one re-merge request between several mounts", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    await render();
    const second = await renderHook(() => hookModule.useWordCountRounds());
    await flush(async () => {});

    now += TTL;
    await setVisibility("visible");

    expect(client.listSavedWordCountRounds).toHaveBeenCalledTimes(2);
    await second.unmount();
  });

  it("stops listening for refocus once unmounted", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    await render();
    await rendered?.unmount();
    rendered = null;

    now += TTL;
    await setVisibility("visible");

    expect(client.listSavedWordCountRounds).toHaveBeenCalledTimes(1);
  });
});

describe("useWordCountRounds failed account deletes", () => {
  const offline = () => Promise.reject(new Error("offline"));

  it("says which deleted round the account still has, and clears it once a retry goes through", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([round({ roundId: "a", createdAt: 1, updatedAt: 2 })]);
    client.deleteSavedWordCountRoundFromAccount.mockImplementation(offline);
    const result = await render();
    expect(result.current.accountDeleteError).toBe("");

    await flush(() => result.current.deleteRound("a"));
    expect(result.current.rounds).toEqual([]);
    expect(result.current.accountDeleteError).toContain('Couldn\'t remove round "a" from your account.');

    client.deleteSavedWordCountRoundFromAccount.mockResolvedValue(undefined);
    await flush(() => result.current.retryAccountDeletes());
    expect(client.deleteSavedWordCountRoundFromAccount).toHaveBeenCalledTimes(2);
    expect(result.current.accountDeleteError).toBe("");
  });

  it("names every round a clear failed to remove, and keeps the ones that went through out of it", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    client.deleteSavedWordCountRoundFromAccount.mockImplementation((roundId) =>
      roundId === "b" ? Promise.resolve() : offline(),
    );
    const result = await render();
    for (const roundId of ["a", "b", "c"]) await flush(() => result.current.saveRound(round({ roundId })));

    await flush(() => result.current.clearAllRounds());
    expect(result.current.accountDeleteError).toContain('rounds "a" and "c"');
    expect(result.current.accountDeleteError).not.toContain('"b"');
  });

  it("retries a failed delete on the next merge instead of adopting the round back", async () => {
    const TTL = hookModule.WORD_COUNT_REMERGE_TTL_MS;
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    let visibility: DocumentVisibilityState = "visible";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });

    client.listSavedWordCountRounds.mockResolvedValue([round({ roundId: "a", createdAt: 1, updatedAt: 2 })]);
    client.deleteSavedWordCountRoundFromAccount.mockImplementation(offline);
    const result = await render();
    await flush(() => result.current.deleteRound("a"));
    expect(result.current.accountDeleteError).not.toBe("");

    client.deleteSavedWordCountRoundFromAccount.mockResolvedValue(undefined);
    now += TTL;
    visibility = "hidden";
    await flush(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    visibility = "visible";
    await flush(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(client.listSavedWordCountRounds).toHaveBeenCalledTimes(2);
    expect(state.getWordCountRound("a")).toBeUndefined();
    expect(result.current.rounds).toEqual([]);
    expect(client.deleteSavedWordCountRoundFromAccount).toHaveBeenLastCalledWith("a");
    expect(result.current.accountDeleteError).toBe("");
    vi.restoreAllMocks();
  });

  it("keeps a round deleted while the first merge is in flight from coming back", async () => {
    let resolveList: (records: WordCountRoundRecord[]) => void = () => {};
    listOverride.current = () => new Promise((resolve) => (resolveList = resolve));
    state.adoptWordCountRound(round({ roundId: "a", createdAt: 1, updatedAt: 2 }));
    const result = await render();

    await flush(() => result.current.deleteRound("a"));
    expect(client.deleteSavedWordCountRoundFromAccount).not.toHaveBeenCalled();

    await flush(() => resolveList([round({ roundId: "a", createdAt: 1, updatedAt: 2 })]));
    expect(state.getWordCountRound("a")).toBeUndefined();
    expect(result.current.rounds).toEqual([]);
    expect(result.current.syncNotice).toBe("");
    expect(client.deleteSavedWordCountRoundFromAccount).toHaveBeenCalledWith("a");
  });

  it("drops a pending delete when the round is saved again under the same id", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    client.deleteSavedWordCountRoundFromAccount.mockImplementation(offline);
    const result = await render();
    await flush(() => result.current.saveRound(round({ roundId: "a" })));
    await flush(() => result.current.deleteRound("a"));
    expect(result.current.accountDeleteError).not.toBe("");

    await flush(() => result.current.saveRound(round({ roundId: "a" })));
    expect(result.current.accountDeleteError).toBe("");
    await flush(() => result.current.retryAccountDeletes());
    expect(client.deleteSavedWordCountRoundFromAccount).toHaveBeenCalledTimes(1);
  });

  it("dismisses the alert", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    client.deleteSavedWordCountRoundFromAccount.mockImplementation(offline);
    const result = await render();
    await flush(() => result.current.saveRound(round({ roundId: "a" })));
    await flush(() => result.current.deleteRound("a"));
    await flush(() => result.current.dismissAccountDeleteError());
    expect(result.current.accountDeleteError).toBe("");
  });

  /** Closes the tab: unmounts and reloads the hook's module (its in-memory state goes), keeping `localStorage`. */
  async function reloadPage() {
    await rendered?.unmount();
    rendered = null;
    vi.resetModules();
    hookModule = await import("../src/hooks/useWordCountRounds");
    state = await import("@debate-ai/round/src/state/wordCountRounds");
  }

  it("sends a delete that failed before the tab closed on the next page load, instead of adopting the round back", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([round({ roundId: "a", createdAt: 1, updatedAt: 2 })]);
    client.deleteSavedWordCountRoundFromAccount.mockImplementation(offline);
    let result = await render();
    await flush(() => result.current.deleteRound("a"));
    expect(result.current.accountDeleteError).not.toBe("");

    await reloadPage();
    client.deleteSavedWordCountRoundFromAccount.mockReset();
    client.deleteSavedWordCountRoundFromAccount.mockResolvedValue(undefined);
    result = await render();

    expect(state.getWordCountRound("a")).toBeUndefined();
    expect(result.current.rounds).toEqual([]);
    expect(result.current.syncNotice).toBe("");
    expect(client.deleteSavedWordCountRoundFromAccount).toHaveBeenCalledWith("a");
    expect(result.current.accountDeleteError).toBe("");

    // Confirmed, so a third page load sends nothing more.
    await reloadPage();
    client.deleteSavedWordCountRoundFromAccount.mockClear();
    client.listSavedWordCountRounds.mockResolvedValue([]);
    await render();
    expect(client.deleteSavedWordCountRoundFromAccount).not.toHaveBeenCalled();
  });

  it("names a delete still failing on the next page load", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([round({ roundId: "a", createdAt: 1, updatedAt: 2 })]);
    client.deleteSavedWordCountRoundFromAccount.mockImplementation(offline);
    let result = await render();
    await flush(() => result.current.deleteRound("a"));

    await reloadPage();
    result = await render();
    expect(state.getWordCountRound("a")).toBeUndefined();
    expect(result.current.accountDeleteError).toContain('round "a"');
  });

  it("forgets pending deletes once the next page load finds the browser signed out", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([round({ roundId: "a", createdAt: 1, updatedAt: 2 })]);
    client.deleteSavedWordCountRoundFromAccount.mockImplementation(offline);
    const result = await render();
    await flush(() => result.current.deleteRound("a"));

    await reloadPage();
    client.listSavedWordCountRounds.mockResolvedValue(null);
    await render();
    const pending = await import("../src/state/pendingWordCountDeletes");
    expect(localStorage.getItem(pending.PENDING_WORD_COUNT_DELETES_KEY)).toBeNull();
  });

  it("sends nothing signed out", async () => {
    client.listSavedWordCountRounds.mockResolvedValue(null);
    const result = await render();
    await flush(() => result.current.saveRound(round({ roundId: "a" })));
    await flush(() => result.current.deleteRound("a"));
    expect(client.deleteSavedWordCountRoundFromAccount).not.toHaveBeenCalled();
    expect(result.current.accountDeleteError).toBe("");
  });
});

describe("useWordCountRounds rounds deleted on another device", () => {
  const localIds = () => state.listWordCountRounds().map((record) => record.roundId).sort();
  const pushedIds = () => client.saveWordCountRoundToAccount.mock.calls.map(([saved]) => saved.roundId);

  /** An in-memory account that keeps what is saved to it. */
  function mockAccount(...rows: WordCountRoundRecord[]) {
    const held = { rows };
    client.listSavedWordCountRounds.mockImplementation(async () => held.rows);
    client.saveWordCountRoundToAccount.mockImplementation(async (saved) => {
      held.rows = [...held.rows.filter((row) => row.roundId !== saved.roundId), saved];
    });
    return held;
  }

  /** A page load in the same browser: fresh modules, same `localStorage`. */
  async function visit() {
    await rendered?.unmount();
    vi.resetModules();
    hookModule = await import("../src/hooks/useWordCountRounds");
    state = await import("@debate-ai/round/src/state/wordCountRounds");
    client.saveWordCountRoundToAccount.mockClear();
    return render();
  }

  it("drops it here instead of pushing it back up", async () => {
    const held = mockAccount(round({ roundId: "gone", updatedAt: 1 }), round({ roundId: "kept", updatedAt: 1 }));
    await visit();
    held.rows = held.rows.filter((row) => row.roundId === "kept");
    const result = await visit();
    expect(result.current.rounds?.map((record) => record.roundId)).toEqual(["kept"]);
    expect(localIds()).toEqual(["kept"]);
    expect(pushedIds()).toEqual([]);
  });

  it("also drops one this browser made or pushed itself", async () => {
    const held = mockAccount();
    state.adoptWordCountRound(round({ roundId: "pushed", updatedAt: 1 }));
    const result = await visit();
    await flush(() => {
      result.current.saveRound(round({ roundId: "made" }));
    });
    expect(held.rows).toHaveLength(2);

    held.rows = [];
    await visit();
    expect(localIds()).toEqual([]);
    expect(pushedIds()).toEqual([]);
  });

  it("pushes one edited here since, when the edit never reached the account", async () => {
    const held = mockAccount(round({ roundId: "edited", updatedAt: 1 }));
    const result = await visit();
    client.saveWordCountRoundToAccount.mockImplementationOnce(() => Promise.reject(new Error("503")));
    await flush(() => {
      result.current.saveRound(round({ roundId: "edited" }));
    });

    held.rows = [];
    await visit();
    expect(localIds()).toEqual(["edited"]);
    expect(pushedIds()).toEqual(["edited"]);
  });

  it.each([
    ["a different account signs in", "sam"],
    ["the answer doesn't name the account", null],
  ])("keeps and pushes it when %s", async (_when, next) => {
    const held = mockAccount(round({ roundId: "one", updatedAt: 1 }));
    await visit();
    account.id = next;
    held.rows = [];
    await visit();
    expect(localIds()).toEqual(["one"]);
    expect(pushedIds()).toEqual(["one"]);
  });

  it("goes away in an open tab once it is refocused past the TTL", async () => {
    const held = mockAccount(round({ roundId: "gone", updatedAt: 1 }));
    const result = await visit();
    expect(result.current.rounds).toHaveLength(1);

    held.rows = [];
    const later = Date.now() + hookModule.WORD_COUNT_REMERGE_TTL_MS;
    const clock = vi.spyOn(Date, "now").mockReturnValue(later);
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    await flush(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    clock.mockRestore();
    expect(result.current.rounds).toEqual([]);
    expect(pushedIds()).toEqual([]);
  });
});
