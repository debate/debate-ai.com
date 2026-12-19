// @vitest-environment jsdom
/**
 * @fileoverview IndexedDB copy of processed ranking datasets: reads validate
 * what was stored, writes and opens fail soft, and stale checks match the
 * Schools table's age rules.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { RankingDataset } from "../src/index";
import {
  CURRENT_SEASON_MAX_AGE_MS,
  PAST_SEASON_MAX_AGE_MS,
  isRankingDataset,
  isRankingDatasetStale,
  rankingDatasetCacheKey,
  readStoredRankingDataset,
  resetRankingDatasetCacheForTests,
  writeStoredRankingDataset,
} from "../src/leaderboard/rankingDatasetCache";

function dataset(id: RankingDataset["id"] = "hspf", seasonYear = 2027): RankingDataset {
  return {
    id,
    label: "HS Forum",
    tournaments: [],
    majors: [],
    seasonYear,
    source: "extinction",
    entries: [{ rank: 1, school: "Harker", name: "Le & Luo", adjustedRating: 90, deviation: 0, matches: 10, rating: 90, hash: "a", affWinRate: 50, negWinRate: 50, affElimWinRate: null, negElimWinRate: null }],
    field: null,
  };
}

type Behavior = "ok" | "open-error" | "open-blocked" | "open-throws" | "read-error" | "read-throws" | "write-abort" | "write-error" | "write-throws";

/** An in-memory stand-in for the one object store the cache uses. */
function installFakeIndexedDb(behavior: Behavior = "ok") {
  const data = new Map<unknown, unknown>();
  const db = {
    objectStoreNames: { contains: () => false },
    createObjectStore: vi.fn(),
    transaction(_store: string, mode: string) {
      if (behavior === "read-throws" && mode === "readonly") throw new Error("tx failed");
      if (behavior === "write-throws" && mode === "readwrite") throw new Error("tx failed");
      const tx: Record<string, (() => void) | undefined | object> = {};
      tx.objectStore = () => ({
        get(key: unknown) {
          const request: { result?: unknown; onsuccess?: () => void; onerror?: () => void } = {};
          queueMicrotask(() => {
            if (behavior === "read-error") request.onerror?.();
            else {
              request.result = data.get(key);
              request.onsuccess?.();
            }
          });
          return request;
        },
        put(value: unknown, key: unknown) {
          data.set(key, value);
          queueMicrotask(() => {
            const t = tx as { oncomplete?: () => void; onerror?: () => void; onabort?: () => void };
            if (behavior === "write-abort") t.onabort?.();
            else if (behavior === "write-error") t.onerror?.();
            else t.oncomplete?.();
          });
        },
      });
      return tx;
    },
  };
  const open = vi.fn(() => {
    if (behavior === "open-throws") throw new Error("denied");
    const request: { result: typeof db; onupgradeneeded?: () => void; onsuccess?: () => void; onerror?: () => void; onblocked?: () => void } = {
      result: db,
    };
    queueMicrotask(() => {
      request.onupgradeneeded?.();
      if (behavior === "open-error") request.onerror?.();
      else if (behavior === "open-blocked") request.onblocked?.();
      else request.onsuccess?.();
    });
    return request;
  });
  Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: { open } });
  return data;
}

beforeEach(() => {
  resetRankingDatasetCacheForTests();
});

afterEach(() => {
  resetRankingDatasetCacheForTests();
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
  delete (globalThis as { indexedDB?: unknown }).indexedDB;
});

describe("rankingDatasetCacheKey / isRankingDataset", () => {
  it("keys by id and season and rejects non-datasets", () => {
    expect(rankingDatasetCacheKey("hspf", 2027)).toBe("hspf|2027");
    expect(isRankingDataset(dataset())).toBe(true);
    expect(isRankingDataset(null)).toBe(false);
    expect(isRankingDataset({ id: "hspf" })).toBe(false);
  });
});

describe("isRankingDatasetStale", () => {
  it("uses a day for the current season and a week for past ones", () => {
    const now = Date.UTC(2026, 11, 17);
    vi.setSystemTime(now);
    // currentRankingSeasonYear in Dec 2026 is 2027.
    expect(isRankingDatasetStale(2027, now - CURRENT_SEASON_MAX_AGE_MS + 1, now)).toBe(false);
    expect(isRankingDatasetStale(2027, now - CURRENT_SEASON_MAX_AGE_MS, now)).toBe(true);
    expect(isRankingDatasetStale(2020, now - PAST_SEASON_MAX_AGE_MS + 1, now)).toBe(false);
    expect(isRankingDatasetStale(2020, now - PAST_SEASON_MAX_AGE_MS, now)).toBe(true);
    vi.useRealTimers();
  });
});

describe("IndexedDB ranking dataset cache", () => {
  it("round-trips a stored dataset", async () => {
    installFakeIndexedDb();
    const stored = { dataset: dataset(), checkedAt: 100 };
    await writeStoredRankingDataset(stored);
    expect(await readStoredRankingDataset("hspf", 2027)).toEqual(stored);
  });

  it("returns null when IndexedDB is missing or open fails", async () => {
    expect(await readStoredRankingDataset("hspf", 2027)).toBeNull();
    installFakeIndexedDb("open-error");
    resetRankingDatasetCacheForTests();
    expect(await readStoredRankingDataset("hspf", 2027)).toBeNull();
    installFakeIndexedDb("open-throws");
    resetRankingDatasetCacheForTests();
    expect(await readStoredRankingDataset("hspf", 2027)).toBeNull();
  });

  it("ignores corrupt stored values and read errors", async () => {
    const data = installFakeIndexedDb();
    data.set("hspf|2027", { dataset: { id: "hspf" }, checkedAt: 1 });
    expect(await readStoredRankingDataset("hspf", 2027)).toBeNull();
    installFakeIndexedDb("read-error");
    resetRankingDatasetCacheForTests();
    expect(await readStoredRankingDataset("hspf", 2027)).toBeNull();
  });

  it("swallows write failures", async () => {
    installFakeIndexedDb("write-error");
    await expect(writeStoredRankingDataset({ dataset: dataset(), checkedAt: 1 })).resolves.toBeUndefined();
    installFakeIndexedDb("write-throws");
    resetRankingDatasetCacheForTests();
    await expect(writeStoredRankingDataset({ dataset: dataset(), checkedAt: 1 })).resolves.toBeUndefined();
  });
});
