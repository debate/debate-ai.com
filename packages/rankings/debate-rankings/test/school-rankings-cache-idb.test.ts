// @vitest-environment jsdom
/**
 * @fileoverview The Schools table's IndexedDB copy: reads validate what was
 * stored, writes and opens fail soft, and `refreshSchoolRankings` keeps a
 * known copy when the server is unreachable.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { SCHOOL_RANKINGS_SNAPSHOT_VERSION, type SchoolRankingsSnapshot } from "../src/leaderboard/schoolRankingsSnapshot";

const m = vi.hoisted(() => ({ computeSchoolRankingsSnapshot: vi.fn() }));
vi.mock("../src/leaderboard/schoolRankingsSnapshot", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/leaderboard/schoolRankingsSnapshot")>()),
  computeSchoolRankingsSnapshot: m.computeSchoolRankingsSnapshot,
}));

const {
  fetchSchoolRankingsSnapshot,
  readStoredSchoolRankings,
  refreshSchoolRankings,
  resetSchoolRankingsCacheForTests,
  writeStoredSchoolRankings,
} = await import("../src/leaderboard/schoolRankingsCache");

function snapshot(seasonYear: number, hash = "h1"): SchoolRankingsSnapshot {
  return {
    version: SCHOOL_RANKINGS_SNAPSHOT_VERSION,
    seasonYear,
    hash,
    scopes: { all: [] },
    ndt: {},
  } as unknown as SchoolRankingsSnapshot;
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
  vi.stubGlobal("indexedDB", { open });
  return { data, db, open };
}

beforeEach(() => {
  resetSchoolRankingsCacheForTests();
  m.computeSchoolRankingsSnapshot.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("IndexedDB copy", () => {
  it("round-trips a stored season and creates the object store on upgrade", async () => {
    const { db, data } = installFakeIndexedDb();
    const stored = { snapshot: snapshot(2025), checkedAt: 123 };
    await writeStoredSchoolRankings(stored);
    expect(db.createObjectStore).toHaveBeenCalledWith("snapshots");
    expect(data.get(2025)).toBe(stored);
    expect(await readStoredSchoolRankings(2025)).toEqual(stored);
    expect(await readStoredSchoolRankings(2024)).toBeNull();
  });

  it("opens the database once for several calls", async () => {
    const { open } = installFakeIndexedDb();
    await readStoredSchoolRankings(2025);
    await readStoredSchoolRankings(2024);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("ignores a stored value that is not a valid snapshot or has no check time", async () => {
    const { data } = installFakeIndexedDb();
    data.set(2025, { snapshot: { version: -1 }, checkedAt: 1 });
    data.set(2024, { snapshot: snapshot(2024), checkedAt: "yesterday" });
    expect(await readStoredSchoolRankings(2025)).toBeNull();
    expect(await readStoredSchoolRankings(2024)).toBeNull();
  });

  it.each(["open-error", "open-blocked", "open-throws"] as const)("reads null and writes nothing when the open fails (%s)", async (behavior) => {
    installFakeIndexedDb(behavior);
    expect(await readStoredSchoolRankings(2025)).toBeNull();
    await expect(writeStoredSchoolRankings({ snapshot: snapshot(2025), checkedAt: 1 })).resolves.toBeUndefined();
  });

  it("is a no-op without IndexedDB", async () => {
    vi.stubGlobal("indexedDB", undefined);
    expect(await readStoredSchoolRankings(2025)).toBeNull();
    await expect(writeStoredSchoolRankings({ snapshot: snapshot(2025), checkedAt: 1 })).resolves.toBeUndefined();
  });

  it.each(["read-error", "read-throws"] as const)("reads null when the transaction fails (%s)", async (behavior) => {
    installFakeIndexedDb(behavior);
    expect(await readStoredSchoolRankings(2025)).toBeNull();
  });

  it.each(["write-abort", "write-error", "write-throws"] as const)("swallows write failures (%s)", async (behavior) => {
    installFakeIndexedDb(behavior);
    await expect(writeStoredSchoolRankings({ snapshot: snapshot(2025), checkedAt: 1 })).resolves.toBeUndefined();
  });
});

describe("fetchSchoolRankingsSnapshot", () => {
  it("returns null when fetch is unavailable", async () => {
    vi.stubGlobal("fetch", undefined);
    expect(await fetchSchoolRankingsSnapshot(2025)).toBeNull();
  });

  it("sends the season and known hash and returns the snapshot", async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify(snapshot(2025, "new"))));
    vi.stubGlobal("fetch", fetchMock);
    const result = await fetchSchoolRankingsSnapshot(2025, "old");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/school-rankings?season=2025&hash=old");
    expect(result).toMatchObject({ hash: "new" });
  });

  it("reports unchanged, and rejects a wrong season, an invalid body, an error status or a thrown fetch", async () => {
    const respond = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", respond({ unchanged: true, hash: "h" }));
    expect(await fetchSchoolRankingsSnapshot(2025, "h")).toBe("unchanged");
    vi.stubGlobal("fetch", respond(snapshot(2024)));
    expect(await fetchSchoolRankingsSnapshot(2025)).toBeNull();
    vi.stubGlobal("fetch", respond({ nope: 1 }));
    expect(await fetchSchoolRankingsSnapshot(2025)).toBeNull();
    vi.stubGlobal("fetch", respond(null));
    expect(await fetchSchoolRankingsSnapshot(2025)).toBeNull();
    vi.stubGlobal("fetch", respond({}, 500));
    expect(await fetchSchoolRankingsSnapshot(2025)).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        throw new Error("offline");
      }),
    );
    expect(await fetchSchoolRankingsSnapshot(2025)).toBeNull();
  });
});

describe("refreshSchoolRankings", () => {
  it("re-stamps the known copy when the server says it is unchanged", async () => {
    const { data } = installFakeIndexedDb();
    const known = snapshot(2025, "same");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ unchanged: true, hash: "same" }))));
    expect(await refreshSchoolRankings(2025, known)).toBe(known);
    expect((data.get(2025) as { snapshot: unknown }).snapshot).toBe(known);
    expect(m.computeSchoolRankingsSnapshot).not.toHaveBeenCalled();
  });

  it("keeps the known copy when the server cannot answer", async () => {
    const { data } = installFakeIndexedDb();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    const known = snapshot(2025);
    expect(await refreshSchoolRankings(2025, known)).toBe(known);
    expect(data.size).toBe(0);
    expect(m.computeSchoolRankingsSnapshot).not.toHaveBeenCalled();
  });

  it("stores the server's newer snapshot", async () => {
    const { data } = installFakeIndexedDb();
    const fresh = snapshot(2025, "fresh");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(fresh))));
    expect(await refreshSchoolRankings(2025, snapshot(2025, "stale"))).toEqual(fresh);
    expect((data.get(2025) as { snapshot: SchoolRankingsSnapshot }).snapshot.hash).toBe("fresh");
  });

  it("computes in the browser when there is neither a server answer nor a known copy", async () => {
    const { data } = installFakeIndexedDb();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    const computed = snapshot(2025, "local");
    m.computeSchoolRankingsSnapshot.mockResolvedValue(computed);
    expect(await refreshSchoolRankings(2025)).toBe(computed);
    expect((data.get(2025) as { snapshot: unknown }).snapshot).toBe(computed);
  });

  it("computes locally when the server says unchanged but no copy is known", async () => {
    installFakeIndexedDb();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ unchanged: true, hash: "x" }))));
    const computed = snapshot(2025, "local");
    m.computeSchoolRankingsSnapshot.mockResolvedValue(computed);
    expect(await refreshSchoolRankings(2025, null)).toBe(computed);
  });
});
