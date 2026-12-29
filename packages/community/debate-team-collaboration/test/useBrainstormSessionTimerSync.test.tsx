// @vitest-environment jsdom
/**
 * @fileoverview Simulates the brainstorm session timer's account sync with a
 * mock `/api/settings` client and the real `localStorage` timer store: the
 * account timer merges in on mount, signed-out browsers stay local-only, and
 * the newest click survives a slow account load, a failed one, leaving the
 * page early, saves that overlap, and a save that failed on an earlier visit.
 * A failed save is reported, and a retry or reconnecting sends it again.
 */

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { renderHook, settle } from "./helpers/render-hook";

const m = vi.hoisted(() => ({ fetchTimer: vi.fn(), saveTimer: vi.fn() }));

vi.mock("../src/lib/brainstorm-session-timer-sync-client", () => ({
  fetchBrainstormSessionTimer: m.fetchTimer,
  saveBrainstormSessionTimer: m.saveTimer,
}));

import { useBrainstormSessionTimerSync } from "../src/hooks/useBrainstormSessionTimerSync";
import type { BrainstormSessionTimerState } from "../src/lib/brainstorm-session-timer";
import { loadBrainstormSessionTimer, startSessionTimer } from "../src/state/brainstormSessionTimer";

const NOW = 1_000_000;
const ACCOUNT_TIMER: BrainstormSessionTimerState = {
  durationSeconds: 900,
  status: "paused",
  endsAt: null,
  remainingSecondsWhenPaused: 42,
};
const STARTED = { durationSeconds: 300, status: "running", endsAt: NOW + 300_000, remainingSecondsWhenPaused: null };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

type Load = { timer: BrainstormSessionTimerState | null; accountId: string } | null;

beforeEach(() => {
  localStorage.clear();
  m.fetchTimer.mockReset();
  m.saveTimer.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  document.body.innerHTML = "";
});

const PENDING_KEY = "brainstormSessionTimer:pendingAccountChange";

/** One visit to the page: the account answers `load`, then `change` runs, then the page is left. */
async function visit(
  load: Load | Error,
  change?: (timer: ReturnType<typeof useBrainstormSessionTimerSync>) => void,
): Promise<BrainstormSessionTimerState | null> {
  if (load instanceof Error) m.fetchTimer.mockRejectedValueOnce(load);
  else m.fetchTimer.mockResolvedValueOnce(load);
  const hook = await renderHook(() => useBrainstormSessionTimerSync(true));
  await settle();
  if (change) await act(async () => change(hook.result.current));
  const shown = hook.result.current.timer;
  await hook.unmount();
  return shown;
}

describe("useBrainstormSessionTimerSync", () => {
  it("never contacts the account when nobody is signed in", async () => {
    const hook = await renderHook(() => useBrainstormSessionTimerSync(false));
    await act(async () => hook.result.current.start(NOW));
    expect(hook.result.current.timer).toEqual(STARTED);
    expect(m.fetchTimer).not.toHaveBeenCalled();
    expect(m.saveTimer).not.toHaveBeenCalled();
    await hook.unmount();
  });

  it("adopts the account timer on mount and sends each later change", async () => {
    m.fetchTimer.mockResolvedValueOnce({ timer: ACCOUNT_TIMER, accountId: "alex" });
    const hook = await renderHook(() => useBrainstormSessionTimerSync(true));
    await settle();
    expect(hook.result.current.timer).toEqual(ACCOUNT_TIMER);
    expect(loadBrainstormSessionTimer()).toEqual(ACCOUNT_TIMER);
    expect(m.saveTimer).not.toHaveBeenCalled();

    await act(async () => hook.result.current.reset());
    expect(m.saveTimer).toHaveBeenLastCalledWith(expect.objectContaining({ status: "idle", durationSeconds: 900 }));
    await act(async () => hook.result.current.setDuration(180));
    expect(m.saveTimer).toHaveBeenLastCalledWith(expect.objectContaining({ status: "idle", durationSeconds: 180 }));
    await hook.unmount();
  });

  it("sends a change made before the account load answers instead of overwriting it", async () => {
    const load = deferred<Load>();
    m.fetchTimer.mockReturnValueOnce(load.promise);
    const hook = await renderHook(() => useBrainstormSessionTimerSync(true));
    await act(async () => hook.result.current.start(NOW));
    expect(m.saveTimer).not.toHaveBeenCalled();

    await act(async () => load.resolve({ timer: ACCOUNT_TIMER, accountId: "alex" }));
    expect(hook.result.current.timer).toEqual(STARTED);
    expect(loadBrainstormSessionTimer()).toEqual(STARTED);
    expect(m.saveTimer.mock.calls).toEqual([[STARTED]]);
    await hook.unmount();
  });

  it("sends nothing for an early change when the account says signed out", async () => {
    const load = deferred<Load>();
    m.fetchTimer.mockReturnValueOnce(load.promise);
    const hook = await renderHook(() => useBrainstormSessionTimerSync(true));
    await act(async () => hook.result.current.start(NOW));
    await act(async () => load.resolve(null));
    await act(async () => hook.result.current.pause(NOW));
    expect(hook.result.current.timer?.status).toBe("paused");
    expect(m.saveTimer).not.toHaveBeenCalled();
    await hook.unmount();
  });

  it("still sends changes made before and after a load that failed", async () => {
    const load = deferred<Load>();
    m.fetchTimer.mockReturnValueOnce(load.promise);
    const hook = await renderHook(() => useBrainstormSessionTimerSync(true));
    await act(async () => hook.result.current.start(NOW));
    await act(async () => load.reject(new Error("Database unavailable")));
    expect(m.saveTimer.mock.calls).toEqual([[STARTED]]);

    await act(async () => hook.result.current.pause(NOW + 60_000));
    expect(m.saveTimer).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "paused", remainingSecondsWhenPaused: 240 }),
    );
    await hook.unmount();
  });

  it("sends an early change even if the page was left before the load answered", async () => {
    const load = deferred<Load>();
    m.fetchTimer.mockReturnValueOnce(load.promise);
    const hook = await renderHook(() => useBrainstormSessionTimerSync(true));
    await act(async () => hook.result.current.start(NOW));
    await hook.unmount();
    await act(async () => load.resolve({ timer: ACCOUNT_TIMER, accountId: "alex" }));
    expect(m.saveTimer.mock.calls).toEqual([[STARTED]]);
    expect(loadBrainstormSessionTimer()).toEqual(STARTED);
  });

  it("keeps a change another tab made during the load, and leaves sending it to that tab", async () => {
    const load = deferred<Load>();
    m.fetchTimer.mockReturnValueOnce(load.promise);
    const hook = await renderHook(() => useBrainstormSessionTimerSync(true));
    startSessionTimer(NOW);
    await act(async () => hook.result.current.reloadFromStorage());
    await act(async () => load.resolve({ timer: ACCOUNT_TIMER, accountId: "alex" }));
    expect(hook.result.current.timer).toEqual(STARTED);
    expect(loadBrainstormSessionTimer()).toEqual(STARTED);
    expect(m.saveTimer).not.toHaveBeenCalled();
    await hook.unmount();
  });

  it("sends one save at a time, skipping to the newest change", async () => {
    m.fetchTimer.mockResolvedValueOnce({ timer: null, accountId: "alex" });
    const first = deferred<void>();
    m.saveTimer.mockReturnValueOnce(first.promise);
    const hook = await renderHook(() => useBrainstormSessionTimerSync(true));
    await settle();
    await act(async () => hook.result.current.start(NOW));
    await act(async () => hook.result.current.pause(NOW));
    await act(async () => hook.result.current.reset());
    expect(m.saveTimer).toHaveBeenCalledTimes(1);

    // The queued change goes out even though the save ahead of it failed.
    await act(async () => first.reject(new Error("offline")));
    expect(m.saveTimer).toHaveBeenCalledTimes(2);
    expect(m.saveTimer).toHaveBeenLastCalledWith(expect.objectContaining({ status: "idle" }));
    await hook.unmount();
  });

  describe("after a save that failed", () => {
    const account: Load = { timer: ACCOUNT_TIMER, accountId: "alex" };
    const RESUMED = { ...ACCOUNT_TIMER, status: "running", endsAt: NOW + 42_000, remainingSecondsWhenPaused: null };

    /** Resumes the account's timer while saving is down. */
    async function failToSave() {
      m.saveTimer.mockRejectedValueOnce(new Error("offline"));
      await visit(account, (timer) => timer.start(NOW));
      expect(m.saveTimer.mock.calls).toEqual([[RESUMED]]);
      m.saveTimer.mockClear();
    }

    it("keeps the change on the next visit and sends it again", async () => {
      await failToSave();
      expect(await visit(account)).toEqual(RESUMED);
      expect(loadBrainstormSessionTimer()).toEqual(RESUMED);
      expect(m.saveTimer.mock.calls).toEqual([[RESUMED]]);
      expect(localStorage.getItem(PENDING_KEY)).toBeNull();
    });

    it("keeps it over several visits until a save gets through", async () => {
      await failToSave();
      m.saveTimer.mockRejectedValueOnce(new Error("offline"));
      expect(await visit(account)).toEqual(RESUMED);
      expect(await visit(account)).toEqual(RESUMED);
      expect(m.saveTimer).toHaveBeenCalledTimes(2);
      expect(localStorage.getItem(PENDING_KEY)).toBeNull();
    });

    it("lets a change made on another device since then win", async () => {
      await failToSave();
      const elsewhere = { ...ACCOUNT_TIMER, remainingSecondsWhenPaused: 7 };
      expect(await visit({ timer: elsewhere, accountId: "alex" })).toEqual(elsewhere);
      expect(m.saveTimer).not.toHaveBeenCalled();
      expect(localStorage.getItem(PENDING_KEY)).toBeNull();
    });

    it("sends nothing when the save had landed after all", async () => {
      await failToSave();
      expect(await visit({ timer: RESUMED as BrainstormSessionTimerState, accountId: "alex" })).toEqual(RESUMED);
      expect(m.saveTimer).not.toHaveBeenCalled();
      expect(localStorage.getItem(PENDING_KEY)).toBeNull();
    });

    it("doesn't send it to someone else's account, and still has it when its owner returns", async () => {
      await failToSave();
      const theirs = { ...ACCOUNT_TIMER, durationSeconds: 600 };
      expect(await visit({ timer: theirs, accountId: "sam" })).toEqual(theirs);
      expect(m.saveTimer).not.toHaveBeenCalled();

      expect(await visit(account)).toEqual(RESUMED);
      expect(m.saveTimer.mock.calls).toEqual([[RESUMED]]);
    });

    it("keeps a change made while the account couldn't be read either", async () => {
      m.saveTimer.mockRejectedValueOnce(new Error("offline"));
      await visit(new Error("offline"), (timer) => timer.start(NOW));
      m.saveTimer.mockClear();
      expect(await visit(account)).toEqual(STARTED);
      expect(m.saveTimer.mock.calls).toEqual([[STARTED]]);
      expect(localStorage.getItem(PENDING_KEY)).toBeNull();
    });
  });

  describe("reporting and retrying a failed save", () => {
    const account: Load = { timer: ACCOUNT_TIMER, accountId: "alex" };
    const RESUMED = { ...ACCOUNT_TIMER, status: "running", endsAt: NOW + 42_000, remainingSecondsWhenPaused: null };
    const goOnline = () => act(async () => void window.dispatchEvent(new Event("online")));

    /** Opens the board and resumes the account's timer while saving is down. */
    async function openWithFailedSave() {
      m.fetchTimer.mockResolvedValueOnce(account);
      const hook = await renderHook(() => useBrainstormSessionTimerSync(true));
      await settle();
      expect(hook.result.current.accountSave).toBe("ok");
      m.saveTimer.mockRejectedValueOnce(new Error("busy"));
      await act(async () => hook.result.current.start(NOW));
      expect(hook.result.current.accountSave).toBe("failed");
      m.saveTimer.mockClear();
      m.fetchTimer.mockClear();
      return hook;
    }

    it("sends the change again on retry and says so while it runs", async () => {
      const hook = await openWithFailedSave();
      m.fetchTimer.mockResolvedValueOnce(account);
      const save = deferred<void>();
      m.saveTimer.mockReturnValueOnce(save.promise);
      await act(async () => hook.result.current.retryAccountSave());
      expect(hook.result.current.accountSave).toBe("retrying");

      // A second press while the first is running sends nothing extra.
      await act(async () => hook.result.current.retryAccountSave());
      await act(async () => save.resolve());
      expect(hook.result.current.accountSave).toBe("ok");
      expect(hook.result.current.timer).toEqual(RESUMED);
      expect(m.saveTimer.mock.calls).toEqual([[RESUMED]]);
      expect(localStorage.getItem(PENDING_KEY)).toBeNull();
      await hook.unmount();
    });

    it("sends it when the browser comes back online, and does nothing online once saved", async () => {
      const hook = await openWithFailedSave();
      m.fetchTimer.mockResolvedValueOnce(account);
      await goOnline();
      expect(m.saveTimer.mock.calls).toEqual([[RESUMED]]);
      expect(hook.result.current.accountSave).toBe("ok");
      await goOnline();
      expect(m.fetchTimer).toHaveBeenCalledTimes(1);
      await hook.unmount();
      await goOnline();
      expect(m.fetchTimer).toHaveBeenCalledTimes(1);
    });

    it("keeps reporting a retry that fails, whether reading or saving", async () => {
      const hook = await openWithFailedSave();
      m.fetchTimer.mockRejectedValueOnce(new Error("offline"));
      await act(async () => hook.result.current.retryAccountSave());
      expect(hook.result.current.accountSave).toBe("failed");
      expect(m.saveTimer).not.toHaveBeenCalled();

      m.fetchTimer.mockResolvedValueOnce(account);
      m.saveTimer.mockRejectedValueOnce(new Error("busy"));
      await act(async () => hook.result.current.retryAccountSave());
      expect(hook.result.current.accountSave).toBe("failed");
      expect(hook.result.current.timer).toEqual(RESUMED);
      await hook.unmount();
    });

    it("doesn't overwrite a timer changed on another device since", async () => {
      const hook = await openWithFailedSave();
      const elsewhere = { ...ACCOUNT_TIMER, remainingSecondsWhenPaused: 7 };
      m.fetchTimer.mockResolvedValueOnce({ timer: elsewhere, accountId: "alex" });
      await act(async () => hook.result.current.retryAccountSave());
      expect(hook.result.current.timer).toEqual(elsewhere);
      expect(hook.result.current.accountSave).toBe("ok");
      expect(m.saveTimer).not.toHaveBeenCalled();
      expect(localStorage.getItem(PENDING_KEY)).toBeNull();
      await hook.unmount();
    });

    it("sends a click made during the retry instead of the older change", async () => {
      const hook = await openWithFailedSave();
      const load = deferred<Load>();
      m.fetchTimer.mockReturnValueOnce(load.promise);
      await act(async () => hook.result.current.retryAccountSave());
      await act(async () => hook.result.current.reset());
      await act(async () => load.resolve(account));
      expect(m.saveTimer.mock.calls).toEqual([[expect.objectContaining({ status: "idle" })]]);
      expect(hook.result.current.timer?.status).toBe("idle");
      expect(hook.result.current.accountSave).toBe("ok");
      await hook.unmount();
    });

    it("clears the report when the next change is saved", async () => {
      const hook = await openWithFailedSave();
      await act(async () => hook.result.current.reset());
      expect(hook.result.current.accountSave).toBe("ok");
      expect(localStorage.getItem(PENDING_KEY)).toBeNull();
      await hook.unmount();
    });

    it("keeps the newest change for the account when the login has ended", async () => {
      const hook = await openWithFailedSave();
      m.fetchTimer.mockResolvedValueOnce(null);
      await act(async () => hook.result.current.retryAccountSave());
      expect(hook.result.current.accountSave).toBe("failed");
      await act(async () => hook.result.current.reset());
      expect(m.saveTimer).not.toHaveBeenCalled();
      expect(hook.result.current.accountSave).toBe("failed");

      // Signed in again from another tab.
      m.fetchTimer.mockResolvedValueOnce(account);
      await act(async () => hook.result.current.retryAccountSave());
      expect(m.saveTimer.mock.calls).toEqual([[expect.objectContaining({ status: "idle" })]]);
      expect(hook.result.current.accountSave).toBe("ok");
      await hook.unmount();
    });

    it("reads the account again online after a failed load, with nothing to report", async () => {
      m.fetchTimer.mockRejectedValueOnce(new Error("offline"));
      const hook = await renderHook(() => useBrainstormSessionTimerSync(true));
      await settle();
      expect(hook.result.current.accountSave).toBe("ok");
      m.fetchTimer.mockResolvedValueOnce(account);
      await goOnline();
      expect(hook.result.current.timer).toEqual(ACCOUNT_TIMER);
      expect(m.saveTimer).not.toHaveBeenCalled();
      await hook.unmount();
    });
  });
});
