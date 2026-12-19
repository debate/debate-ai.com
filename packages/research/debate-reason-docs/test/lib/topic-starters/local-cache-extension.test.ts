/** @vitest-environment jsdom */
/**
 * @fileoverview The extension ping behind "is bulk storage available", and the
 * bulk download's handling of a body without an item list.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  configureTopicStarterCache,
  downloadFullTopicStarterLibrary,
  getCachedItems,
  getCachedVersion,
  isExtensionInstalled,
  resetTopicStarterCacheForTests,
} from "../../../src/lib/topic-starters/local-cache";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  resetTopicStarterCacheForTests();
});

describe("isExtensionInstalled", () => {
  it("is false without a chrome runtime", async () => {
    vi.stubGlobal("chrome", undefined);
    await expect(isExtensionInstalled()).resolves.toBe(false);
    vi.stubGlobal("chrome", { runtime: {} });
    await expect(isExtensionInstalled()).resolves.toBe(false);
  });

  it("is true when the extension answers the ping with ok", async () => {
    const sendMessage = vi.fn((_id: string, _message: unknown, callback: (response: unknown) => void) => callback({ ok: true }));
    vi.stubGlobal("chrome", { runtime: { sendMessage } });
    await expect(isExtensionInstalled()).resolves.toBe(true);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage.mock.calls[0][1]).toMatchObject({ op: "ping" });
  });

  it("is false when the extension answers without ok or with nothing", async () => {
    const answer = (response: unknown) =>
      vi.stubGlobal("chrome", { runtime: { sendMessage: (_i: string, _m: unknown, cb: (r: unknown) => void) => cb(response) } });
    answer({ ok: false });
    await expect(isExtensionInstalled()).resolves.toBe(false);
    answer(undefined);
    await expect(isExtensionInstalled()).resolves.toBe(false);
  });

  it("gives up after 1.5s when the extension never answers", async () => {
    vi.stubGlobal("chrome", { runtime: { sendMessage: vi.fn() } });
    const pending = isExtensionInstalled();
    await vi.advanceTimersByTimeAsync(1499);
    let settled = false;
    void pending.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    await expect(pending).resolves.toBe(false);
  });

  it("is false when sending throws", async () => {
    vi.stubGlobal("chrome", {
      runtime: {
        sendMessage: () => {
          throw new Error("Extension context invalidated");
        },
      },
    });
    await expect(isExtensionInstalled()).resolves.toBe(false);
  });
});

describe("downloadFullTopicStarterLibrary", () => {
  function memory() {
    const store = new Map<string, string>();
    return {
      store,
      backend: {
        getAll: async () => Object.fromEntries(store),
        getMany: async (keys: readonly string[]) => Object.fromEntries(keys.map((key) => [key, store.get(key) ?? null])),
        set: async (key: string, value: string) => void store.set(key, value),
        remove: async (key: string) => void store.delete(key),
        clear: async () => void store.clear(),
      },
    };
  }

  it("stores nothing but still stamps the version when the body has no items array", async () => {
    const { backend } = memory();
    configureTopicStarterCache({ primary: backend });
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ items: "nope" }) }) as unknown as Response);
    await downloadFullTopicStarterLibrary({ fetchImpl, version: "v9" });
    expect(fetchImpl).toHaveBeenCalledWith("/api/topic-starters/all");
    expect(await getCachedItems()).toBeNull();
    expect(await getCachedVersion()).toBe("v9");
  });

  it("walks nextAfter pages until the export is exhausted", async () => {
    const { backend } = memory();
    configureTopicStarterCache({ primary: backend });
    const pages = new Map<string, { items: unknown[]; nextAfter: number | null }>([
      ["/api/topic-starters/all", { items: [{ id: 1, title: "A", content: "a", parentId: null, isFolder: false, tags: "[]" }], nextAfter: 1 }],
      [
        "/api/topic-starters/all?after=1",
        { items: [{ id: 2, title: "B", content: "b", parentId: null, isFolder: false, tags: "[]" }], nextAfter: null },
      ],
    ]);
    const requested: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      requested.push(url);
      const body = pages.get(url) ?? { items: [], nextAfter: null };
      return { ok: true, status: 200, json: async () => body } as unknown as Response;
    }) as typeof fetch;
    await downloadFullTopicStarterLibrary({ fetchImpl, version: "v-page" });
    expect(requested).toEqual(["/api/topic-starters/all", "/api/topic-starters/all?after=1"]);
    const cached = await getCachedItems();
    expect(cached?.map((row) => row.id).sort()).toEqual([1, 2]);
    expect(await getCachedVersion()).toBe("v-page");
  });

  it("reports the status of a failed export and leaves the cache untouched", async () => {
    const { backend, store } = memory();
    configureTopicStarterCache({ primary: backend });
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) }) as unknown as Response);
    await expect(downloadFullTopicStarterLibrary({ fetchImpl })).rejects.toThrow("topic starter bulk export failed (503)");
    expect(store.size).toBe(0);
  });
});
