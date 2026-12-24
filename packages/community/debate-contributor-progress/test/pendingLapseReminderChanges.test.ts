/** @vitest-environment jsdom */
/** @fileoverview Tests for `state/pendingLapseReminderChanges.ts`. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  clearPendingLapseReminderChange,
  getPendingLapseReminderChange,
  setPendingLapseReminderChange,
} from "../src/state/pendingLapseReminderChanges";

const KEY = "streakLapseReminders:pendingAccountChanges";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("pendingLapseReminderChanges", () => {
  it("keeps the latest choice per contributor and removes the key once empty", () => {
    setPendingLapseReminderChange("alice", true);
    setPendingLapseReminderChange("alice", false);
    setPendingLapseReminderChange("bob", true);
    expect(getPendingLapseReminderChange("alice")).toBe(false);
    clearPendingLapseReminderChange("alice", false);
    expect(getPendingLapseReminderChange("alice")).toBeUndefined();
    expect(getPendingLapseReminderChange("bob")).toBe(true);
    clearPendingLapseReminderChange("bob", true);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("doesn't clear a different choice recorded since", () => {
    setPendingLapseReminderChange("alice", true);
    clearPendingLapseReminderChange("alice", false);
    expect(getPendingLapseReminderChange("alice")).toBe(true);
  });

  it("reads malformed storage as nothing pending", () => {
    for (const raw of ["{not json", "[true]", "null", '{"alice":"off"}']) {
      localStorage.setItem(KEY, raw);
      expect(getPendingLapseReminderChange("alice")).toBeUndefined();
    }
  });

  it("doesn't throw when storage refuses the write", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => setPendingLapseReminderChange("alice", true)).not.toThrow();
  });
});
