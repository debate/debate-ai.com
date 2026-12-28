// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createBlankRound, updateItemText } from "../src/model";
import {
  DEFAULT_PROGRESS,
  STORAGE_KEY_PROGRESS,
  STORAGE_KEY_REVISION,
  STORAGE_KEY_ROUND,
  STORAGE_KEY_UNREADABLE_BACKUP,
  loadProgress,
  loadRoundFromStorage,
  saveProgressToStorage,
  saveRoundToStorage,
} from "../src/storage";

describe("flow2 localStorage persistence", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("saves and restores round data with incrementing revisions", () => {
    let round = createBlankRound();
    round = updateItemText(
      round,
      "Pro",
      round.pro_rows[0]!.id,
      0,
      round.pro_rows[0]!.cells[0]!.items[0]!.id,
      "Contention 1",
    );

    const saved = saveRoundToStorage(round, 0);
    expect(saved.ok).toBe(true);
    expect(saved.conflict).toBeFalsy();
    expect(saved.revision).toBe(1);

    const loaded = loadRoundFromStorage();
    expect(loaded.warning).toBeNull();
    expect(loaded.revision).toBe(1);
    expect(loaded.round.pro_rows[0]!.cells[0]!.items[0]!.text).toBe("Contention 1");
  });

  it("detects multi-tab revision conflicts without clobbering newer tab saves", () => {
    const round = createBlankRound();
    saveRoundToStorage(round, 0); // rev 1
    // Simulate another tab saving rev 2
    window.localStorage.setItem(STORAGE_KEY_REVISION, "2");

    const attempt = saveRoundToStorage(round, 1);
    expect(attempt.conflict).toBe(true);
    expect(attempt.ok).toBe(false);
    expect(attempt.revision).toBe(2);

    // Force overwrite succeeds and advances revision to 3
    const forced = saveRoundToStorage(round, 1, true);
    expect(forced.ok).toBe(true);
    expect(forced.revision).toBe(3);
  });

  it("backs up corrupted JSON saves and returns a clean blank round", () => {
    window.localStorage.setItem(STORAGE_KEY_ROUND, "{not valid json!!!");

    const loaded = loadRoundFromStorage();
    expect(loaded.warning).toBe("unreadable-backed-up");
    expect(window.localStorage.getItem(STORAGE_KEY_UNREADABLE_BACKUP)).toBe("{not valid json!!!");
    expect(loaded.round.pro_rows).toHaveLength(2);
  });

  it("persists and clamps judge progress (step, tab, focus_mode, clocks)", () => {
    saveProgressToStorage({
      ...DEFAULT_PROGRESS,
      step: 4,
      tab: "Both",
      focus_mode: false,
    });
    expect(loadProgress()).toMatchObject({ step: 4, tab: "Both", focus_mode: false });

    window.localStorage.setItem(
      STORAGE_KEY_PROGRESS,
      JSON.stringify({ step: 99, tab: "Invalid", focus_mode: true }),
    );
    expect(loadProgress()).toMatchObject({ step: 10, tab: "Pro", focus_mode: true });
  });
});
