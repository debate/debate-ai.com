/**
 * @fileoverview Debater Level XP when a video is watched past 20%: paid once
 * per video on this device, then a `video_watched` activity event.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  PAID_VIDEO_WATCH_XP_KEY,
  VIDEO_WATCHED_ACTIVITY_KIND,
  hasPaidVideoWatchXp,
  maybeAwardVideoWatchXp,
  resetPaidVideoWatchXp,
} from "../src/state/videoWatchXp";
import { recordWatchProgress, resetWatchHistoryCache } from "../src/state/videoWatchHistory";
import { setToolRecordSyncEnabled } from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror";

function installLocalStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  });
}

beforeEach(() => {
  installLocalStorage();
  const listeners = new Map<string, Set<EventListener>>();
  vi.stubGlobal("window", {
    addEventListener: (type: string, fn: EventListener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: EventListener) => listeners.get(type)?.delete(fn),
    dispatchEvent: (event: Event) => {
      for (const fn of listeners.get(event.type) ?? []) fn(event);
      return true;
    },
  });
  vi.stubGlobal(
    "CustomEvent",
    class CustomEvent<T> extends Event {
      detail: T;
      constructor(type: string, init?: { detail?: T }) {
        super(type);
        this.detail = init?.detail as T;
      }
    },
  );
  resetWatchHistoryCache();
  resetPaidVideoWatchXp();
  setToolRecordSyncEnabled(false);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("maybeAwardVideoWatchXp", () => {
  it("dispatches video_watched once when percent crosses 20%", () => {
    const kinds: string[] = [];
    window.addEventListener("debate-ai:debater-activity", ((e: CustomEvent) => {
      kinds.push(e.detail.kind);
    }) as EventListener);

    expect(maybeAwardVideoWatchXp("vid-1", 19)).toBe(false);
    expect(kinds).toEqual([]);
    expect(maybeAwardVideoWatchXp("vid-1", 20)).toBe(true);
    expect(kinds).toEqual([VIDEO_WATCHED_ACTIVITY_KIND]);
    expect(hasPaidVideoWatchXp("vid-1")).toBe(true);
    expect(maybeAwardVideoWatchXp("vid-1", 80)).toBe(false);
    expect(kinds).toEqual([VIDEO_WATCHED_ACTIVITY_KIND]);
    expect(localStorage.getItem(PAID_VIDEO_WATCH_XP_KEY)).toContain("vid-1");
  });

  it("awards from recordWatchProgress when the entry itself crosses 20%", () => {
    const kinds: string[] = [];
    window.addEventListener("debate-ai:debater-activity", ((e: CustomEvent) => {
      kinds.push(e.detail.kind);
    }) as EventListener);

    recordWatchProgress({ videoId: "abc", positionSeconds: 100, durationSeconds: 1000 });
    expect(kinds).toEqual([]);
    recordWatchProgress({ videoId: "abc", positionSeconds: 200, durationSeconds: 1000, flush: true });
    expect(kinds).toEqual([VIDEO_WATCHED_ACTIVITY_KIND]);
    recordWatchProgress({ videoId: "abc", positionSeconds: 500, durationSeconds: 1000, flush: true });
    expect(kinds).toEqual([VIDEO_WATCHED_ACTIVITY_KIND]);
  });
});
