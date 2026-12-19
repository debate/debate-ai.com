/**
 * @vitest-environment jsdom
 *
 * @fileoverview The Topic Starters cache on its real IndexedDB path: the
 * key/value rows round-trip, the version stamp survives a library
 * replacement, and failures degrade to "nothing cached".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { TopicStarterItem } from "../../../src/docs/topic-starters/TopicStarterTree";
import { createFakeIndexedDb, type FakeIndexedDb } from "../../helpers/fake-indexeddb";

const item = (id: number): TopicStarterItem =>
  ({ id, title: `Item ${id}`, content: `c${id}`, format: "html", parentId: null, isFolder: false, tags: "[]" }) as unknown as TopicStarterItem;

let fake: FakeIndexedDb;
let cache: typeof import("../../../src/lib/topic-starters/local-cache");

beforeEach(async () => {
  vi.resetModules();
  fake = createFakeIndexedDb();
  vi.stubGlobal("indexedDB", fake.factory);
  cache = await import("../../../src/lib/topic-starters/local-cache");
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("IndexedDB-backed topic starter cache", () => {
  it("is empty until something is cached", async () => {
    expect(await cache.getCachedItems()).toBeNull();
    expect(await cache.getCachedItem(1)).toBeNull();
    expect(await cache.getCachedVersion()).toBeNull();
  });

  it("upserts rows with a cachedAt stamp and reads them back", async () => {
    await cache.upsertCachedItem(item(1));
    await cache.upsertCachedItem(item(2));
    const one = await cache.getCachedItem(1);
    expect(one).toMatchObject({ id: 1, title: "Item 1" });
    expect(one?.cachedAt).toBeTypeOf("number");
    expect((await cache.getCachedItems())?.map((r) => r.id).sort()).toEqual([1, 2]);
  });

  it("replaces the whole library but keeps the version stamp", async () => {
    await cache.upsertCachedItem(item(1));
    await cache.setCachedVersion("v7");
    await cache.replaceCachedItems([item(2), item(3)]);
    expect((await cache.getCachedItems())?.map((r) => r.id).sort()).toEqual([2, 3]);
    expect(await cache.getCachedItem(1)).toBeNull();
    expect(await cache.getCachedVersion()).toBe("v7");
  });

  it("replaces into an unversioned cache without inventing a version", async () => {
    await cache.replaceCachedItems([item(5)]);
    expect(await cache.getCachedVersion()).toBeNull();
    expect((await cache.getCachedItems())?.map((r) => r.id)).toEqual([5]);
  });

  it("clears every cached starter, and the version with them", async () => {
    await cache.replaceCachedItems([item(1)]);
    await cache.setCachedVersion("v1");
    await cache.clearCachedItems();
    expect(await cache.getCachedItems()).toBeNull();
    expect(await cache.getCachedVersion()).toBeNull();
  });

  it("skips unreadable rows instead of failing the read", async () => {
    await cache.upsertCachedItem(item(1));
    const rows = fake.databases.get("debate-ai-topic-starters")!;
    rows.set("2", { id: "2", value: "{not json", cachedAt: 0 });
    expect((await cache.getCachedItems())?.map((r) => r.id)).toEqual([1]);
    expect(await cache.getCachedItem(2)).toBeNull();
  });

  it("surfaces a failed write to the caller", async () => {
    fake.setFail({ on: "tx", error: new Error("quota") });
    await expect(cache.upsertCachedItem(item(1))).rejects.toThrow("quota");
  });

  it("has no backend where IndexedDB does not exist, so everything reads as empty", async () => {
    vi.unstubAllGlobals();
    vi.stubGlobal("indexedDB", undefined);
    vi.resetModules();
    const bare = await import("../../../src/lib/topic-starters/local-cache");
    await bare.upsertCachedItem(item(1));
    await bare.replaceCachedItems([item(1)]);
    expect(await bare.getCachedItems()).toBeNull();
    expect(await bare.getCachedItem(1)).toBeNull();
    expect(await bare.getCachedVersion()).toBeNull();
  });
});
