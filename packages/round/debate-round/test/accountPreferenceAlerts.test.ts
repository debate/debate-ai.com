/**
 * @vitest-environment jsdom
 *
 * A theme, mode or font picked in a menu says so when the account didn't get
 * it, and stops saying so once the account has it. Runs the real
 * `accountPreferences` against a stand-in for `/api/settings`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import { alertPreferenceSaveFailure } from "../src/state/accountPreferenceAlerts";
import {
  loadAccountPreferences,
  resetAccountPreferencesForTests,
  saveAccountPreferences,
  type AccountPreferencesPatch,
} from "../src/state/accountPreferences";

const server = { signedIn: true, row: {} as Record<string, unknown>, get: 200, put: 200 };
const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "X-Account-Id": "u1" } });

const fakeFetch = async (_url: string, init?: RequestInit) => {
  const saving = init?.method === "PUT";
  const status = saving ? server.put : server.get;
  if (status === 0) throw new TypeError("Failed to fetch");
  if (!server.signedIn) return answer(401, { error: "Sign in." });
  if (status !== 200) return answer(status, { error: "Unknown font." });
  if (saving) Object.assign(server.row, JSON.parse(String(init!.body)));
  return answer(200, server.row);
};

const pick = (patch: AccountPreferencesPatch) => saveAccountPreferences(patch).catch(alertPreferenceSaveFailure);
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const alertAt = (index: number) =>
  toast.error.mock.calls[index] as [string, { action?: { label: string; onClick: () => void } }];
const tryAgain = async (index = 0) => {
  alertAt(index)[1].action!.onClick();
  await settle();
};

beforeEach(() => {
  localStorage.clear();
  resetAccountPreferencesForTests();
  Object.assign(server, {
    signedIn: true,
    row: { colorTheme: "nature", themeMode: "light", fontFamily: null },
    get: 200,
    put: 200,
  });
  toast.success.mockReset();
  toast.dismiss.mockReset();
  let id = 0;
  toast.error.mockReset().mockImplementation(() => `alert-${++id}`);
  vi.stubGlobal("fetch", fakeFetch);
});

afterEach(() => vi.unstubAllGlobals());

describe("alertPreferenceSaveFailure", () => {
  it("says nothing when the pick is saved", async () => {
    await loadAccountPreferences();
    await pick({ colorTheme: "cyberpunk" });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("says the pick is kept, and Try again sends every one still waiting", async () => {
    await loadAccountPreferences();
    server.put = 503;
    await pick({ colorTheme: "cyberpunk" });
    await pick({ fontFamily: "Inter" });
    expect(alertAt(0)[0]).toContain("kept in this browser and will be sent again");
    // The second failure replaces the first alert.
    expect(toast.dismiss).toHaveBeenCalledWith("alert-1");

    server.put = 200;
    await tryAgain(1);
    expect(server.row).toMatchObject({ colorTheme: "cyberpunk", fontFamily: "Inter" });
    expect(toast.dismiss).toHaveBeenLastCalledWith("alert-2");
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("alerts again when the retry fails too", async () => {
    await loadAccountPreferences();
    server.put = 0;
    await pick({ themeMode: "dark" });
    await tryAgain();
    expect(toast.error).toHaveBeenCalledTimes(2);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("clears once the pick gets there without Try again", async () => {
    await loadAccountPreferences();
    server.put = 0;
    await pick({ themeMode: "dark" });
    server.put = 200;
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(server.row.themeMode).toBe("dark");
    expect(toast.dismiss).toHaveBeenCalledWith("alert-1");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("stays while another pick is still waiting", async () => {
    await loadAccountPreferences();
    server.put = 503;
    await pick({ themeMode: "dark" });
    server.put = 200;
    await pick({ colorTheme: "cyberpunk" });
    expect(toast.dismiss).not.toHaveBeenCalled();
  });

  it("doesn't claim a save when another device has chosen since", async () => {
    await loadAccountPreferences();
    server.put = 503;
    await pick({ colorTheme: "cyberpunk" });
    server.put = 200;
    server.row.colorTheme = "twitter";
    await tryAgain();
    expect(server.row.colorTheme).toBe("twitter");
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.dismiss).toHaveBeenCalledWith("alert-1");
  });

  it("asks for a sign-in when the login has ended, and sends the pick after one", async () => {
    await loadAccountPreferences();
    server.signedIn = false;
    await pick({ colorTheme: "cyberpunk" });
    expect(alertAt(0)[0]).toContain("Sign in again");
    await tryAgain();
    expect(alertAt(1)[0]).toContain("Sign in again");

    server.signedIn = true;
    await tryAgain(1);
    expect(server.row.colorTheme).toBe("cyberpunk");
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("gives the reason, and no Try again, when the account refuses the value", async () => {
    await loadAccountPreferences();
    server.put = 400;
    await pick({ fontFamily: "Inter" });
    expect(alertAt(0)[0]).toBe("Your account didn't accept that appearance choice. Unknown font.");
    expect(alertAt(0)[1].action).toBeUndefined();
  });

  it("stays quiet for a guest, and while no account has answered", async () => {
    server.get = 0;
    await loadAccountPreferences().catch(() => {});
    await pick({ colorTheme: "cyberpunk" });
    server.get = 200;
    server.signedIn = false;
    await loadAccountPreferences();
    await pick({ colorTheme: "twitter" });
    expect(toast.error).not.toHaveBeenCalled();
  });
});
