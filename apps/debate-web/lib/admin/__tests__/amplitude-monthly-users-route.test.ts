/**
 * @fileoverview `/api/admin/amplitude/monthly-users`: admin-only, maps
 * Amplitude's `/api/2/users` series to chart points, caches per URL for an
 * hour, passes Amplitude's failures through and says so when the keys are
 * not configured. `fetch` is mocked; no key or secret ever reaches a response.
 */

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

let email: string | null = null;
const env: Record<string, string | undefined> = {};

vi.mock("@/lib/env", () => ({ getEnv: (key: string) => env[key] }));
vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => ({}),
  getCorpusDBFromContext: async () => ({}), getCloudflareContext: () => undefined }));
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => (email ? { user: { id: email, email, name: email }, session: {} } : null),
}));

const route = await import("@/app/api/admin/amplitude/monthly-users/route");
const lib = await import("@/lib/admin/amplitude-users");

const NOW = new Date("2026-06-15T10:00:00Z");
const call = (query = "") => route.GET(new NextRequest(`http://localhost/api/admin/amplitude/monthly-users${query}`));
const amplitude = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), init);
const payload = {
  data: { xValues: ["2026-04-16", "2026-05-16"], series: [[120, 150], [1, 2]], seriesMeta: ["Active"] },
};

const fetchMock = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  lib.clearMonthlyUsersCache();
  email = "admin@example.com";
  for (const key of Object.keys(env)) delete env[key];
  Object.assign(env, { ADMIN_EMAILS: "admin@example.com", AMPLITUDE_API_KEY: "key-123", AMPLITUDE_SECRET_KEY: "secret-456" });
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("auth", () => {
  it("refuses signed-out visitors and non-admins before calling Amplitude", async () => {
    email = null;
    expect((await call()).status).toBe(403);
    email = "someone@example.com";
    const res = await call();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Forbidden" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("configuration", () => {
  it.each([["AMPLITUDE_API_KEY"], ["AMPLITUDE_SECRET_KEY"]])("answers 503 amplitude_not_configured without %s", async (missing) => {
    delete env[missing];
    const res = await call();
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("amplitude_not_configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts AMPLITUDE_SECRET when AMPLITUDE_SECRET_KEY is unset", async () => {
    delete env.AMPLITUDE_SECRET_KEY;
    env.AMPLITUDE_SECRET = "alias-secret";
    fetchMock.mockResolvedValue(amplitude(payload));
    const res = await call();
    expect(res.status).toBe(200);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Basic ${btoa("key-123:alias-secret")}`);
  });
});

describe("success", () => {
  it("maps the first series to label/users points and sends Basic auth with daily windows", async () => {
    fetchMock.mockResolvedValue(amplitude(payload));
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      metric: "active",
      points: [
        { label: "2026-04-16", users: 120 },
        { label: "2026-05-16", users: 150 },
      ],
    });

    const [url, init] = fetchMock.mock.calls[0];
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe("https://amplitude.com/api/2/users");
    expect(Object.fromEntries(parsed.searchParams)).toEqual({ start: "20250620", end: "20260615", i: "1", m: "active" });
    expect(init.headers.Authorization).toBe(`Basic ${btoa("key-123:secret-456")}`);
  });

  it("honours metric=new, the months window and an EU host, never leaking the keys", async () => {
    env.AMPLITUDE_API_HOST = "https://analytics.eu.amplitude.com/";
    fetchMock.mockResolvedValue(amplitude(payload));
    const res = await call("?metric=new&months=6");
    const text = JSON.stringify(await res.json());
    expect(text).not.toMatch(/key-123|secret-456|Basic/);
    expect((await call("?metric=new&months=6")).status).toBe(200);

    const parsed = new URL(fetchMock.mock.calls[0][0]);
    expect(parsed.origin).toBe("https://analytics.eu.amplitude.com");
    expect(parsed.searchParams.get("m")).toBe("new");
    expect(parsed.searchParams.get("start")).toBe("20251217");
  });

  it("clamps months to 1..36, defaults unreadable values and treats an unknown metric as active", async () => {
    fetchMock.mockImplementation(async () => amplitude(payload));
    await call("?months=500");
    await call("?months=0");
    await call("?months=abc&metric=bogus");
    const starts = fetchMock.mock.calls.map(([url]) => new URL(url).searchParams.get("start"));
    expect(starts).toEqual(["20230701", "20260516", "20250620"]);
    expect(new URL(fetchMock.mock.calls[2][0]).searchParams.get("m")).toBe("active");
  });

  it("returns no points for an empty series and zeroes missing or non-numeric values", async () => {
    fetchMock.mockResolvedValueOnce(amplitude({ data: { xValues: [], series: [] } }));
    expect(await (await call()).json()).toEqual({ metric: "active", points: [] });

    lib.clearMonthlyUsersCache();
    fetchMock.mockResolvedValueOnce(amplitude({ data: { xValues: ["a", "b"], series: [["x"]] } }));
    expect((await (await call()).json()).points).toEqual([
      { label: "a", users: 0 },
      { label: "b", users: 0 },
    ]);
  });

  it("drops trailing today=0 and yesterday=0 so incomplete days do not plot", async () => {
    fetchMock.mockResolvedValueOnce(
      amplitude({
        data: {
          xValues: ["2026-06-13", "2026-06-14", "2026-06-15"],
          series: [[100, 0, 0]],
        },
      }),
    );
    expect((await (await call()).json()).points).toEqual([
      { label: "2026-06-13", users: 100 },
    ]);
  });

  it("drops only today=0 when yesterday already has users", async () => {
    fetchMock.mockResolvedValueOnce(
      amplitude({
        data: {
          xValues: ["2026-06-13", "2026-06-14", "2026-06-15"],
          series: [[100, 110, 0]],
        },
      }),
    );
    expect((await (await call()).json()).points).toEqual([
      { label: "2026-06-13", users: 100 },
      { label: "2026-06-14", users: 110 },
    ]);
  });

  it("keeps today's point when it already has users, and keeps historical zeros", async () => {
    fetchMock.mockResolvedValueOnce(
      amplitude({
        data: {
          xValues: ["2026-06-13", "2026-06-14", "2026-06-15"],
          series: [[0, 110, 42]],
        },
      }),
    );
    expect((await (await call()).json()).points).toEqual([
      { label: "2026-06-13", users: 0 },
      { label: "2026-06-14", users: 110 },
      { label: "2026-06-15", users: 42 },
    ]);
  });
});

describe("dropIncompleteTodayZero", () => {
  it("strips trailing today and/or yesterday when each is exactly zero", () => {
    const now = new Date("2026-06-15T10:00:00Z");
    expect(lib.TRAILING_NEAR_ZERO_USERS).toBe(0);
    expect(lib.dropIncompleteTodayZero([], now)).toEqual([]);
    expect(
      lib.dropIncompleteTodayZero(
        [
          { label: "2026-06-13", users: 50 },
          { label: "2026-06-14", users: 0 },
          { label: "2026-06-15", users: 0 },
        ],
        now,
      ),
    ).toEqual([{ label: "2026-06-13", users: 50 }]);
    expect(
      lib.dropIncompleteTodayZero(
        [
          { label: "2026-06-14", users: 110 },
          { label: "2026-06-15", users: 0 },
        ],
        now,
      ),
    ).toEqual([{ label: "2026-06-14", users: 110 }]);
    expect(
      lib.dropIncompleteTodayZero([{ label: "2026-06-14", users: 0 }], now),
    ).toEqual([]);
    expect(
      lib.dropIncompleteTodayZero(
        [
          { label: "2026-06-12", users: 0 },
          { label: "2026-06-13", users: 0 },
        ],
        now,
      ),
    ).toEqual([
      { label: "2026-06-12", users: 0 },
      { label: "2026-06-13", users: 0 },
    ]);
  });
});

describe("caching", () => {
  it("serves the same URL from memory for an hour, then refetches", async () => {
    fetchMock.mockImplementation(async () => amplitude(payload));
    await call();
    await call();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date(NOW.getTime() + lib.CACHE_TTL_MS - 1));
    await lib.getMonthlyUsers("active", 12, new Date());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await lib.getMonthlyUsers("active", 12, new Date(NOW.getTime() + lib.CACHE_TTL_MS + 1));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("caches each metric and window separately", async () => {
    fetchMock.mockImplementation(async () => amplitude(payload));
    await call();
    await call("?metric=new");
    await call("?months=24");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not cache failures", async () => {
    fetchMock.mockResolvedValueOnce(amplitude({}, { status: 500 })).mockResolvedValueOnce(amplitude(payload));
    expect((await call()).status).toBe(500);
    expect((await call()).status).toBe(200);
  });

  it("evicts the oldest entry once the cache is full", async () => {
    fetchMock.mockImplementation(async () => amplitude(payload));
    for (let months = 1; months <= 36; months++) await call(`?months=${months}`);
    for (let months = 1; months <= 36; months++) await call(`?months=${months}&metric=new`);
    expect(fetchMock).toHaveBeenCalledTimes(72);
    await call("?months=36&metric=new");
    expect(fetchMock).toHaveBeenCalledTimes(72);
    await call("?months=1");
    expect(fetchMock).toHaveBeenCalledTimes(73);
  });
});

describe("failures", () => {
  it("passes Amplitude's error status through with a message", async () => {
    fetchMock.mockResolvedValue(amplitude({ error: "nope" }, { status: 429 }));
    const res = await call();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "amplitude_error", message: "Amplitude responded with 429." });
  });

  it("answers 502 for a redirect or other non-error non-OK status", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 304 }));
    expect((await call()).status).toBe(502);
  });

  it("answers 502 when Amplitude cannot be reached", async () => {
    fetchMock.mockRejectedValue(new Error("boom with key-123"));
    const res = await call();
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error).toBe("amplitude_unreachable");
    expect(JSON.stringify(body)).not.toContain("key-123");
  });

  it.each([
    ["not json", new Response("<html>")],
    ["no data", amplitude({})],
    ["series not arrays", amplitude({ data: { xValues: ["a"], series: ["x"] } })],
  ])("answers 502 for a malformed body (%s)", async (_name, response) => {
    fetchMock.mockResolvedValue(response);
    const res = await call();
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("amplitude_bad_response");
  });
});
