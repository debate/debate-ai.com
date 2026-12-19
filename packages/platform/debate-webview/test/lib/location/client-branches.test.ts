import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const grab = vi.hoisted(() => vi.fn());
vi.mock("grab-url", () => ({ default: grab }));

import {
  clearCachedVisitorLocation,
  getVisitorLocation,
  readCachedVisitorLocation,
  requestPreciseVisitorLocation,
} from "../../../src/lib/location/client";

const KEY = "visitorLocation:v1";

function installLocalStorage(overrides: Partial<Storage> = {}): Map<string, string> {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    ...overrides,
  });
  return store;
}

const FULL = {
  city: "Austin",
  region: "Texas",
  country: "US",
  latitude: 30.2,
  longitude: -97.7,
  timezone: "America/Chicago",
};

beforeEach(() => {
  grab.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("storage access", () => {
  it("works without any localStorage at all", async () => {
    grab.mockResolvedValueOnce(FULL);
    expect(readCachedVisitorLocation()).toBeNull();
    clearCachedVisitorLocation();
    await expect(getVisitorLocation()).resolves.toEqual(FULL);
  });

  it("treats a storage property that throws on access as unavailable", () => {
    let reads = 0;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        reads += 1;
        if (reads === 1) return {};
        throw new Error("blocked");
      },
    });
    try {
      expect(readCachedVisitorLocation()).toBeNull();
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  it("swallows a throwing removeItem and setItem", async () => {
    installLocalStorage({
      removeItem: () => {
        throw new Error("nope");
      },
      setItem: () => {
        throw new Error("full");
      },
    });
    expect(() => clearCachedVisitorLocation()).not.toThrow();
    grab.mockResolvedValueOnce(FULL);
    await expect(getVisitorLocation()).resolves.toEqual(FULL);
  });

  it("treats a throwing getItem as an empty cache", () => {
    installLocalStorage({
      getItem: () => {
        throw new Error("denied");
      },
    });
    expect(readCachedVisitorLocation()).toBeNull();
  });
});

describe("cached entries", () => {
  it("drops entries missing the expected fields", () => {
    const store = installLocalStorage();
    store.set(KEY, JSON.stringify({ expiresAt: "soon", location: FULL }));
    expect(readCachedVisitorLocation()).toBeNull();
    expect(store.has(KEY)).toBe(false);

    store.set(KEY, JSON.stringify({ expiresAt: Date.now() + 1000 }));
    expect(readCachedVisitorLocation()).toBeNull();
    expect(store.has(KEY)).toBe(false);

    store.set(KEY, "null");
    expect(readCachedVisitorLocation()).toBeNull();
    expect(store.has(KEY)).toBe(false);
  });

  it("drops expired entries and ignores unparsable ones", () => {
    const store = installLocalStorage();
    store.set(KEY, JSON.stringify({ expiresAt: Date.now() - 1, location: FULL }));
    expect(readCachedVisitorLocation()).toBeNull();
    expect(store.has(KEY)).toBe(false);

    store.set(KEY, "{not json");
    expect(readCachedVisitorLocation()).toBeNull();
  });

  it("fills missing fields of a stored location", () => {
    const store = installLocalStorage();
    store.set(
      KEY,
      JSON.stringify({ expiresAt: Date.now() + 10_000, location: { city: "Reno" } }),
    );
    expect(readCachedVisitorLocation()).toMatchObject({ city: "Reno", latitude: null });
  });

  it("reports no location for a remembered failure without re-asking", async () => {
    const store = installLocalStorage();
    grab.mockRejectedValue(new Error("down"));
    await expect(getVisitorLocation()).resolves.toBeNull();
    expect(store.has(KEY)).toBe(true);
    const calls = grab.mock.calls.length;
    await expect(getVisitorLocation()).resolves.toBeNull();
    expect(grab.mock.calls.length).toBe(calls);
    await expect(getVisitorLocation({ refresh: true })).resolves.toBeNull();
    expect(grab.mock.calls.length).toBeGreaterThan(calls);
  });
});

describe("response normalisation", () => {
  it("falls back to the third party when our endpoint reports an error or a junk body", async () => {
    installLocalStorage();
    grab.mockResolvedValueOnce({ error: "no location" });
    grab.mockResolvedValueOnce({
      success: true,
      city: " Oslo ",
      country_code: "NO",
      latitude: "59.9",
      longitude: " ",
      timezone: { id: "Europe/Oslo" },
    });
    await expect(getVisitorLocation()).resolves.toEqual({
      city: "Oslo",
      region: null,
      country: "NO",
      latitude: 59.9,
      longitude: null,
      timezone: "Europe/Oslo",
    });
  });

  it("rejects non-object, null, failed and unusable bodies", async () => {
    installLocalStorage();
    grab.mockResolvedValueOnce("text");
    grab.mockResolvedValueOnce(null);
    await expect(getVisitorLocation()).resolves.toBeNull();

    clearCachedVisitorLocation();
    grab.mockResolvedValueOnce(null);
    grab.mockResolvedValueOnce({ success: false, city: "X" });
    await expect(getVisitorLocation()).resolves.toBeNull();

    clearCachedVisitorLocation();
    grab.mockResolvedValueOnce({ city: "  ", latitude: 500, longitude: "abc", country: 7 });
    grab.mockResolvedValueOnce({ error: true });
    await expect(getVisitorLocation()).resolves.toBeNull();
  });

  it("accepts coordinates without a city and the plain country field", async () => {
    installLocalStorage();
    grab.mockResolvedValueOnce({ country: "FR", latitude: 48.8, longitude: 2.3, timezone: null });
    await expect(getVisitorLocation()).resolves.toMatchObject({
      country: "FR",
      latitude: 48.8,
      timezone: null,
    });
  });

  it("handles the own endpoint throwing and the fallback throwing", async () => {
    installLocalStorage();
    grab.mockRejectedValueOnce(new Error("a"));
    grab.mockRejectedValueOnce(new Error("b"));
    await expect(getVisitorLocation()).resolves.toBeNull();
  });
});

describe("requestPreciseVisitorLocation", () => {
  it("resolves null without a geolocation API", async () => {
    vi.stubGlobal("navigator", {});
    await expect(requestPreciseVisitorLocation()).resolves.toBeNull();
  });

  it("resolves null when navigator itself is missing", async () => {
    vi.stubGlobal("navigator", undefined);
    await expect(requestPreciseVisitorLocation()).resolves.toBeNull();
  });

  it("merges a granted position into the cached coarse location", async () => {
    const store = installLocalStorage();
    store.set(
      KEY,
      JSON.stringify({ expiresAt: Date.now() + 10_000, location: { city: "Reno" } }),
    );
    vi.stubGlobal("navigator", {
      geolocation: {
        getCurrentPosition: (ok: (p: unknown) => void) =>
          ok({ coords: { latitude: 1, longitude: 2 } }),
      },
    });
    await expect(requestPreciseVisitorLocation()).resolves.toMatchObject({
      city: "Reno",
      latitude: 1,
      longitude: 2,
    });
    expect(readCachedVisitorLocation()).toMatchObject({ latitude: 1 });
  });

  it("starts from an empty location when nothing is cached", async () => {
    installLocalStorage();
    vi.stubGlobal("navigator", {
      geolocation: {
        getCurrentPosition: (ok: (p: unknown) => void) =>
          ok({ coords: { latitude: 3, longitude: 4 } }),
      },
    });
    await expect(requestPreciseVisitorLocation()).resolves.toMatchObject({
      city: null,
      latitude: 3,
    });
  });

  it("resolves null when the visitor declines", async () => {
    vi.stubGlobal("navigator", {
      geolocation: {
        getCurrentPosition: (_ok: unknown, fail: () => void) => fail(),
      },
    });
    await expect(requestPreciseVisitorLocation()).resolves.toBeNull();
  });
});
