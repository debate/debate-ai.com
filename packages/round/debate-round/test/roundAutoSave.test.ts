/**
 * @fileoverview `createRoundAutoSaver`: which rounds are saved, and that the
 * shared retry / conflict rules (covered in depth by `flowAutoSave.test.ts`)
 * apply to them.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { AUTO_SAVE_MAX_RETRY_MS, AUTO_SAVE_RETRY_MS } from "../src/state/accountAutoSave";
import { createRoundAutoSaver } from "../src/state/roundAutoSave";
import { SavedRoundRequestError } from "../src/round/saved-rounds-client";
import {
  getRoundAccountStatus,
  getRoundAccountUpdatedAt,
  recordFlowSavedToAccount,
  recordRoundSavedToAccount,
  resetFlowAccountStatus,
} from "../src/state/flowAccountStatus";
import type { Flow, Round } from "../src/types/flow";

function makeRound(overrides: Partial<Round> = {}): Round {
  return {
    id: 1,
    tournamentName: "Glenbrooks",
    roundLevel: "Octafinals",
    debaters: { aff: ["Ann", "Bo"], neg: ["Cy", "Di"] },
    judges: ["Judy"],
    flowIds: [7],
    timestamp: 1,
    status: "active",
    ...overrides,
  };
}

const summary = (updatedAt: string) => ({ clientId: 1, label: "R", updatedAt });
const ok = (updatedAt: string) => ({ conflict: false as const, summary: summary(updatedAt) });
const graded = makeRound({ winner: "aff" });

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

describe("createRoundAutoSaver", () => {
  it("saves an edited account round after the debounce, on top of the version it last confirmed", async () => {
    recordRoundSavedToAccount(makeRound(), "t1");
    const save = vi.fn().mockResolvedValue(ok("t2"));
    const saver = createRoundAutoSaver({ save, delayMs: 1000 });
    saver.schedule([graded]);
    await vi.advanceTimersByTimeAsync(999);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledExactlyOnceWith(graded, { baseUpdatedAt: "t1", requireExisting: true });
    expect(getRoundAccountStatus(graded)).toBe("saved");
    expect(getRoundAccountUpdatedAt(graded)).toBe("t2");
  });

  it.each(["saved", "all"] as const)("never uploads a round that isn't on the account in mode '%s'", async (mode) => {
    // A saved flow with the same id says nothing about the round.
    recordFlowSavedToAccount({ id: 1 } as Flow, "t1");
    const save = vi.fn();
    const saver = createRoundAutoSaver({ save, getMode: () => mode });
    saver.schedule([graded]);
    expect(await saver.flush()).toEqual([]);
    expect(save).not.toHaveBeenCalled();
  });

  it("saves nothing when the round is unchanged, or auto-save is off", async () => {
    recordRoundSavedToAccount(makeRound(), "t1");
    const save = vi.fn();
    const saver = createRoundAutoSaver({ save });
    saver.schedule([makeRound()]);
    expect(await saver.flush()).toEqual([]);
    localStorage.setItem("debate:flow-auto-save", "off");
    saver.schedule([graded]);
    expect(await saver.flush()).toEqual([]);
    expect(save).not.toHaveBeenCalled();
  });

  it("retries a busy server, but not a refusal", async () => {
    recordRoundSavedToAccount(makeRound(), "t1");
    const save = vi
      .fn()
      .mockRejectedValueOnce(new SavedRoundRequestError("busy", 503))
      .mockRejectedValueOnce(new SavedRoundRequestError("too large", 413));
    const saver = createRoundAutoSaver({ save });
    saver.schedule([graded]);
    await saver.flush();
    await vi.advanceTimersByTimeAsync(AUTO_SAVE_RETRY_MS);
    expect(save).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(AUTO_SAVE_MAX_RETRY_MS);
    expect(save).toHaveBeenCalledTimes(2);
    expect(getRoundAccountStatus(graded)).toBe("unsaved");
  });

  it("doesn't put back a round removed on another device", async () => {
    recordRoundSavedToAccount(makeRound(), "t1");
    const save = vi.fn().mockRejectedValue(new SavedRoundRequestError("This round was removed from your account.", 410));
    const saver = createRoundAutoSaver({ save });
    saver.schedule([graded]);
    await saver.flush();
    saver.schedule([makeRound({ winner: "neg" })]);
    await saver.flush();
    expect(save).toHaveBeenCalledTimes(1);
    expect(getRoundAccountStatus(graded)).toBe("removed");
  });

  it("leaves another device's copy alone", async () => {
    recordRoundSavedToAccount(makeRound(), "t1");
    const save = vi.fn().mockResolvedValue({ conflict: true, current: summary("t9") });
    const fetchSaved = vi.fn();
    const saver = createRoundAutoSaver({ save, fetchSaved });
    saver.schedule([graded]);
    await saver.flush();
    await saver.flush();
    expect(save).toHaveBeenCalledTimes(1);
    expect(fetchSaved).not.toHaveBeenCalled();
    expect(getRoundAccountStatus(graded)).toBe("unsaved");
  });

  it("recognizes its own save when only the answer was lost", async () => {
    recordRoundSavedToAccount(makeRound(), "t1");
    const save = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue({ conflict: true, current: summary("t2") });
    const saver = createRoundAutoSaver({ save, fetchSaved: async () => JSON.parse(JSON.stringify(graded)) });
    saver.schedule([graded]);
    await saver.flush();
    expect(await saver.flush()).toEqual([1]);
    expect(getRoundAccountUpdatedAt(graded)).toBe("t2");
  });
});
