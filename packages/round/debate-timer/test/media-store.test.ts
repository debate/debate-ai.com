// @vitest-environment jsdom
/**
 * @fileoverview The IndexedDB media store and its localStorage-backed clip
 * index and recording preferences: round trips, replacing a participant's
 * clip, and every degraded path (no IndexedDB, failing requests, blocked or
 * corrupt localStorage) resolving quietly instead of throwing.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createFakeIndexedDb, type FakeIndexedDb } from "./helpers/fake-indexeddb";

type Store = typeof import("../src/recorder/media-store");

let fake: FakeIndexedDb;
let store: Store;

async function load(indexedDb: unknown = "fake") {
  vi.resetModules();
  fake = createFakeIndexedDb();
  vi.stubGlobal("indexedDB", indexedDb === "fake" ? fake.factory : indexedDb === "none" ? undefined : indexedDb);
  store = await import("../src/recorder/media-store");
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("media blobs", () => {
  it("stores, reads and deletes a value by key", async () => {
    await load();
    const blob = new Blob(["audio"]);
    await store.putMedia("k", blob);
    expect(await store.getMedia("k")).toBe(blob);
    await store.putMedia("text", "caption data");
    expect(await store.getMedia<string>("text")).toBe("caption data");
    await store.deleteMedia("k");
    expect(await store.getMedia("k")).toBeNull();
  });

  it("builds the keys the recorder looks things up by", async () => {
    await load();
    expect(store.roundAudioKey("r1")).toBe("round-audio:r1");
    expect(store.roundCaptionsKey("r1")).toBe("round-captions:r1");
    expect(store.clipKey("c1")).toBe("clip:c1");
  });

  it("resolves null when a request fails", async () => {
    await load();
    await store.putMedia("k", "v");
    fake.failNext();
    expect(await store.getMedia("k")).toBeNull();
    expect(await store.getMedia("k")).toBe("v");
  });

  it("does nothing without IndexedDB", async () => {
    await load("none");
    expect(await store.putMedia("k", "v")).toBeNull();
    expect(await store.getMedia("k")).toBeNull();
    expect(await store.deleteMedia("k")).toBeNull();
  });

  it("does nothing when opening the database throws or errors", async () => {
    await load({
      open() {
        throw new Error("blocked");
      },
    });
    expect(await store.getMedia("k")).toBeNull();

    await load({
      open() {
        const request: { onerror: (() => void) | null } = { onerror: null };
        setTimeout(() => request.onerror?.(), 0);
        return request;
      },
    });
    expect(await store.putMedia("k", "v")).toBeNull();
  });

  it("does nothing when a transaction can't start", async () => {
    await load({
      open() {
        const request: { result?: unknown; onsuccess: (() => void) | null; onupgradeneeded: (() => void) | null } = {
          onsuccess: null,
          onupgradeneeded: null,
        };
        setTimeout(() => {
          request.result = {
            createObjectStore: () => {},
            transaction() {
              throw new Error("InvalidStateError");
            },
          };
          request.onupgradeneeded?.();
          request.onsuccess?.();
        }, 0);
        return request;
      },
    });
    expect(await store.getMedia("k")).toBeNull();
  });
});

describe("video clips", () => {
  it("saves a clip, indexes it, and announces it", async () => {
    await load();
    const saved = vi.fn();
    window.addEventListener(store.VIDEO_CLIP_SAVED_EVENT, saved);
    const blob = new Blob(["video"]);
    const clip = await store.saveClip("1AC", "You", blob);

    expect(clip).toMatchObject({ speechKey: "1AC", participant: "You" });
    expect(clip.id).toMatch(/^1AC:You:\d+$/);
    expect(await store.getMedia(store.clipKey(clip.id))).toBe(blob);
    expect(store.listClips()).toEqual([clip]);
    expect((saved.mock.calls[0][0] as CustomEvent).detail).toEqual({ speechKey: "1AC" });
    window.removeEventListener(store.VIDEO_CLIP_SAVED_EVENT, saved);
  });

  it("remembers the round a clip was recorded in, when there was one", async () => {
    await load();
    await store.saveClip("1AC", "You", new Blob(["a"]), "7");
    await store.saveClip("1NC", "You", new Blob(["b"]));
    const [inRound, unattached] = store.listClips();
    expect(inRound.roundId).toBe("7");
    expect(unattached).not.toHaveProperty("roundId");
  });

  it("replaces a participant's earlier clip for a speech but keeps everyone else's", async () => {
    await load();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(1000);
    const first = await store.saveClip("1AC", "You", new Blob(["a"]));
    const other = await store.saveClip("1AC", "Partner", new Blob(["b"]));
    const otherSpeech = await store.saveClip("2AC", "You", new Blob(["c"]));
    vi.setSystemTime(2000);
    const second = await store.saveClip("1AC", "You", new Blob(["d"]));
    vi.useRealTimers();

    expect(store.listClips().map((c) => c.id)).toEqual([other.id, otherSpeech.id, second.id]);
    expect(await store.getMedia(store.clipKey(first.id))).toBeNull();
    expect(await store.getMedia(store.clipKey(second.id))).not.toBeNull();
  });

  it("warns, but still returns the clip, when the index can't be written", async () => {
    await load();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const clip = await store.saveClip("1AC", "You", new Blob(["a"]));
    expect(clip.speechKey).toBe("1AC");
    expect(warn).toHaveBeenCalledWith("Could not index the video clip:", expect.any(Error));
  });

  it("lists nothing for a missing, corrupt or non-array index, and drops malformed entries", async () => {
    await load();
    expect(store.listClips()).toEqual([]);
    localStorage.setItem("debate-video-clips", "{corrupt");
    expect(store.listClips()).toEqual([]);
    localStorage.setItem("debate-video-clips", JSON.stringify({ not: "an array" }));
    expect(store.listClips()).toEqual([]);
    const good = { id: "a", speechKey: "1AC", participant: "You", recordedAt: "" };
    localStorage.setItem("debate-video-clips", JSON.stringify([good, null, { id: 1, speechKey: "x" }, { id: "b" }]));
    expect(store.listClips()).toEqual([good]);
  });
});

describe("recording preferences", () => {
  it.each([
    ["video", "readRecordVideo", "writeRecordVideo", "debate-recording-video", "debate-recording-video-changed"],
    ["screen", "readRecordScreen", "writeRecordScreen", "debate-recording-screen", "debate-recording-screen-changed"],
  ] as const)("remembers the %s setting and announces changes", async (_name, read, write, key, event) => {
    await load();
    const changed = vi.fn();
    window.addEventListener(event, changed);

    expect(store[read]()).toBe(false);
    store[write](true);
    expect(localStorage.getItem(key)).toBe("1");
    expect(store[read]()).toBe(true);
    store[write](false);
    expect(localStorage.getItem(key)).toBe("0");
    expect(store[read]()).toBe(false);
    expect(changed).toHaveBeenCalledTimes(2);
    window.removeEventListener(event, changed);
  });

  it.each([["readRecordVideo", "writeRecordVideo"], ["readRecordScreen", "writeRecordScreen"]] as const)(
    "survives blocked storage for %s",
    async (read, write) => {
      await load();
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("blocked");
      });
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("blocked");
      });
      expect(store[read]()).toBe(false);
      expect(() => store[write](true)).not.toThrow();
    },
  );
});
