// @vitest-environment jsdom
/** @fileoverview The stored brainstorm timer change the account hasn't confirmed. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createBrainstormSessionTimer, type BrainstormSessionTimerState } from "../src/lib/brainstorm-session-timer";
import {
  claimUnknownPendingTimerChange,
  confirmPendingTimerChange,
  forgetUnknownPendingTimerChange,
  getPendingTimerChange,
  isPendingTimerChangeUnsent,
  notePendingTimerChange,
  timerFingerprint,
  UNKNOWN_ACCOUNT,
} from "../src/state/pendingBrainstormTimerChange";

const KEY = "brainstormSessionTimer:pendingAccountChange";
const IDLE = createBrainstormSessionTimer(300);
const RUNNING: BrainstormSessionTimerState = { ...IDLE, status: "running", endsAt: 5_000 };
const PAUSED: BrainstormSessionTimerState = { ...IDLE, status: "paused", remainingSecondsWhenPaused: 42 };

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("pendingBrainstormTimerChange", () => {
  it("lists every timer the account may hold while earlier changes go unconfirmed", () => {
    notePendingTimerChange("alex", RUNNING, IDLE, "");
    notePendingTimerChange("alex", PAUSED, RUNNING, "");
    expect(getPendingTimerChange("alex")).toEqual({
      timer: PAUSED,
      bases: ["", timerFingerprint(IDLE), timerFingerprint(RUNNING)],
    });
  });

  it("records no bases for an account that was never read", () => {
    notePendingTimerChange("alex", RUNNING, IDLE, undefined);
    notePendingTimerChange("alex", PAUSED, RUNNING, timerFingerprint(IDLE));
    expect(getPendingTimerChange("alex")).toEqual({ timer: PAUSED });
  });

  it("confirms only the change that was sent, and removes the key with the last one", () => {
    notePendingTimerChange("alex", PAUSED, RUNNING, "");
    confirmPendingTimerChange("alex", RUNNING);
    confirmPendingTimerChange("sam", PAUSED);
    expect(getPendingTimerChange("alex")?.timer).toEqual(PAUSED);
    confirmPendingTimerChange("alex", PAUSED);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("files a change made before the account was known, or forgets it", () => {
    notePendingTimerChange(UNKNOWN_ACCOUNT, RUNNING, IDLE, undefined);
    claimUnknownPendingTimerChange(UNKNOWN_ACCOUNT);
    claimUnknownPendingTimerChange("alex");
    expect(getPendingTimerChange("alex")).toEqual({ timer: RUNNING });
    expect(getPendingTimerChange(UNKNOWN_ACCOUNT)).toBeUndefined();

    notePendingTimerChange(UNKNOWN_ACCOUNT, PAUSED, IDLE, undefined);
    forgetUnknownPendingTimerChange();
    claimUnknownPendingTimerChange("alex");
    expect(getPendingTimerChange("alex")).toEqual({ timer: RUNNING });
  });

  it("tells an unsent change from one that landed or was overtaken", () => {
    const change = { timer: RUNNING, bases: [timerFingerprint(IDLE)] };
    expect(isPendingTimerChangeUnsent(change, timerFingerprint(IDLE))).toBe(true);
    expect(isPendingTimerChangeUnsent(change, "")).toBe(true);
    expect(isPendingTimerChangeUnsent(change, timerFingerprint(RUNNING))).toBe(false);
    expect(isPendingTimerChangeUnsent(change, timerFingerprint(PAUSED))).toBe(false);
    expect(isPendingTimerChangeUnsent({ timer: RUNNING }, timerFingerprint(PAUSED))).toBe(true);
  });

  it("reads corrupt JSON, wrong shapes and timers the account would refuse as nothing pending", () => {
    for (const stored of ["{", "[]", "null", '{"alex":1}', JSON.stringify({ alex: { timer: { ...IDLE, durationSeconds: -1 } } })]) {
      localStorage.setItem(KEY, stored);
      expect(getPendingTimerChange("alex")).toBeUndefined();
    }
  });

  it("ignores a refused write", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(() => notePendingTimerChange("alex", RUNNING, IDLE, "")).not.toThrow();
    expect(getPendingTimerChange("alex")).toBeUndefined();
  });
});
