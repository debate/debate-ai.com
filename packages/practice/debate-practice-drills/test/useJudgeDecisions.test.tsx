// @vitest-environment jsdom
/**
 * @fileoverview `useJudgeDecisions` — the local-first judge-decision history
 * hook: it reads local storage on mount, merges the account's decisions once
 * per page load when signed in, pushes local mutations best-effort, and
 * refreshes on another tab's `storage` event.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { JudgeDecisionRecord } from "../src/state/judgeDecisions";
import { flush } from "./helpers/mount";
import { renderHook, type RenderedHook } from "./helpers/render-hook";

const client = vi.hoisted(() => ({
  listSavedJudgeDecisions: vi.fn<() => Promise<JudgeDecisionRecord[] | null>>(),
  saveJudgeDecisionToAccount: vi.fn<(record: JudgeDecisionRecord) => Promise<{ trimmedIds: string[] }>>(),
  deleteSavedJudgeDecisionFromAccount: vi.fn<(id: string) => Promise<void>>(),
}));
const listOverride = vi.hoisted(() => ({ current: null as null | (() => Promise<JudgeDecisionRecord[] | null>) }));
vi.mock("../src/round/judge-decisions-client", () => ({
  ...client,
  listSavedJudgeDecisions: () => (listOverride.current ? listOverride.current() : client.listSavedJudgeDecisions()),
}));

const INPUT: Omit<JudgeDecisionRecord, "id"> = {
  roundId: "round-1",
  paradigmName: "Flow / Tech Judge",
  sideNames: { primary: "Affirmative", secondary: "Negative" },
  result: { winner: "primary", keyVotingIssues: ["Dropped DA"], rationale: "The neg dropped the DA." },
  generatedAt: 1000,
};

type Hook = typeof import("../src/hooks/useJudgeDecisions");
type State = typeof import("../src/state/judgeDecisions");

let hookModule: Hook;
let state: State;
let rendered: RenderedHook<ReturnType<Hook["useJudgeDecisions"]>> | null = null;

beforeEach(async () => {
  localStorage.clear();
  vi.clearAllMocks();
  listOverride.current = null;
  client.saveJudgeDecisionToAccount.mockResolvedValue({ trimmedIds: [] });
  client.deleteSavedJudgeDecisionFromAccount.mockResolvedValue(undefined);
  // The merge promise and "signed in" flag are module-level; a fresh module
  // per test keeps one test's merge from leaking into the next.
  vi.resetModules();
  hookModule = await import("../src/hooks/useJudgeDecisions");
  state = await import("../src/state/judgeDecisions");
});

afterEach(async () => {
  await rendered?.unmount();
  rendered = null;
});

async function render() {
  rendered = await renderHook(() => hookModule.useJudgeDecisions());
  await flush(async () => {});
  return rendered.result;
}

describe("useJudgeDecisions signed out", () => {
  beforeEach(() => client.listSavedJudgeDecisions.mockResolvedValue(null));

  it("reads local history on mount and reports not synced", async () => {
    state.appendJudgeDecision(INPUT);
    const result = await render();
    expect(result.current.synced).toBe(false);
    expect(result.current.groups).toHaveLength(1);
    expect(result.current.groups?.[0]?.roundId).toBe("round-1");
  });

  it("appends and deletes locally without touching the account", async () => {
    const result = await render();
    await flush(() => result.current.appendDecision(INPUT));
    expect(state.listJudgeDecisions()).toHaveLength(1);
    const id = state.listJudgeDecisions()[0]!.id;

    await flush(() => result.current.deleteDecision(id));
    expect(state.listJudgeDecisions()).toHaveLength(0);
    expect(client.saveJudgeDecisionToAccount).not.toHaveBeenCalled();
    expect(client.deleteSavedJudgeDecisionFromAccount).not.toHaveBeenCalled();
  });

  it("deleteRoundHistory is a no-op for a round with no decisions", async () => {
    const result = await render();
    const before = result.current.groups;
    await flush(() => result.current.deleteRoundHistory("missing"));
    expect(result.current.groups).toBe(before);
  });

  it("treats a failing account fetch like being signed out", async () => {
    // A plain rejecting function rather than a rejecting `vi.fn` result,
    // which Vitest reports as a test error even once the hook has caught it.
    listOverride.current = () => Promise.reject(new Error("offline"));
    const result = await render();
    expect(result.current.synced).toBe(false);
    expect(result.current.groups).toEqual([]);
  });
});

describe("useJudgeDecisions signed in", () => {
  it("adopts remote-only decisions and pushes local-only ones", async () => {
    const local = state.appendJudgeDecision(INPUT).record;
    const remote: JudgeDecisionRecord = { ...INPUT, id: "remote-1", roundId: "round-2", generatedAt: 2000 };
    client.listSavedJudgeDecisions.mockResolvedValue([remote]);

    const result = await render();
    expect(result.current.synced).toBe(true);
    expect(state.getJudgeDecision("remote-1")).toMatchObject({ roundId: "round-2" });
    expect(result.current.groups?.map((group) => group.roundId).sort()).toEqual(["round-1", "round-2"]);
    expect(client.saveJudgeDecisionToAccount).toHaveBeenCalledWith(local);
  });

  it("re-applies the per-round cap to the merged history", async () => {
    // This device has 15 decisions for round-1 (none in the account yet) and
    // the account has 10 newer ones from another device: 25 after a merge.
    for (let i = 0; i < 15; i++) {
      state.adoptJudgeDecision({ ...INPUT, id: `local-${i}`, generatedAt: i });
    }
    const remote = Array.from({ length: 10 }, (_, i) => ({ ...INPUT, id: `remote-${i}`, generatedAt: 100 + i }));
    client.listSavedJudgeDecisions.mockResolvedValue(remote);

    const result = await render();
    const kept = state.listJudgeDecisionsForRound("round-1");
    expect(kept).toHaveLength(state.MAX_JUDGE_DECISIONS_PER_ROUND);
    expect(result.current.groups?.[0]?.decisions).toHaveLength(state.MAX_JUDGE_DECISIONS_PER_ROUND);
    // The five oldest are local-only: dropped here and never pushed up.
    const pushed = client.saveJudgeDecisionToAccount.mock.calls.map(([record]) => record.id);
    expect(pushed).toHaveLength(10);
    for (let i = 0; i < 5; i++) expect(pushed).not.toContain(`local-${i}`);
    expect(client.deleteSavedJudgeDecisionFromAccount).not.toHaveBeenCalled();
  });

  it("deletes a trimmed decision from the account when the account holds it", async () => {
    // The account kept 21 decisions for round-1 (an earlier trim's delete failed).
    const remote = Array.from({ length: state.MAX_JUDGE_DECISIONS_PER_ROUND + 1 }, (_, i) => ({
      ...INPUT,
      id: `remote-${i}`,
      generatedAt: i,
    }));
    client.listSavedJudgeDecisions.mockResolvedValue(remote);

    await render();
    expect(state.getJudgeDecision("remote-0")).toBeUndefined();
    expect(state.listJudgeDecisionsForRound("round-1")).toHaveLength(state.MAX_JUDGE_DECISIONS_PER_ROUND);
    expect(client.deleteSavedJudgeDecisionFromAccount.mock.calls).toEqual([["remote-0"]]);
    expect(client.saveJudgeDecisionToAccount).not.toHaveBeenCalled();
  });

  it("keeps the trimmed local history when the account delete fails", async () => {
    const remote = Array.from({ length: state.MAX_JUDGE_DECISIONS_PER_ROUND + 1 }, (_, i) => ({
      ...INPUT,
      id: `remote-${i}`,
      generatedAt: i,
    }));
    client.listSavedJudgeDecisions.mockResolvedValue(remote);
    client.deleteSavedJudgeDecisionFromAccount.mockImplementation(() => Promise.reject(new Error("500")));

    const result = await render();
    expect(result.current.synced).toBe(true);
    expect(state.listJudgeDecisionsForRound("round-1")).toHaveLength(state.MAX_JUDGE_DECISIONS_PER_ROUND);
  });

  it("merges only once per page load across several mounts", async () => {
    client.listSavedJudgeDecisions.mockResolvedValue([]);
    await render();
    const second = await renderHook(() => hookModule.useJudgeDecisions());
    await flush(async () => {});
    expect(client.listSavedJudgeDecisions).toHaveBeenCalledTimes(1);
    expect(second.result.current.synced).toBe(true);
    await second.unmount();
  });

  it("pushes appends and deletes to the account", async () => {
    client.listSavedJudgeDecisions.mockResolvedValue([]);
    const result = await render();

    await flush(() => result.current.appendDecision(INPUT));
    const record = state.listJudgeDecisions()[0]!;
    expect(client.saveJudgeDecisionToAccount).toHaveBeenCalledWith(record);

    await flush(() => result.current.deleteDecision(record.id));
    expect(client.deleteSavedJudgeDecisionFromAccount).toHaveBeenCalledWith(record.id);
  });

  it("deletes every decision of a cleared round from the account", async () => {
    client.listSavedJudgeDecisions.mockResolvedValue([]);
    const result = await render();
    await flush(() => {
      result.current.appendDecision(INPUT);
      result.current.appendDecision({ ...INPUT, generatedAt: 2000 });
    });
    const ids = state.listJudgeDecisions().map((record) => record.id);

    await flush(() => result.current.deleteRoundHistory("round-1"));
    expect(state.listJudgeDecisions()).toHaveLength(0);
    expect(client.deleteSavedJudgeDecisionFromAccount.mock.calls.map(([id]) => id).sort()).toEqual([...ids].sort());
  });

  it("drops the decisions the account trimmed on an append, and doesn't delete them again", async () => {
    // This device has 3 decisions for round-1; the account had more from an
    // older client, so saving the new one trims the two oldest it holds.
    for (let i = 0; i < 3; i++) state.adoptJudgeDecision({ ...INPUT, id: `local-${i}`, generatedAt: i });
    client.listSavedJudgeDecisions.mockResolvedValue([0, 1, 2].map((i) => ({ ...INPUT, id: `local-${i}`, generatedAt: i })));
    client.saveJudgeDecisionToAccount.mockResolvedValue({ trimmedIds: ["local-0", "local-1", "not-on-this-device"] });
    const result = await render();

    await flush(() => result.current.appendDecision({ ...INPUT, generatedAt: 5000 }));
    expect(state.getJudgeDecision("local-0")).toBeUndefined();
    expect(state.getJudgeDecision("local-1")).toBeUndefined();
    expect(state.getJudgeDecision("local-2")).toBeDefined();
    expect(result.current.groups?.[0]?.decisions).toHaveLength(2);
    expect(client.deleteSavedJudgeDecisionFromAccount).not.toHaveBeenCalled();
  });

  it("drops a decision the account trimmed as soon as it was saved", async () => {
    client.listSavedJudgeDecisions.mockResolvedValue([]);
    const result = await render();
    client.saveJudgeDecisionToAccount.mockImplementation(async (record) => ({ trimmedIds: [record.id] }));

    await flush(() => result.current.appendDecision(INPUT));
    expect(state.listJudgeDecisions()).toEqual([]);
    expect(result.current.groups).toEqual([]);
  });

  it("applies the account's trim to a local-only decision pushed by the merge, in every mounted panel", async () => {
    const local = state.appendJudgeDecision(INPUT).record;
    client.listSavedJudgeDecisions.mockResolvedValue([]);
    client.saveJudgeDecisionToAccount.mockResolvedValue({ trimmedIds: [local.id] });

    const result = await render();
    const second = await renderHook(() => hookModule.useJudgeDecisions());
    await flush(async () => {});
    expect(state.getJudgeDecision(local.id)).toBeUndefined();
    expect(result.current.groups).toEqual([]);
    expect(second.result.current.groups).toEqual([]);
    await second.unmount();
  });

  it("never lets a failing push break the local write", async () => {
    client.listSavedJudgeDecisions.mockResolvedValue([]);
    client.saveJudgeDecisionToAccount.mockImplementation(() => Promise.reject(new Error("500")));
    const result = await render();
    await flush(() => result.current.appendDecision(INPUT));
    expect(state.listJudgeDecisions()).toHaveLength(1);
  });
});

describe("useJudgeDecisions live update", () => {
  it("re-reads local storage when another tab writes the decisions store", async () => {
    client.listSavedJudgeDecisions.mockResolvedValue(null);
    const result = await render();
    expect(result.current.groups).toEqual([]);

    state.appendJudgeDecision(INPUT);
    await flush(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(result.current.groups).toHaveLength(1);
  });
});

describe("useJudgeDecisions settled", () => {
  it("is false while the account merge runs and true once it resolves", async () => {
    let resolve: (records: JudgeDecisionRecord[] | null) => void = () => {};
    listOverride.current = () => new Promise((r) => (resolve = r));
    const result = await render();
    expect(result.current.settled).toBe(false);
    await flush(() => resolve([]));
    expect(result.current.settled).toBe(true);
    expect(result.current.synced).toBe(true);
  });

  it("is true after a failed or signed-out merge", async () => {
    listOverride.current = () => Promise.reject(new Error("offline"));
    const result = await render();
    expect(result.current.settled).toBe(true);
    expect(result.current.synced).toBe(false);
  });
});

describe("useJudgeDecisions deletes the account hasn't confirmed", () => {
  const pending = () => JSON.parse(localStorage.getItem(hookModule.PENDING_JUDGE_DECISION_DELETES_KEY) ?? "[]");

  /** A new page load in the same browser: fresh modules, same `localStorage`. */
  async function reload() {
    await rendered?.unmount();
    vi.resetModules();
    hookModule = await import("../src/hooks/useJudgeDecisions");
    state = await import("../src/state/judgeDecisions");
    return render();
  }

  it("keeps a failed delete deleted after a reload, and sends it again until it goes through", async () => {
    client.listSavedJudgeDecisions.mockResolvedValue([{ ...INPUT, id: "gone" }, { ...INPUT, id: "kept" }]);
    client.deleteSavedJudgeDecisionFromAccount.mockImplementation(() => Promise.reject(new Error("503")));
    const result = await render();
    await flush(() => result.current.deleteDecision("gone"));
    expect(pending()).toEqual(["gone"]);

    await reload();
    expect(state.listJudgeDecisions().map((decision) => decision.id)).toEqual(["kept"]);
    expect(client.deleteSavedJudgeDecisionFromAccount).toHaveBeenCalledTimes(2);
    expect(pending()).toEqual(["gone"]);

    client.deleteSavedJudgeDecisionFromAccount.mockResolvedValue(undefined);
    await reload();
    expect(state.listJudgeDecisions().map((decision) => decision.id)).toEqual(["kept"]);
    expect(client.deleteSavedJudgeDecisionFromAccount).toHaveBeenCalledTimes(3);
    expect(client.deleteSavedJudgeDecisionFromAccount).toHaveBeenLastCalledWith("gone");
    expect(pending()).toEqual([]);
  });

  it("doesn't adopt back one deleted while the account merge was loading", async () => {
    state.adoptJudgeDecision({ ...INPUT, id: "gone" });
    let answer: (records: JudgeDecisionRecord[]) => void = () => {};
    client.listSavedJudgeDecisions.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const result = await render();
    await flush(() => result.current.deleteDecision("gone"));
    expect(client.deleteSavedJudgeDecisionFromAccount).not.toHaveBeenCalled();

    await flush(async () => answer([{ ...INPUT, id: "gone" }, { ...INPUT, id: "kept" }]));
    expect(state.listJudgeDecisions().map((decision) => decision.id)).toEqual(["kept"]);
    expect(client.deleteSavedJudgeDecisionFromAccount).toHaveBeenCalledWith("gone");
    expect(client.saveJudgeDecisionToAccount).not.toHaveBeenCalled();
    expect(pending()).toEqual([]);
  });

  it("records nothing when signed out", async () => {
    state.adoptJudgeDecision({ ...INPUT, id: "gone" });
    client.listSavedJudgeDecisions.mockResolvedValue(null);
    const result = await render();
    await flush(() => result.current.deleteDecision("gone"));
    expect(pending()).toEqual([]);
  });

  it("remembers a cleared round's failed deletes too", async () => {
    client.listSavedJudgeDecisions.mockResolvedValue([
      { ...INPUT, id: "a", roundId: "round-2" },
      { ...INPUT, id: "b", roundId: "round-2" },
    ]);
    client.deleteSavedJudgeDecisionFromAccount.mockImplementation(() => Promise.reject(new Error("503")));
    const result = await render();
    await flush(() => result.current.deleteRoundHistory("round-2"));
    expect(pending().sort()).toEqual(["a", "b"]);

    await reload();
    expect(state.listJudgeDecisions()).toEqual([]);
  });
});
