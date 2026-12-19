/**
 * @vitest-environment jsdom
 *
 * @fileoverview The My Files cache on its real IndexedDB path (no injected
 * backend): rows round-trip, and every failure degrades to "nothing cached".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { ReasonDocument } from "../../../src/docs/types";
import { createFakeIndexedDb, type FakeIndexedDb } from "../../helpers/fake-indexeddb";

const doc = (id: number): ReasonDocument => ({
  id,
  title: `Doc ${id}`,
  content: `<p>${id}</p>`,
  format: "html",
  parentId: null,
  isFolder: false,
  updatedAt: 0,
});

let fake: FakeIndexedDb;
let cache: typeof import("../../../src/lib/my-files/local-cache");

beforeEach(async () => {
  vi.resetModules();
  fake = createFakeIndexedDb();
  vi.stubGlobal("indexedDB", fake.factory);
  cache = await import("../../../src/lib/my-files/local-cache");
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("IndexedDB-backed my files cache", () => {
  it("stores documents, stamping when they were cached, and reads them back without the stamp", async () => {
    await cache.putCachedDocuments([doc(1), doc(2)]);
    const stored = fake.databases.get("debate-ai-my-files")!.get(1) as { cachedAt: number };
    expect(stored.cachedAt).toBeTypeOf("number");
    expect(await cache.getCachedDocument(1)).toEqual(doc(1));
    expect(await cache.getCachedDocument(99)).toBeNull();
    expect((await cache.getCachedDocuments()).map((d) => d.id).sort()).toEqual([1, 2]);
  });

  it("overwrites a changed row, removes some, and clears the rest", async () => {
    await cache.putCachedDocuments([doc(1), doc(2), doc(3)]);
    await cache.putCachedDocuments([{ ...doc(1), title: "Renamed" }]);
    expect((await cache.getCachedDocument(1))?.title).toBe("Renamed");
    await cache.removeCachedDocuments([1, 2]);
    expect((await cache.getCachedDocuments()).map((d) => d.id)).toEqual([3]);
    await cache.clearCachedDocuments();
    expect(await cache.getCachedDocuments()).toEqual([]);
  });

  it("does nothing for empty writes", async () => {
    await cache.putCachedDocuments([]);
    await cache.removeCachedDocuments([]);
    expect(fake.databases.size).toBe(0);
  });

  it("reads as empty and writes silently when the database cannot be opened", async () => {
    fake.setFail({ on: "open", error: new Error("blocked") });
    expect(await cache.getCachedDocuments()).toEqual([]);
    expect(await cache.getCachedDocument(1)).toBeNull();
    await expect(cache.putCachedDocuments([doc(1)])).resolves.toBeUndefined();
    await expect(cache.removeCachedDocuments([1])).resolves.toBeUndefined();
    await expect(cache.clearCachedDocuments()).resolves.toBeUndefined();
  });

  it("degrades the same way when a transaction fails", async () => {
    await cache.putCachedDocuments([doc(1)]);
    fake.setFail({ on: "tx", error: new Error("quota") });
    expect(await cache.getCachedDocuments()).toEqual([]);
    expect(await cache.getCachedDocument(1)).toBeNull();
    await expect(cache.putCachedDocuments([doc(2)])).resolves.toBeUndefined();
  });

  it("caches nothing at all where IndexedDB does not exist", async () => {
    vi.unstubAllGlobals();
    vi.stubGlobal("indexedDB", undefined);
    vi.resetModules();
    const bare = await import("../../../src/lib/my-files/local-cache");
    await bare.putCachedDocuments([doc(1)]);
    expect(await bare.getCachedDocuments()).toEqual([]);
    expect(await bare.getCachedDocument(1)).toBeNull();
  });
});
