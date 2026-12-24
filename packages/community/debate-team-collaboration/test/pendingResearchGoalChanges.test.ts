// @vitest-environment jsdom
/** @fileoverview The markers for research-goal changes the account hasn't confirmed. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  clearPendingResearchGoalChange,
  getPendingResearchGoalChange,
  markPendingResearchGoalChange,
} from "../src/state/pendingResearchGoalChanges";

const KEY = "researchProgressGoals:pendingAccountChanges";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("pendingResearchGoalChanges", () => {
  it("keeps one marker per contributor and removes the key with the last one", () => {
    const mine = markPendingResearchGoalChange("me");
    const theirs = markPendingResearchGoalChange("them");
    expect(getPendingResearchGoalChange("me")).toBe(mine);

    clearPendingResearchGoalChange("me", mine);
    expect(getPendingResearchGoalChange("me")).toBeUndefined();
    expect(getPendingResearchGoalChange("them")).toBe(theirs);

    clearPendingResearchGoalChange("them", theirs);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("keeps a newer change when an older one is confirmed", () => {
    const older = markPendingResearchGoalChange("me");
    const newer = markPendingResearchGoalChange("me");
    expect(newer).not.toBe(older);

    clearPendingResearchGoalChange("me", older);
    expect(getPendingResearchGoalChange("me")).toBe(newer);
  });

  it.each(["{not json", "null", "[]", '"text"', '{"me":5}'])("reads %s as nothing pending", (stored) => {
    localStorage.setItem(KEY, stored);
    expect(getPendingResearchGoalChange("me")).toBeUndefined();
  });

  it("survives a refused write and missing storage", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(markPendingResearchGoalChange("me")).toBeTruthy();

    vi.stubGlobal("localStorage", undefined);
    expect(markPendingResearchGoalChange("me")).toBeTruthy();
    expect(getPendingResearchGoalChange("me")).toBeUndefined();
  });
});
