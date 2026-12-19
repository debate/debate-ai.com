/**
 * @fileoverview `/api/admin/amplitude/connection`: admin-only debug of which
 * Amplitude env bindings this Worker has and whether a short Dashboard REST
 * probe succeeds. `fetch` is mocked; no key or secret ever reaches a response.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

let email: string | null = null;
const env: Record<string, string | undefined> = {};

vi.mock("@/lib/env", () => ({ getEnv: (key: string) => env[key] }));
vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => ({}),
  getCorpusDBFromContext: async () => ({}), getCloudflareContext: () => undefined }));
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => (email ? { user: { id: email, email, name: email }, session: {} } : null),
}));

const route = await import("@/app/api/admin/amplitude/connection/route");
const lib = await import("@/lib/admin/amplitude-users");

const NOW = new Date("2026-06-15T10:00:00Z");
const call = () => route.GET();
const fetchMock = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  email = "admin@example.com";
  for (const key of Object.keys(env)) delete env[key];
  Object.assign(env, { ADMIN_EMAILS: "admin@example.com" });
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("auth", () => {
  it("refuses signed-out visitors and non-admins before probing Amplitude", async () => {
    email = null;
    expect((await call()).status).toBe(403);
    email = "someone@example.com";
    const res = await call();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Forbidden" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("presence", () => {
  it("reports missing keys, the US default host, and skips the API probe", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body).toMatchObject({
      apiKey: { status: "missing" },
      secretKey: { status: "missing", usingAmplitudeSecretAlias: false },
      host: { configured: false, value: lib.DEFAULT_AMPLITUDE_HOST, region: "us" },
      api: { status: "skipped" },
      workerHint: lib.AMPLITUDE_WORKER_HINT,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(JSON.stringify(body)).not.toMatch(/Basic /);
  });

  it("accepts AMPLITUDE_SECRET as an alias and probes with it", async () => {
    env.AMPLITUDE_API_KEY = "key-123";
    env.AMPLITUDE_SECRET = "alias-secret";
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ data: { xValues: [], series: [] } }), { status: 200 }));
    const body = await (await call()).json();
    expect(body.apiKey.status).toBe("set");
    expect(body.secretKey).toEqual({ status: "set", usingAmplitudeSecretAlias: true });
    expect(body.api.status).toBe("ok");
    expect(JSON.stringify(body)).not.toContain("alias-secret");
    expect(JSON.stringify(body)).not.toContain("key-123");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Basic ${btoa("key-123:alias-secret")}`);
  });

  it("prefers AMPLITUDE_SECRET_KEY over AMPLITUDE_SECRET when both are set", async () => {
    env.AMPLITUDE_API_KEY = "key-123";
    env.AMPLITUDE_SECRET_KEY = "preferred-secret";
    env.AMPLITUDE_SECRET = "alias-secret";
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    const body = await (await call()).json();
    expect(body.secretKey).toEqual({ status: "set", usingAmplitudeSecretAlias: false });
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Basic ${btoa("key-123:preferred-secret")}`);
  });

  it("reports an EU host when AMPLITUDE_API_HOST is set", async () => {
    env.AMPLITUDE_API_HOST = "https://analytics.eu.amplitude.com/";
    const body = await (await call()).json();
    expect(body.host).toEqual({
      configured: true,
      value: "https://analytics.eu.amplitude.com",
      region: "eu",
    });
  });

  it("classifies an unknown host as custom", () => {
    expect(lib.classifyAmplitudeHost("https://example.amplitude.com")).toBe("custom");
  });
});

describe("probe", () => {
  beforeEach(() => {
    Object.assign(env, { AMPLITUDE_API_KEY: "key-123", AMPLITUDE_SECRET_KEY: "secret-456" });
  });

  it("probes /api/2/users with Basic auth and reports ok without leaking credentials", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ data: { xValues: [], series: [] } }), { status: 200 }));
    const res = await call();
    const body = await res.json();
    expect(body.apiKey.status).toBe("set");
    expect(body.secretKey).toEqual({ status: "set", usingAmplitudeSecretAlias: false });
    expect(body.api).toEqual({
      status: "ok",
      httpStatus: 200,
      message: "Dashboard REST API accepted the credentials.",
    });

    const [url, init] = fetchMock.mock.calls[0];
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe("https://amplitude.com/api/2/users");
    expect(parsed.searchParams.get("i")).toBe("1");
    expect(parsed.searchParams.get("m")).toBe("active");
    expect(init.headers.Authorization).toBe(`Basic ${btoa("key-123:secret-456")}`);
    expect(JSON.stringify(body)).not.toMatch(/key-123|secret-456|Basic/);
  });

  it("reports unauthorized on 401 without echoing Amplitude's body", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "bad key-123" }), { status: 401 }));
    const body = await (await call()).json();
    expect(body.api.status).toBe("unauthorized");
    expect(body.api.httpStatus).toBe(401);
    expect(JSON.stringify(body)).not.toContain("key-123");
  });

  it("reports unauthorized on 403", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await (await call()).json()).api.status).toBe("unauthorized");
  });

  it("reports unreachable when fetch throws", async () => {
    fetchMock.mockRejectedValue(new Error("boom with secret-456"));
    const body = await (await call()).json();
    expect(body.api).toEqual({
      status: "unreachable",
      message: "Could not reach Amplitude from this Worker.",
    });
    expect(JSON.stringify(body)).not.toContain("secret-456");
  });

  it("reports a generic error for other Amplitude statuses", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 429 }));
    const body = await (await call()).json();
    expect(body.api).toEqual({
      status: "error",
      httpStatus: 429,
      message: "Amplitude responded with 429.",
    });
  });

  it("uses the configured host for the probe", async () => {
    env.AMPLITUDE_API_HOST = "https://analytics.eu.amplitude.com";
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    await call();
    expect(new URL(fetchMock.mock.calls[0][0]).origin).toBe("https://analytics.eu.amplitude.com");
  });

  it("treats whitespace-only keys as missing", async () => {
    env.AMPLITUDE_API_KEY = "   ";
    env.AMPLITUDE_SECRET_KEY = "\t";
    const body = await (await call()).json();
    expect(body.apiKey.status).toBe("missing");
    expect(body.secretKey.status).toBe("missing");
    expect(body.api.status).toBe("skipped");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
