// @vitest-environment jsdom
/**
 * @fileoverview Simulates the brainstorm session timer's account sync with a
 * mock `/api/settings` client and the real `localStorage` timer store: the
 * account timer merges in on mount, signed-out browsers stay local-only, and
 * the newest click survives a slow account load, a failed one, leaving the
 * page early, and saves that overlap.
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

type Load = { timer: BrainstormSessionTimerState | null } | null;

beforeEach(() => {
  localStorage.clear();
  m.fetchTimer.mockReset();
  m.saveTimer.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  document.body.innerHTML = "";
});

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
    m.fetchTimer.mockResolvedValueOnce({ timer: ACCOUNT_TIMER });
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

    await act(async () => load.resolve({ timer: ACCOUNT_TIMER }));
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
    await act(async () => load.resolve({ timer: ACCOUNT_TIMER }));
    expect(m.saveTimer.mock.calls).toEqual([[STARTED]]);
    expect(loadBrainstormSessionTimer()).toEqual(STARTED);
  });

  it("keeps a change another tab made during the load, and leaves sending it to that tab", async () => {
    const load = deferred<Load>();
    m.fetchTimer.mockReturnValueOnce(load.promise);
    const hook = await renderHook(() => useBrainstormSessionTimerSync(true));
    startSessionTimer(NOW);
    await act(async () => hook.result.current.reloadFromStorage());
    await act(async () => load.resolve({ timer: ACCOUNT_TIMER }));
    expect(hook.result.current.timer).toEqual(STARTED);
    expect(loadBrainstormSessionTimer()).toEqual(STARTED);
    expect(m.saveTimer).not.toHaveBeenCalled();
    await hook.unmount();
  });

  it("sends one save at a time, skipping to the newest change", async () => {
    m.fetchTimer.mockResolvedValueOnce({ timer: null });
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
});
