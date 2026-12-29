import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  createFlowAutoSaver,
  FLOW_AUTO_SAVE_MAX_RETRY_MS,
  FLOW_AUTO_SAVE_RETRY_MS,
} from "../src/state/flowAutoSave";
import { SavedFlowRequestError } from "../src/round/saved-flows-client";
import {
  getFlowAccountStatus,
  getFlowAccountUpdatedAt,
  noteFlowAccount,
  recordFlowRemovedFromAccount,
  recordFlowSavedToAccount,
  resetFlowAccountStatus,
  restoreFlowAccountBaselines,
} from "../src/state/flowAccountStatus";
import type { Flow } from "../src/types/flow";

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

const summary = (updatedAt: string) => ({ clientId: 1, updatedAt }) as never;

beforeEach(() => {
  vi.useFakeTimers();
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
});

afterEach(() => {
  resetFlowAccountStatus();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("createFlowAutoSaver", () => {
  it("tries a conflicting flow again once the account version it is based on becomes known", async () => {
    const flow = makeFlow();
    recordFlowSavedToAccount(flow, "t1");
    const stored = localStorage.getItem("debate:account-save-baselines") ?? "";
    // A reload the account couldn't confirm: mode "all" sends the edit with no base and conflicts.
    resetFlowAccountStatus();
    localStorage.setItem("debate:account-save-baselines", stored);
    const edited = makeFlow({ content: "1AC edited" });
    const save = vi
      .fn()
      .mockResolvedValueOnce({ conflict: true, current: summary("t1") })
      .mockResolvedValue({ conflict: false, summary: summary("t2") });
    const saver = createFlowAutoSaver({ save, delayMs: 1000, getMode: () => "all" });
    saver.schedule([edited]);
    await vi.advanceTimersByTimeAsync(1000);
    saver.schedule([edited]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(1);

    restoreFlowAccountBaselines([{ clientId: 1, updatedAt: "t1" }]);
    saver.schedule([edited]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenLastCalledWith(edited, { baseUpdatedAt: "t1", requireExisting: true });
    expect(getFlowAccountStatus(edited)).toBe("saved");
  });

  it("saves an edited, previously saved flow after the debounce and marks it saved", async () => {
    const flow = makeFlow();
    recordFlowSavedToAccount(flow, "t1");
    const edited = makeFlow({ content: "1AC edited" });
    const save = vi.fn().mockResolvedValue({ conflict: false, summary: summary("t2") });
    const saver = createFlowAutoSaver({ save, delayMs: 1000 });

    saver.schedule([edited]);
    await vi.advanceTimersByTimeAsync(999);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(save).toHaveBeenCalledWith(edited, { baseUpdatedAt: "t1", requireExisting: true });
    expect(getFlowAccountStatus(edited)).toBe("saved");
    expect(getFlowAccountUpdatedAt(edited)).toBe("t2");
  });

  it("restarts the debounce on each schedule", async () => {
    recordFlowSavedToAccount(makeFlow(), "t1");
    const save = vi.fn().mockResolvedValue({ conflict: false, summary: summary("t2") });
    const saver = createFlowAutoSaver({ save, delayMs: 1000 });
    saver.schedule([makeFlow({ content: "a" })]);
    await vi.advanceTimersByTimeAsync(800);
    saver.schedule([makeFlow({ content: "b" })]);
    await vi.advanceTimersByTimeAsync(800);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].content).toBe("b");
  });

  it("never uploads flows without a baseline, clean flows, or archived flows", async () => {
    const clean = makeFlow({ id: 2 });
    recordFlowSavedToAccount(clean, "t1");
    const archived = makeFlow({ id: 3, archived: true, content: "x" });
    recordFlowSavedToAccount(makeFlow({ id: 3 }), "t1");
    const save = vi.fn();
    const saver = createFlowAutoSaver({ save });
    saver.schedule([makeFlow({ id: 1 }), clean, archived]);
    expect(await saver.flush()).toEqual([]);
    expect(save).not.toHaveBeenCalled();
  });

  it("uploads never-saved flows only in 'all' mode, with no base version", async () => {
    const fresh = makeFlow({ id: 7, content: "new" });
    const save = vi.fn().mockResolvedValue({ conflict: false, summary: summary("t1") });
    const saver = createFlowAutoSaver({ save, getMode: () => "all" });
    saver.schedule([fresh]);
    expect(await saver.flush()).toEqual([7]);
    expect(save).toHaveBeenCalledWith(fresh, { baseUpdatedAt: null, requireExisting: false });
    expect(getFlowAccountStatus(fresh)).toBe("saved");
  });

  it("leaves a never-saved flow alone when an account copy already exists (conflict)", async () => {
    const save = vi.fn().mockResolvedValue({ conflict: true, current: summary("t9") });
    const saver = createFlowAutoSaver({ save, getMode: () => "all" });
    saver.schedule([makeFlow({ id: 8 })]);
    expect(await saver.flush()).toEqual([]);
    expect(await saver.flush()).toEqual([]);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("saves nothing in 'off' mode, even for flows already on the account", async () => {
    recordFlowSavedToAccount(makeFlow(), "t1");
    const save = vi.fn();
    const saver = createFlowAutoSaver({ save, delayMs: 10, getMode: () => "off" });
    saver.schedule([makeFlow({ content: "edited" })]);
    await vi.advanceTimersByTimeAsync(10);
    expect(await saver.flush()).toEqual([]);
    expect(save).not.toHaveBeenCalled();
  });

  it("reads the stored preference by default", async () => {
    recordFlowSavedToAccount(makeFlow(), "t1");
    localStorage.setItem("debate:flow-auto-save", "off");
    const save = vi.fn();
    const saver = createFlowAutoSaver({ save });
    saver.schedule([makeFlow({ content: "edited" })]);
    expect(await saver.flush()).toEqual([]);
    expect(save).not.toHaveBeenCalled();
  });

  it("leaves a conflicting flow alone until its content changes", async () => {
    recordFlowSavedToAccount(makeFlow(), "t1");
    const save = vi.fn().mockResolvedValue({ conflict: true, current: summary("t9") });
    const saver = createFlowAutoSaver({ save });
    const edited = makeFlow({ content: "edit" });
    saver.schedule([edited]);
    expect(await saver.flush()).toEqual([]);
    expect(await saver.flush()).toEqual([]);
    expect(save).toHaveBeenCalledTimes(1);
    expect(getFlowAccountStatus(edited)).toBe("unsaved");

    save.mockResolvedValue({ conflict: false, summary: summary("t10") });
    saver.schedule([makeFlow({ content: "edit again" })]);
    expect(await saver.flush()).toEqual([1]);
  });

  it("swallows save failures and keeps saving other flows", async () => {
    recordFlowSavedToAccount(makeFlow({ id: 1 }), "t1");
    recordFlowSavedToAccount(makeFlow({ id: 2 }), "t1");
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ conflict: false, summary: summary("t2") });
    const saver = createFlowAutoSaver({ save });
    saver.schedule([makeFlow({ id: 1, content: "a" }), makeFlow({ id: 2, content: "b" })]);
    expect(await saver.flush()).toEqual([2]);
  });

  it("dispose cancels a pending save", async () => {
    recordFlowSavedToAccount(makeFlow(), "t1");
    const save = vi.fn();
    const saver = createFlowAutoSaver({ save, delayMs: 100 });
    saver.schedule([makeFlow({ content: "e" })]);
    saver.dispose();
    await vi.advanceTimersByTimeAsync(500);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("createFlowAutoSaver: removed from the account", () => {
  const gone = () => new SavedFlowRequestError("This flow was removed from your account.", 410);

  it.each(["saved", "all"] as const)("stops saving the flow in '%s' mode until the user saves it again", async (mode) => {
    recordFlowSavedToAccount(makeFlow(), "t1");
    const save = vi.fn().mockRejectedValueOnce(gone()).mockResolvedValue({ conflict: false, summary: summary("t3") });
    const saver = createFlowAutoSaver({ save, getMode: () => mode });
    const edited = makeFlow({ content: "edited" });
    saver.schedule([edited]);
    expect(await saver.flush()).toEqual([]);
    expect(getFlowAccountStatus(edited)).toBe("removed");

    const later = makeFlow({ content: "edited again" });
    saver.schedule([later]);
    await saver.flush();
    await vi.advanceTimersByTimeAsync(FLOW_AUTO_SAVE_MAX_RETRY_MS);
    expect(save).toHaveBeenCalledTimes(1);

    // Saved again from Flow History: auto-save resumes.
    recordFlowSavedToAccount(later, "t2");
    const resumed = makeFlow({ content: "resumed" });
    saver.schedule([resumed]);
    expect(await saver.flush()).toEqual([1]);
    expect(save).toHaveBeenLastCalledWith(resumed, { baseUpdatedAt: "t2", requireExisting: true });
  });

  it("doesn't upload a flow removed in Flow History again in 'all' mode, even after a reload", async () => {
    recordFlowSavedToAccount(makeFlow(), "t1");
    recordFlowRemovedFromAccount({ id: 1 });
    vi.resetModules();
    const reloaded = await import("../src/state/flowAutoSave");
    const save = vi.fn().mockResolvedValue({ conflict: false, summary: summary("t2") });
    const saver = reloaded.createFlowAutoSaver({ save, getMode: () => "all" });
    saver.schedule([makeFlow({ content: "edited" }), makeFlow({ id: 2 })]);
    expect(await saver.flush()).toEqual([2]);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("in 'all' mode, still saves a flow another account on this browser removed", async () => {
    noteFlowAccount("alex");
    recordFlowRemovedFromAccount({ id: 1 });
    const save = vi.fn().mockResolvedValue({ conflict: false, summary: summary("t2") });
    const saver = createFlowAutoSaver({ save, getMode: () => "all" });
    saver.schedule([makeFlow()]);
    expect(await saver.flush()).toEqual([]);
    noteFlowAccount("sam");
    expect(await saver.flush()).toEqual([1]);
    expect(save).toHaveBeenCalledWith(makeFlow(), { baseUpdatedAt: null, requireExisting: false });
  });

  it("keeps saving the other flows", async () => {
    recordFlowSavedToAccount(makeFlow({ id: 1 }), "t1");
    recordFlowSavedToAccount(makeFlow({ id: 2 }), "t1");
    const save = vi.fn().mockRejectedValueOnce(gone()).mockResolvedValue({ conflict: false, summary: summary("t2") });
    const saver = createFlowAutoSaver({ save });
    saver.schedule([makeFlow({ id: 1, content: "a" }), makeFlow({ id: 2, content: "b" })]);
    expect(await saver.flush()).toEqual([2]);
  });
});

describe("createFlowAutoSaver: failed saves", () => {
  const offline = () => new TypeError("Failed to fetch");
  const ok = (updatedAt: string) => ({ conflict: false, summary: summary(updatedAt) });
  const edited = makeFlow({ content: "last edit" });

  beforeEach(() => recordFlowSavedToAccount(makeFlow(), "t1"));

  it("retries an unchanged flow by itself after the connection drops", async () => {
    const save = vi.fn().mockRejectedValueOnce(offline()).mockResolvedValue(ok("t2"));
    const saver = createFlowAutoSaver({ save, delayMs: 10 });
    saver.schedule([edited]);
    await vi.advanceTimersByTimeAsync(10);
    expect(getFlowAccountStatus(edited)).toBe("unsaved");

    await vi.advanceTimersByTimeAsync(FLOW_AUTO_SAVE_RETRY_MS);
    expect(save).toHaveBeenCalledTimes(2);
    expect(getFlowAccountStatus(edited)).toBe("saved");

    await vi.advanceTimersByTimeAsync(FLOW_AUTO_SAVE_MAX_RETRY_MS * 2);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("doubles the wait after each failed retry, up to the cap", async () => {
    const save = vi.fn().mockRejectedValue(offline());
    const saver = createFlowAutoSaver({ save });
    saver.schedule([edited]);
    await saver.flush();
    let calls = 1;
    for (let wait = FLOW_AUTO_SAVE_RETRY_MS; wait < FLOW_AUTO_SAVE_MAX_RETRY_MS; wait *= 2) {
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(save).toHaveBeenCalledTimes(calls);
      await vi.advanceTimersByTimeAsync(1);
      expect(save).toHaveBeenCalledTimes(++calls);
    }
    for (let i = 0; i < 2; i++) {
      await vi.advanceTimersByTimeAsync(FLOW_AUTO_SAVE_MAX_RETRY_MS);
      expect(save).toHaveBeenCalledTimes(++calls);
    }
  });

  it.each([408, 429, 500, 503])("retries a %i answer", async (status) => {
    const save = vi.fn().mockRejectedValueOnce(new SavedFlowRequestError("busy", status)).mockResolvedValue(ok("t2"));
    const saver = createFlowAutoSaver({ save });
    saver.schedule([edited]);
    await saver.flush();
    await vi.advanceTimersByTimeAsync(FLOW_AUTO_SAVE_RETRY_MS);
    expect(getFlowAccountStatus(edited)).toBe("saved");
  });

  it.each([400, 401, 413])("doesn't retry a %i answer until the flow changes", async (status) => {
    const save = vi.fn().mockRejectedValueOnce(new SavedFlowRequestError("no", status)).mockResolvedValue(ok("t2"));
    const saver = createFlowAutoSaver({ save });
    saver.schedule([edited]);
    await saver.flush();
    saver.retry();
    await vi.advanceTimersByTimeAsync(FLOW_AUTO_SAVE_MAX_RETRY_MS);
    expect(save).toHaveBeenCalledTimes(1);

    saver.schedule([makeFlow({ content: "shorter" })]);
    expect(await saver.flush()).toEqual([1]);
  });

  it("retry() saves at once when a save is waiting, and does nothing otherwise", async () => {
    const save = vi.fn().mockRejectedValueOnce(offline()).mockResolvedValue(ok("t2"));
    const saver = createFlowAutoSaver({ save });
    saver.schedule([edited]);
    saver.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).not.toHaveBeenCalled();

    await saver.flush();
    saver.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(2);
    expect(getFlowAccountStatus(edited)).toBe("saved");
  });

  it("editing another flow doesn't cut a failed flow's wait short", async () => {
    recordFlowSavedToAccount(makeFlow({ id: 2 }), "t1");
    const save = vi.fn(async (flow: Flow) => {
      if (flow.id === 1) throw offline();
      return ok("t2") as never;
    });
    const saver = createFlowAutoSaver({ save, delayMs: 10 });
    saver.schedule([edited]);
    await vi.advanceTimersByTimeAsync(10);
    saver.schedule([edited, makeFlow({ id: 2, content: "b" })]);
    await vi.advanceTimersByTimeAsync(10);
    expect(save.mock.calls.map(([flow]) => flow.id)).toEqual([1, 2]);
    await vi.advanceTimersByTimeAsync(FLOW_AUTO_SAVE_RETRY_MS);
    expect(save.mock.calls.map(([flow]) => flow.id)).toEqual([1, 2, 1]);
  });

  it("stops retrying a flow that was closed, and one disposed of while its save was running", async () => {
    const save = vi.fn().mockRejectedValue(offline());
    const closed = createFlowAutoSaver({ save, delayMs: 10 });
    closed.schedule([edited]);
    await closed.flush();
    closed.schedule([]);
    await vi.advanceTimersByTimeAsync(FLOW_AUTO_SAVE_MAX_RETRY_MS);
    expect(save).toHaveBeenCalledTimes(1);

    const disposed = createFlowAutoSaver({ save, delayMs: 10 });
    disposed.schedule([edited]);
    const lastRun = disposed.flush();
    disposed.dispose();
    await lastRun;
    expect(save).toHaveBeenCalledTimes(2);
    disposed.schedule([edited]);
    disposed.retry();
    await vi.advanceTimersByTimeAsync(FLOW_AUTO_SAVE_MAX_RETRY_MS);
    expect(save).toHaveBeenCalledTimes(2);
  });

  /** An account that keeps every save it receives; `loseAnswers` drops that many replies. */
  function account(loseAnswers: number) {
    const state = { copy: makeFlow(), version: 1, lose: loseAnswers };
    const save = vi.fn(async (flow: Flow, { baseUpdatedAt }: { baseUpdatedAt: string | null }) => {
      if (baseUpdatedAt !== `t${state.version}`) {
        return { conflict: true, current: summary(`t${state.version}`) } as never;
      }
      state.copy = JSON.parse(JSON.stringify(flow));
      state.version += 1;
      if (state.lose-- > 0) throw offline();
      return ok(`t${state.version}`) as never;
    });
    return { state, save, fetchSaved: vi.fn(async () => state.copy) };
  }

  it("recognizes its own save when only the answer was lost", async () => {
    const { save, fetchSaved } = account(1);
    const saver = createFlowAutoSaver({ save, fetchSaved });
    saver.schedule([edited]);
    await saver.flush();
    expect(await saver.flush()).toEqual([1]);
    expect(save).toHaveBeenCalledTimes(2);
    expect(getFlowAccountUpdatedAt(edited)).toBe("t2");
  });

  it("saves a later edit on top of its own unanswered save", async () => {
    const { state, save, fetchSaved } = account(1);
    const saver = createFlowAutoSaver({ save, fetchSaved });
    saver.schedule([edited]);
    await saver.flush();
    const later = makeFlow({ content: "later edit" });
    saver.schedule([later]);
    expect(await saver.flush()).toEqual([1]);
    expect(state.copy.content).toBe("later edit");
    expect(getFlowAccountUpdatedAt(later)).toBe("t3");
  });

  it("still reports a conflict when the account's copy came from another device", async () => {
    const { state, save, fetchSaved } = account(1);
    const saver = createFlowAutoSaver({ save, fetchSaved });
    saver.schedule([edited]);
    await saver.flush();
    state.copy = makeFlow({ content: "from another device" });
    state.version = 9;
    expect(await saver.flush()).toEqual([]);
    expect(state.copy.content).toBe("from another device");
    expect(getFlowAccountStatus(edited)).toBe("unsaved");
    await vi.advanceTimersByTimeAsync(FLOW_AUTO_SAVE_MAX_RETRY_MS);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("doesn't read the account's copy on an ordinary conflict", async () => {
    const { state, save, fetchSaved } = account(0);
    state.version = 5;
    const saver = createFlowAutoSaver({ save, fetchSaved });
    saver.schedule([edited]);
    await saver.flush();
    expect(fetchSaved).not.toHaveBeenCalled();
  });
});
