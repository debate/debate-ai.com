// @vitest-environment jsdom
/**
 * @fileoverview A "My Team" profile whose save didn't reach the account must
 * survive the next load, without overwriting a newer one from another device
 * or landing in someone else's account.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { getMyTeamProfile, saveMyTeamProfile, type MyTeamProfile } from "../src/state/myTeamProfile";
import {
  loadMyTeamProfile,
  resetMyTeamProfileAccountForTests,
  syncMyTeamProfile,
} from "../src/state/myTeamProfileAccount";

const PENDING_KEY = "myTeamProfile:pendingAccountChange";
const profile = (school: string): MyTeamProfile => ({ school, email1: "a@x.com", email2: "" });
const OLD = profile("Old HS");
const NEW = profile("New HS");
const OTHER = profile("Other Device HS");

/** A stand-in for `/api/settings`: one stored profile per account. */
const server = {
  user: "u1" as string | null,
  stored: {} as Record<string, MyTeamProfile | null>,
  getStatus: 200,
  putStatus: 200,
  /** The save lands but its answer is lost. */
  loseAnswer: false,
  puts: [] as MyTeamProfile[],
};

function reply(status: number, body: unknown) {
  return {
    ok: status < 400,
    status,
    headers: new Headers(server.user ? { "X-Account-Id": server.user } : {}),
    json: async () => body,
  };
}

function pending() {
  return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null");
}

/** Saves the way the dialog does: this browser first, then the account. */
function save(value: MyTeamProfile) {
  saveMyTeamProfile(value);
  return syncMyTeamProfile(value);
}

beforeEach(() => {
  localStorage.clear();
  resetMyTeamProfileAccountForTests();
  Object.assign(server, { user: "u1", stored: { u1: OLD }, getStatus: 200, putStatus: 200, loseAnswer: false, puts: [] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (!server.user) return reply(401, {});
      if (init?.method !== "PUT") {
        return reply(server.getStatus, { myTeamProfile: server.stored[server.user] ?? null });
      }
      const sent = (JSON.parse(String(init.body)) as { myTeamProfile: MyTeamProfile }).myTeamProfile;
      server.puts.push(sent);
      if (server.putStatus < 400) server.stored[server.user] = sent;
      if (server.loseAnswer) throw new TypeError("network error");
      return reply(server.putStatus, {});
    }),
  );
});

afterEach(() => {
  resetMyTeamProfileAccountForTests();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("My Team profile account sync", () => {
  it("saves to the account and keeps nothing pending", async () => {
    await loadMyTeamProfile();
    expect(await save(NEW)).toBe("saved");
    expect(server.stored.u1).toEqual(NEW);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("keeps a profile whose save failed and sends it on the next load", async () => {
    await loadMyTeamProfile();
    server.putStatus = 500;
    expect(await save(NEW)).toBe("unsent");

    resetMyTeamProfileAccountForTests();
    server.putStatus = 200;
    expect(await loadMyTeamProfile()).toEqual(NEW);
    expect(server.stored.u1).toEqual(NEW);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("lets a profile saved on another device since stand", async () => {
    await loadMyTeamProfile();
    server.putStatus = 500;
    await save(NEW);

    server.putStatus = 200;
    server.stored.u1 = OTHER;
    expect(await loadMyTeamProfile()).toEqual(OTHER);
    expect(server.stored.u1).toEqual(OTHER);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("still sends the latest when an earlier save landed without its answer", async () => {
    await loadMyTeamProfile();
    server.loseAnswer = true;
    await save(OTHER);
    server.loseAnswer = false;
    server.putStatus = 500;
    await save(NEW);

    server.putStatus = 200;
    expect(await loadMyTeamProfile()).toEqual(NEW);
    expect(server.stored.u1).toEqual(NEW);
  });

  it("doesn't undo a profile saved while the account is still loading", async () => {
    const loading = loadMyTeamProfile();
    const saving = save(NEW);

    expect(await loading).toEqual(NEW);
    expect(await saving).toBe("saved");
    expect(server.puts).toEqual([NEW]);
  });

  it("reads the account again on a save when the load failed", async () => {
    server.getStatus = 500;
    await loadMyTeamProfile();
    expect(await save(NEW)).toBe("unsent");
    expect(server.puts).toEqual([]);

    server.getStatus = 200;
    expect(await save(NEW)).toBe("saved");
    expect(server.stored.u1).toEqual(NEW);
  });

  it("doesn't send one person's unsaved profile to the next account", async () => {
    await loadMyTeamProfile();
    server.putStatus = 500;
    await save(NEW);

    server.putStatus = 200;
    server.user = "u2";
    server.stored.u2 = OTHER;
    expect(await loadMyTeamProfile()).toEqual(OTHER);
    expect(server.stored.u2).toEqual(OTHER);

    server.user = "u1";
    expect(await loadMyTeamProfile()).toEqual(NEW);
    expect(server.stored.u1).toEqual(NEW);
  });

  it("drops a profile the server refuses", async () => {
    await loadMyTeamProfile();
    server.putStatus = 400;
    expect(await save(NEW)).toBe("refused");
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("sends a kept profile when the browser is back online", async () => {
    await loadMyTeamProfile();
    server.putStatus = 500;
    await save(NEW);

    server.putStatus = 200;
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(server.stored.u1).toEqual(NEW));
  });

  it("keeps a profile saved while signed out for later, and sends nothing", async () => {
    server.user = null;
    const loading = loadMyTeamProfile();
    expect(await save(NEW)).toBe("signed-out");
    await loading;
    expect(await save(OTHER)).toBe("signed-out");
    expect(getMyTeamProfile()).toEqual(OTHER);
    expect(server.puts).toEqual([]);
    expect(pending()).toEqual({ "signed-out": { profile: OTHER, replaces: [null] } });
  });

  describe("saved while signed out", () => {
    beforeEach(async () => {
      server.user = null;
      await loadMyTeamProfile();
      await save(NEW);
      server.user = "u1";
    });

    it("goes to the account that signs in, once", async () => {
      server.stored.u1 = null;
      expect(await loadMyTeamProfile()).toEqual(NEW);
      expect(server.stored.u1).toEqual(NEW);
      expect(pending()).toBeNull();

      server.user = "u2";
      await loadMyTeamProfile();
      expect(server.puts).toEqual([NEW]);
    });

    it("never replaces a profile the account already has", async () => {
      expect(await loadMyTeamProfile()).toEqual(OLD);
      expect(server.puts).toEqual([]);
      expect(pending()).toBeNull();
    });

    it("is kept for that account when its first save fails", async () => {
      server.stored.u1 = null;
      server.putStatus = 500;
      expect(await loadMyTeamProfile()).toEqual(NEW);
      expect(Object.keys(pending())).toEqual(["u1"]);

      server.putStatus = 200;
      await loadMyTeamProfile();
      expect(server.stored.u1).toEqual(NEW);
      expect(pending()).toBeNull();
    });

    it("comes after the account's own unsent profile", async () => {
      server.stored.u1 = null;
      localStorage.setItem(
        PENDING_KEY,
        JSON.stringify({ ...pending(), u1: { profile: OTHER, replaces: [null] } }),
      );
      expect(await loadMyTeamProfile()).toEqual(OTHER);
      expect(server.puts).toEqual([OTHER]);
      expect(pending()).toBeNull();
    });

    it("is taken back by saving an empty one", async () => {
      server.user = null;
      await save({ school: "", email1: "", email2: "" });
      expect(pending()).toBeNull();
    });
  });

  it("refiles a profile saved before the browser turned out to be signed out", async () => {
    server.getStatus = 500;
    await save(NEW);
    expect(Object.keys(pending())).toEqual([""]);

    server.user = null;
    await loadMyTeamProfile();
    expect(pending()).toEqual({ "signed-out": { profile: NEW, replaces: [null] } });
  });

  it("ignores a corrupt pending entry", async () => {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ u1: { profile: { school: 3 } }, u2: null }));
    expect(await loadMyTeamProfile()).toEqual(OLD);
    expect(server.puts).toEqual([]);
  });
});
