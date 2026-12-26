// @vitest-environment jsdom
/**
 * @fileoverview Simulates the research-progress goal account sync with a
 * mock `/api/settings` client and the real localStorage goal store: the
 * account goal merges in on mount, signed-out browsers stay local-only, edits
 * push once the account answered, and — the regression — a save or clear made
 * while the first account load is still in flight is pushed to the account
 * instead of being overwritten by the older goal that load brings back. A
 * change whose save failed is sent again on the next visit, and saves go out
 * one at a time.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { flush } from "./helpers/mount";
import { renderHook, settle } from "./helpers/render-hook";

const m = vi.hoisted(() => ({
  fetchResearchProgressGoal: vi.fn(),
  saveResearchProgressGoal: vi.fn(),
}));

vi.mock("../src/lib/research-progress-goal-sync-client", () => ({
  fetchResearchProgressGoal: m.fetchResearchProgressGoal,
  saveResearchProgressGoal: m.saveResearchProgressGoal,
}));

import { useResearchProgressGoalSync } from "../src/hooks/useResearchProgressGoalSync";
import { getPendingResearchGoalChange } from "../src/state/pendingResearchGoalChanges";
import { getGoalForContributor, setGoalForContributor } from "../src/state/researchProgressGoals";

const ME = "user-1";
const ACCOUNT_GOAL = { targetCompletedTaskCount: 20, topic: "Account topic" };

/** A pending account load the test resolves when it chooses. */
function deferredLoad() {
  let resolve!: (value: { goal: typeof ACCOUNT_GOAL | null } | null) => void;
  const promise = new Promise<{ goal: typeof ACCOUNT_GOAL | null } | null>((r) => {
    resolve = r;
  });
  m.fetchResearchProgressGoal.mockReturnValueOnce(promise);
  return resolve;
}

beforeEach(() => {
  localStorage.clear();
  m.fetchResearchProgressGoal.mockReset();
  m.saveResearchProgressGoal.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("useResearchProgressGoalSync", () => {
  it("is inert without a contributor id", async () => {
    const hook = await renderHook(() => useResearchProgressGoalSync(undefined));
    expect(hook.result.current.goalProgress).toBeUndefined();
    expect(hook.result.current.loaded).toBe(true);
    expect(hook.result.current.saveGoal(5)).toBe(false);
    hook.result.current.clearGoal();
    expect(m.fetchResearchProgressGoal).not.toHaveBeenCalled();
    expect(m.saveResearchProgressGoal).not.toHaveBeenCalled();
    await hook.unmount();
  });

  it("merges the account goal into the local store on mount", async () => {
    m.fetchResearchProgressGoal.mockResolvedValueOnce({ goal: ACCOUNT_GOAL });
    const hook = await renderHook(() => useResearchProgressGoalSync(ME));
    await settle();

    expect(getGoalForContributor(ME)).toMatchObject({ contributorId: ME, ...ACCOUNT_GOAL });
    expect(hook.result.current.goalProgress?.goal.targetCompletedTaskCount).toBe(20);
    await hook.unmount();
  });

  it("keeps the local goal when the account has none, and pushes later edits", async () => {
    setGoalForContributor({ contributorId: ME, targetCompletedTaskCount: 3 });
    m.fetchResearchProgressGoal.mockResolvedValueOnce({ goal: null });
    const hook = await renderHook(() => useResearchProgressGoalSync(ME));
    await settle();
    expect(hook.result.current.goalProgress?.goal.targetCompletedTaskCount).toBe(3);

    expect(hook.result.current.saveGoal(8, "New topic")).toBe(true);
    await settle();
    expect(m.saveResearchProgressGoal).toHaveBeenLastCalledWith({
      targetCompletedTaskCount: 8,
      topic: "New topic",
      targetDate: undefined,
    });

    hook.result.current.clearGoal();
    await settle();
    expect(m.saveResearchProgressGoal).toHaveBeenLastCalledWith(null);
    expect(getGoalForContributor(ME)).toBeUndefined();
    expect(hook.result.current.goalProgress).toBeUndefined();
    await hook.unmount();
  });

  it("stays local-only when signed out", async () => {
    m.fetchResearchProgressGoal.mockResolvedValueOnce(null);
    const hook = await renderHook(() => useResearchProgressGoalSync(ME));
    await settle();

    expect(hook.result.current.saveGoal(4)).toBe(true);
    hook.result.current.clearGoal();
    await settle();
    expect(m.saveResearchProgressGoal).not.toHaveBeenCalled();
    await hook.unmount();
  });

  it("keeps the local goal when the account load fails", async () => {
    setGoalForContributor({ contributorId: ME, targetCompletedTaskCount: 6 });
    m.fetchResearchProgressGoal.mockRejectedValue(new Error("Database unavailable"));
    const hook = await renderHook(() => useResearchProgressGoalSync(ME));
    await settle();

    expect(hook.result.current.goalProgress?.goal.targetCompletedTaskCount).toBe(6);
    hook.result.current.saveGoal(7);
    await settle();
    expect(m.saveResearchProgressGoal).not.toHaveBeenCalled();
    await hook.unmount();
  });

  it("rejects an invalid target without syncing it", async () => {
    m.fetchResearchProgressGoal.mockResolvedValueOnce({ goal: null });
    const hook = await renderHook(() => useResearchProgressGoalSync(ME));
    await settle();

    let saved = true;
    saved = hook.result.current.saveGoal(0);
    await settle();
    expect(saved).toBe(false);
    expect(hook.result.current.error).toMatch(/positive number/);
    expect(m.saveResearchProgressGoal).not.toHaveBeenCalled();
    await hook.unmount();
  });

  it("swallows a failed push: the local save still stands", async () => {
    m.fetchResearchProgressGoal.mockResolvedValueOnce({ goal: null });
    m.saveResearchProgressGoal.mockRejectedValue(new Error("offline"));
    const hook = await renderHook(() => useResearchProgressGoalSync(ME));
    await settle();

    expect(hook.result.current.saveGoal(9)).toBe(true);
    await settle();
    expect(getGoalForContributor(ME)?.targetCompletedTaskCount).toBe(9);
    await hook.unmount();
  });

  it("pushes a goal saved before the account load answers instead of overwriting it", async () => {
    const resolveLoad = deferredLoad();
    const hook = await renderHook(() => useResearchProgressGoalSync(ME));

    expect(hook.result.current.saveGoal(50, "Typed while loading", "2027-03-01")).toBe(true);
    resolveLoad({ goal: ACCOUNT_GOAL });
    await settle();

    expect(getGoalForContributor(ME)).toMatchObject({ targetCompletedTaskCount: 50, topic: "Typed while loading" });
    expect(hook.result.current.goalProgress?.goal.targetCompletedTaskCount).toBe(50);
    expect(m.saveResearchProgressGoal).toHaveBeenCalledTimes(1);
    expect(m.saveResearchProgressGoal).toHaveBeenCalledWith({
      targetCompletedTaskCount: 50,
      topic: "Typed while loading",
      targetDate: "2027-03-01",
    });
    await hook.unmount();
  });

  it("pushes a clear made before the account load answers instead of restoring the old goal", async () => {
    setGoalForContributor({ contributorId: ME, targetCompletedTaskCount: 2 });
    const resolveLoad = deferredLoad();
    const hook = await renderHook(() => useResearchProgressGoalSync(ME));

    hook.result.current.clearGoal();
    resolveLoad({ goal: ACCOUNT_GOAL });
    await settle();

    expect(getGoalForContributor(ME)).toBeUndefined();
    expect(hook.result.current.goalProgress).toBeUndefined();
    expect(m.saveResearchProgressGoal).toHaveBeenCalledWith(null);
    await hook.unmount();
  });

  it("ignores a load that answers after unmount", async () => {
    const resolveLoad = deferredLoad();
    const hook = await renderHook(() => useResearchProgressGoalSync(ME));
    await hook.unmount();

    resolveLoad({ goal: ACCOUNT_GOAL });
    await settle();
    expect(getGoalForContributor(ME)).toBeUndefined();
  });

  describe("a change the account hasn't confirmed", () => {
    const GOAL_9 = { targetCompletedTaskCount: 9, topic: undefined, targetDate: undefined };

    /** One page visit: loads `goal` from the account, runs `edit`, then leaves. */
    async function visit(
      goal: typeof ACCOUNT_GOAL | null,
      edit: (hook: { saveGoal: (target: number) => boolean; clearGoal: () => void }) => unknown = () => {},
    ) {
      m.fetchResearchProgressGoal.mockResolvedValueOnce({ goal });
      const hook = await renderHook(() => useResearchProgressGoalSync(ME));
      await settle();
      edit(hook.result.current);
      await settle();
      const shown = hook.result.current.goalProgress?.goal.targetCompletedTaskCount;
      await hook.unmount();
      return shown;
    }

    it("sends a goal whose save failed on the next visit instead of restoring the account's older one", async () => {
      m.saveResearchProgressGoal.mockRejectedValueOnce(new Error("offline"));
      await visit(ACCOUNT_GOAL, (hook) => hook.saveGoal(9));
      m.saveResearchProgressGoal.mockClear();

      expect(await visit(ACCOUNT_GOAL)).toBe(9);
      expect(m.saveResearchProgressGoal.mock.calls).toEqual([[GOAL_9]]);

      // Confirmed now, so a goal set on another device is adopted again.
      m.saveResearchProgressGoal.mockClear();
      expect(await visit({ ...ACCOUNT_GOAL, targetCompletedTaskCount: 30 })).toBe(30);
      expect(m.saveResearchProgressGoal).not.toHaveBeenCalled();
    });

    it("keeps a cleared goal cleared when the clear failed", async () => {
      m.saveResearchProgressGoal.mockRejectedValueOnce(new Error("offline"));
      await visit(ACCOUNT_GOAL, (hook) => hook.clearGoal());
      m.saveResearchProgressGoal.mockClear();

      expect(await visit(ACCOUNT_GOAL)).toBeUndefined();
      expect(getGoalForContributor(ME)).toBeUndefined();
      expect(m.saveResearchProgressGoal.mock.calls).toEqual([[null]]);
    });

    it("sends a goal set after the account load failed on the next visit", async () => {
      m.fetchResearchProgressGoal.mockRejectedValueOnce(new Error("Database unavailable"));
      const hook = await renderHook(() => useResearchProgressGoalSync(ME));
      await settle();
      hook.result.current.saveGoal(9);
      await hook.unmount();

      expect(await visit(ACCOUNT_GOAL)).toBe(9);
      expect(m.saveResearchProgressGoal.mock.calls).toEqual([[GOAL_9]]);
    });

    it("sends a goal set just before leaving, while the load was still in flight, on the next visit", async () => {
      deferredLoad();
      const hook = await renderHook(() => useResearchProgressGoalSync(ME));
      hook.result.current.saveGoal(9);
      await hook.unmount();

      expect(await visit(ACCOUNT_GOAL)).toBe(9);
      expect(m.saveResearchProgressGoal.mock.calls).toEqual([[GOAL_9]]);
    });

    it("sends one save at a time and skips to the newest goal", async () => {
      let answerFirst!: () => void;
      m.saveResearchProgressGoal.mockReturnValueOnce(new Promise<void>((resolve) => (answerFirst = resolve)));
      m.fetchResearchProgressGoal.mockResolvedValueOnce({ goal: null });
      const hook = await renderHook(() => useResearchProgressGoalSync(ME));
      await settle();

      hook.result.current.saveGoal(1);
      hook.result.current.saveGoal(2);
      hook.result.current.saveGoal(9);
      await settle();
      expect(m.saveResearchProgressGoal).toHaveBeenCalledTimes(1);

      answerFirst();
      await settle();
      expect(m.saveResearchProgressGoal).toHaveBeenCalledTimes(2);
      expect(m.saveResearchProgressGoal).toHaveBeenLastCalledWith(GOAL_9);
      await hook.unmount();
    });

    it("sends a failed change again with the next edit", async () => {
      m.saveResearchProgressGoal.mockRejectedValueOnce(new Error("offline"));
      m.fetchResearchProgressGoal.mockResolvedValueOnce({ goal: null });
      const hook = await renderHook(() => useResearchProgressGoalSync(ME));
      await settle();
      hook.result.current.saveGoal(5);
      await settle();
      expect(getPendingResearchGoalChange(ME)).toBeDefined();

      hook.result.current.saveGoal(9);
      await settle();
      await hook.unmount();
      expect(m.saveResearchProgressGoal).toHaveBeenLastCalledWith(GOAL_9);
      expect(getPendingResearchGoalChange(ME)).toBeUndefined();
    });

    it("never sends one contributor's change after another has taken over", async () => {
      let answerFirst!: () => void;
      m.saveResearchProgressGoal.mockReturnValueOnce(new Promise<void>((resolve) => (answerFirst = resolve)));
      m.fetchResearchProgressGoal.mockResolvedValue({ goal: null });
      let contributorId = ME;
      const hook = await renderHook(() => useResearchProgressGoalSync(contributorId));
      await settle();
      hook.result.current.saveGoal(1);
      hook.result.current.saveGoal(9);

      contributorId = "user-2";
      // Any state change re-renders the hook with the new id.
      await flush(() => {
        hook.result.current.saveGoal(0);
      });
      answerFirst();
      await settle();

      expect(m.saveResearchProgressGoal).toHaveBeenCalledTimes(1);
      expect(getPendingResearchGoalChange(ME)).toBeDefined();
      await hook.unmount();
    });
  });

  describe("telling the user and trying again", () => {
    const GOAL_9 = { targetCompletedTaskCount: 9, topic: undefined, targetDate: undefined };
    const goOnline = () => flush(() => void window.dispatchEvent(new Event("online")));

    async function openPage(load: () => void = () => m.fetchResearchProgressGoal.mockResolvedValueOnce({ goal: null })) {
      load();
      const hook = await renderHook(() => useResearchProgressGoalSync(ME));
      await settle();
      return hook;
    }

    it("reports a failed save, and a retry that works clears it", async () => {
      const hook = await openPage();
      expect(hook.result.current.accountSave).toBe("ok");
      m.saveResearchProgressGoal.mockRejectedValueOnce(new Error("offline"));
      hook.result.current.saveGoal(9);
      await settle();
      expect(hook.result.current.accountSave).toBe("failed");

      let answer!: () => void;
      m.saveResearchProgressGoal.mockReturnValueOnce(new Promise<void>((resolve) => (answer = resolve)));
      await flush(() => hook.result.current.retryAccountSave());
      expect(hook.result.current.accountSave).toBe("retrying");
      answer();
      await settle();
      expect(hook.result.current.accountSave).toBe("ok");
      expect(m.saveResearchProgressGoal).toHaveBeenLastCalledWith(GOAL_9);
      expect(getPendingResearchGoalChange(ME)).toBeUndefined();
      await hook.unmount();
    });

    it("keeps reporting a retry that fails too", async () => {
      const hook = await openPage();
      m.saveResearchProgressGoal.mockRejectedValue(new Error("offline"));
      hook.result.current.clearGoal();
      await settle();
      hook.result.current.retryAccountSave();
      await settle();
      expect(m.saveResearchProgressGoal).toHaveBeenCalledTimes(2);
      expect(hook.result.current.accountSave).toBe("failed");
      expect(getPendingResearchGoalChange(ME)).toBeDefined();
      await hook.unmount();
    });

    it("sends a failed change when the browser comes back online, and only then", async () => {
      const hook = await openPage();
      await goOnline();
      expect(m.fetchResearchProgressGoal).toHaveBeenCalledTimes(1);
      expect(m.saveResearchProgressGoal).not.toHaveBeenCalled();

      m.saveResearchProgressGoal.mockRejectedValueOnce(new Error("offline"));
      hook.result.current.saveGoal(9);
      await settle();
      await goOnline();
      await settle();
      expect(m.saveResearchProgressGoal.mock.calls).toEqual([[GOAL_9], [GOAL_9]]);
      expect(hook.result.current.accountSave).toBe("ok");

      await hook.unmount();
      await goOnline();
      expect(m.saveResearchProgressGoal).toHaveBeenCalledTimes(2);
    });

    it("adopts the account's goal once a failed load can be repeated", async () => {
      const hook = await openPage(() => m.fetchResearchProgressGoal.mockRejectedValueOnce(new Error("offline")));
      // Nothing was changed, so there is nothing to report.
      expect(hook.result.current.accountSave).toBe("ok");
      m.fetchResearchProgressGoal.mockResolvedValueOnce({ goal: ACCOUNT_GOAL });
      await goOnline();
      await settle();
      expect(hook.result.current.goalProgress?.goal.targetCompletedTaskCount).toBe(20);
      expect(m.saveResearchProgressGoal).not.toHaveBeenCalled();
      await hook.unmount();
    });

    it("loads the account again before sending a change made after the load failed", async () => {
      const hook = await openPage(() => m.fetchResearchProgressGoal.mockRejectedValue(new Error("offline")));
      hook.result.current.saveGoal(9);
      await settle();
      expect(hook.result.current.accountSave).toBe("failed");
      expect(m.saveResearchProgressGoal).not.toHaveBeenCalled();

      m.fetchResearchProgressGoal.mockResolvedValue({ goal: ACCOUNT_GOAL });
      hook.result.current.retryAccountSave();
      await settle();
      expect(m.saveResearchProgressGoal.mock.calls).toEqual([[GOAL_9]]);
      expect(getGoalForContributor(ME)?.targetCompletedTaskCount).toBe(9);
      expect(hook.result.current.accountSave).toBe("ok");
      await hook.unmount();
    });

    it("reports nothing when signed out, but keeps reporting a change whose login ended", async () => {
      const signedOut = await openPage(() => m.fetchResearchProgressGoal.mockResolvedValueOnce(null));
      signedOut.result.current.saveGoal(4);
      await settle();
      await goOnline();
      expect(signedOut.result.current.accountSave).toBe("ok");
      expect(m.fetchResearchProgressGoal).toHaveBeenCalledTimes(1);
      await signedOut.unmount();

      const hook = await openPage(() => m.fetchResearchProgressGoal.mockRejectedValueOnce(new Error("offline")));
      expect(hook.result.current.accountSave).toBe("failed");
      m.fetchResearchProgressGoal.mockResolvedValueOnce(null);
      hook.result.current.retryAccountSave();
      await settle();
      expect(hook.result.current.accountSave).toBe("failed");
      expect(m.saveResearchProgressGoal).not.toHaveBeenCalled();
      await hook.unmount();
    });
  });
});
