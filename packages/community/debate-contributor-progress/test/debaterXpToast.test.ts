/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  claimPendingDebaterXpGrants,
  installDebaterXpToastListener,
  setDebaterXpToast,
} from "../src/state/debaterXpToast";
import { DEBATER_LEVEL_STORAGE_KEY, recordDebaterActivity } from "../src/state/debaterLevel";

beforeEach(() => {
  localStorage.clear();
  setDebaterXpToast(null);
});

afterEach(() => {
  setDebaterXpToast(null);
  localStorage.clear();
});

describe("installDebaterXpToastListener", () => {
  it("toasts +XP when an activity is recorded", () => {
    const messages: string[] = [];
    setDebaterXpToast((message) => messages.push(message));
    const stop = installDebaterXpToastListener();
    recordDebaterActivity("video_watched");
    expect(messages.some((m) => m.startsWith("+1 XP"))).toBe(true);
    stop();
  });
});

describe("claimPendingDebaterXpGrants", () => {
  it("claims grants and records wiki_card_synced XP", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          grants: [{ id: "g1", activityKind: "wiki_card_synced", xp: 1, label: "Wiki cards" }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          claimed: [{ id: "g1", activityKind: "wiki_card_synced", xp: 1, label: "Wiki cards" }],
        }),
      });

    const awarded = await claimPendingDebaterXpGrants(fetchImpl as unknown as typeof fetch);
    expect(awarded).toBe(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const raw = localStorage.getItem(DEBATER_LEVEL_STORAGE_KEY);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!).lifetimeCounts.wiki_card_synced).toBe(1);
  });
});
