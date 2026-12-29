/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  loadAccountPreferences,
  resetAccountPreferencesForTests as reload,
  saveAccountPreferences,
} from "../src/state/accountPreferences";
import { createDefaultCustomTheme, deleteCustomTheme, upsertCustomTheme } from "../src/state/customThemes";

const PENDING_KEY = "accountPreferences:pendingAccountChanges";

/** A stand-in for `/api/settings`: one row per account, and switches to make it fail. */
const server = {
  user: "u1" as string | null,
  rows: {} as Record<string, Record<string, unknown>>,
  /** `lost`: the save lands but its answer doesn't arrive. */
  put: "ok" as "ok" | "lost" | "offline" | number,
  get: "ok" as "ok" | "offline",
  puts: [] as Record<string, unknown>[],
};

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: server.user ? { "X-Account-Id": server.user } : {} });

const fakeFetch = vi.fn(async (_url: string, init?: RequestInit) => {
  const failure = init?.method === "PUT" ? server.put : server.get;
  if (failure === "offline") throw new TypeError("Failed to fetch");
  if (!server.user) return answer(401, { error: "Sign in." });
  const row = (server.rows[server.user] ??= { ...DEFAULTS });
  if (init?.method !== "PUT") return answer(200, row);
  if (typeof failure === "number") return answer(failure, { error: "No." });
  const patch = JSON.parse(String(init.body)) as Record<string, unknown>;
  server.puts.push(patch);
  Object.assign(row, patch);
  if (failure === "lost") throw new TypeError("Failed to fetch");
  return answer(200, row);
});

const DEFAULTS = { debateStyle: 0, fontSize: 14, colorTheme: "nature", themeMode: "light", fontFamily: null };
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const ignore = () => {};

beforeEach(() => {
  localStorage.clear();
  reload();
  Object.assign(server, { user: "u1", rows: {}, put: "ok", get: "ok", puts: [] });
  fakeFetch.mockClear();
  vi.stubGlobal("fetch", fakeFetch);
});

afterEach(() => vi.unstubAllGlobals());

describe("a choice whose save failed", () => {
  it("still shows after a reload, and is sent then", async () => {
    await loadAccountPreferences();
    server.put = 503;
    await expect(saveAccountPreferences({ colorTheme: "cyberpunk", fontFamily: "Inter" })).rejects.toThrow("No.");

    reload();
    server.put = "ok";
    expect(await loadAccountPreferences()).toMatchObject({ colorTheme: "cyberpunk", fontFamily: "Inter", themeMode: "light" });
    await settle();
    expect(server.puts).toEqual([{ colorTheme: "cyberpunk", fontFamily: "Inter" }]);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("is sent when the connection returns, once", async () => {
    await loadAccountPreferences();
    server.put = "offline";
    await saveAccountPreferences({ themeMode: "dark" }).catch(ignore);
    server.put = "ok";
    window.dispatchEvent(new Event("online"));
    await settle();
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(server.puts).toEqual([{ themeMode: "dark" }]);
  });

  it("gives way to a choice made since on another device, setting by setting", async () => {
    await loadAccountPreferences();
    server.put = "offline";
    await saveAccountPreferences({ colorTheme: "cyberpunk", themeMode: "dark" }).catch(ignore);
    server.rows.u1!.colorTheme = "twitter";

    reload();
    server.put = "ok";
    expect(await loadAccountPreferences()).toMatchObject({ colorTheme: "twitter", themeMode: "dark" });
    await settle();
    expect(server.puts).toEqual([{ themeMode: "dark" }]);
  });

  it("isn't mistaken for another device's when an earlier save landed unanswered", async () => {
    await loadAccountPreferences();
    server.put = "lost";
    await saveAccountPreferences({ colorTheme: "cyberpunk" }).catch(ignore);
    server.put = "offline";
    await saveAccountPreferences({ colorTheme: "twitter" }).catch(ignore);
    expect(server.rows.u1!.colorTheme).toBe("cyberpunk");

    reload();
    server.put = "ok";
    expect(await loadAccountPreferences()).toMatchObject({ colorTheme: "twitter" });
  });

  it("is dropped when the account refuses it", async () => {
    await loadAccountPreferences();
    server.put = 400;
    await expect(saveAccountPreferences({ colorTheme: "cyberpunk" })).rejects.toThrow();
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("never goes to another account", async () => {
    await loadAccountPreferences();
    server.put = 401;
    await saveAccountPreferences({ colorTheme: "cyberpunk" }).catch(ignore);

    reload();
    Object.assign(server, { user: "u2", put: "ok" });
    expect(await loadAccountPreferences()).toMatchObject({ colorTheme: "nature" });
    await settle();
    expect(server.puts).toEqual([]);

    reload();
    server.user = "u1";
    expect(await loadAccountPreferences()).toMatchObject({ colorTheme: "cyberpunk" });
  });

  it("is forgotten if it was a custom theme since deleted", async () => {
    const theme = upsertCustomTheme(createDefaultCustomTheme("Mine"));
    await loadAccountPreferences();
    server.put = "offline";
    await saveAccountPreferences({ colorTheme: theme.id }).catch(ignore);
    deleteCustomTheme(theme.id);

    reload();
    server.put = "ok";
    expect(await loadAccountPreferences()).toMatchObject({ colorTheme: "nature" });
    await settle();
    expect(server.puts).toEqual([]);
  });
});

describe("a choice made before the account has answered", () => {
  it("wins over the account's older value and is sent", async () => {
    const loading = loadAccountPreferences();
    const saving = saveAccountPreferences({ colorTheme: "cyberpunk" });
    expect(await loading).toMatchObject({ colorTheme: "cyberpunk" });
    expect(await saving).toMatchObject({ colorTheme: "cyberpunk" });
    expect(server.rows.u1!.colorTheme).toBe("cyberpunk");
  });

  it("isn't undone by a load that began before it was saved", async () => {
    await loadAccountPreferences();
    let release!: (response: Response) => void;
    fakeFetch.mockImplementationOnce(() => new Promise<Response>((resolve) => (release = resolve)));
    const slow = loadAccountPreferences();
    await saveAccountPreferences({ colorTheme: "cyberpunk" });
    release(answer(200, DEFAULTS));
    expect(await slow).toMatchObject({ colorTheme: "cyberpunk" });
  });

  it("is kept when the account can't be read, for the next load", async () => {
    server.get = "offline";
    await loadAccountPreferences().catch(ignore);
    await expect(saveAccountPreferences({ fontSize: 16 })).rejects.toThrow();

    reload();
    server.get = "ok";
    expect(await loadAccountPreferences()).toMatchObject({ fontSize: 16 });
    await settle();
    expect(server.rows.u1!.fontSize).toBe(16);
  });
});

describe("signed out", () => {
  it("sends and records nothing, even for a choice made while finding out", async () => {
    server.user = null;
    const loading = loadAccountPreferences();
    const early = saveAccountPreferences({ colorTheme: "cyberpunk" });
    expect(await loading).toBeNull();
    expect(await early).toBeNull();
    fakeFetch.mockClear();
    expect(await saveAccountPreferences({ colorTheme: "twitter" })).toBeNull();
    expect(fakeFetch).not.toHaveBeenCalled();
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });
});

describe("the stored record", () => {
  it.each(["not json", "[]", '{"u1":3}', '{"u1":{"colorTheme":{"value":"no-such-theme"},"fontSize":{"value":"big"}}}'])(
    "ignores unusable data: %s",
    async (raw) => {
      localStorage.setItem(PENDING_KEY, raw);
      expect(await loadAccountPreferences()).toMatchObject({ colorTheme: "nature", fontSize: 14 });
      await settle();
      expect(server.puts).toEqual([]);
    },
  );
});
