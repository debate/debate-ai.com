// @vitest-environment jsdom
/**
 * @fileoverview A "My team" pick whose save didn't reach the account must
 * survive the next load, without overwriting a newer one from another device
 * or landing in someone else's account.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  EMPTY_MY_RANKED_TEAMS,
  getMyRankedTeams,
  saveMyRankedTeams,
  type MyRankedTeams,
} from "../src/leaderboard/my-ranked-teams/my-ranked-teams";
import {
  loadMyRankedTeams,
  resetMyRankedTeamsAccountForTests,
  syncMyRankedTeams,
} from "../src/leaderboard/my-ranked-teams/myRankedTeamsAccount";
import { useMyRankedTeams } from "../src/leaderboard/my-ranked-teams/useMyRankedTeams";
import { mount } from "./helpers/mount";

const PENDING_KEY = "myRankedTeams:pendingAccountChange";
const team = (slug: string): MyRankedTeams => ({ role: "debater", partner: "", teams: { hspf: slug } });
const OLD = team("old-hs");
const NEW = team("new-hs");
const OTHER = team("other-device-hs");

/** A stand-in for `/api/settings`: one stored value per account. */
const server = {
  user: "u1" as string | null,
  stored: {} as Record<string, MyRankedTeams | null>,
  getStatus: 200,
  putStatus: 200,
  /** The save lands but its answer is lost. */
  loseAnswer: false,
  puts: [] as MyRankedTeams[],
};

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: server.user ? { "X-Account-Id": server.user } : {} });
}

function pending() {
  return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null");
}

/** Saves the way the settings form does: this browser first, then the account. */
function save(value: MyRankedTeams) {
  saveMyRankedTeams(value);
  return syncMyRankedTeams(value);
}

beforeEach(() => {
  localStorage.clear();
  resetMyRankedTeamsAccountForTests();
  Object.assign(server, { user: "u1", stored: { u1: OLD }, getStatus: 200, putStatus: 200, loseAnswer: false, puts: [] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (!server.user) return reply(401, {});
      if (init?.method !== "PUT") {
        return reply(server.getStatus, { myRankedTeams: server.stored[server.user] ?? null });
      }
      const sent = (JSON.parse(String(init.body)) as { myRankedTeams: MyRankedTeams }).myRankedTeams;
      server.puts.push(sent);
      if (server.putStatus < 400) server.stored[server.user] = sent;
      if (server.loseAnswer) throw new TypeError("network error");
      return reply(server.putStatus, {});
    }),
  );
});

afterEach(() => {
  resetMyRankedTeamsAccountForTests();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("My team account sync", () => {
  it("saves to the account and keeps nothing pending", async () => {
    await loadMyRankedTeams();
    expect(await save(NEW)).toBe("saved");
    expect(server.stored.u1).toEqual(NEW);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("keeps a team whose save failed and sends it on the next page load", async () => {
    await loadMyRankedTeams();
    server.putStatus = 500;
    expect(await save(NEW)).toBe("unsent");

    resetMyRankedTeamsAccountForTests();
    server.putStatus = 200;
    expect(await loadMyRankedTeams()).toEqual(NEW);
    expect(server.stored.u1).toEqual(NEW);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("lets a team saved on another device since stand", async () => {
    await loadMyRankedTeams();
    server.putStatus = 500;
    await save(NEW);

    server.putStatus = 200;
    server.stored.u1 = OTHER;
    expect(await loadMyRankedTeams()).toEqual(OTHER);
    expect(server.stored.u1).toEqual(OTHER);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("still sends the latest when an earlier save landed without its answer", async () => {
    await loadMyRankedTeams();
    server.loseAnswer = true;
    // The server trims the partner, so the comparison has to as well.
    await save({ ...OTHER, partner: "Sam " });
    server.loseAnswer = false;
    server.putStatus = 500;
    await save(NEW);
    server.stored.u1 = { ...OTHER, partner: "Sam" };

    server.putStatus = 200;
    expect(await loadMyRankedTeams()).toEqual(NEW);
    expect(server.stored.u1).toEqual(NEW);
  });

  it("doesn't undo a team saved while the account is still loading", async () => {
    const loading = loadMyRankedTeams();
    const saving = save(NEW);

    expect(await loading).toEqual(NEW);
    expect(await saving).toBe("saved");
    expect(server.puts).toEqual([NEW]);
  });

  it("reads the account again on a save when the load failed", async () => {
    server.getStatus = 503;
    await loadMyRankedTeams();
    expect(await save(NEW)).toBe("unsent");
    expect(server.puts).toEqual([]);

    server.getStatus = 200;
    expect(await save(NEW)).toBe("saved");
    expect(server.stored.u1).toEqual(NEW);
  });

  it("doesn't send one person's unsaved team to the next account", async () => {
    await loadMyRankedTeams();
    server.putStatus = 500;
    await save(NEW);

    server.putStatus = 200;
    server.user = "u2";
    server.stored.u2 = OTHER;
    expect(await loadMyRankedTeams()).toEqual(OTHER);
    expect(server.stored.u2).toEqual(OTHER);

    server.user = "u1";
    expect(await loadMyRankedTeams()).toEqual(NEW);
    expect(server.stored.u1).toEqual(NEW);
  });

  it("drops a team the server refuses", async () => {
    await loadMyRankedTeams();
    server.putStatus = 400;
    expect(await save(NEW)).toBe("refused");
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("sends a kept team when the browser is back online", async () => {
    await loadMyRankedTeams();
    server.putStatus = 500;
    await save(NEW);

    server.putStatus = 200;
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(server.stored.u1).toEqual(NEW));
  });

  it("keeps a team saved while signed out for later, and sends nothing", async () => {
    server.user = null;
    const loading = loadMyRankedTeams();
    expect(await save(NEW)).toBe("signed-out");
    await loading;
    expect(await save(OTHER)).toBe("signed-out");
    expect(getMyRankedTeams()).toEqual(OTHER);
    expect(server.puts).toEqual([]);
    expect(pending()).toEqual({ "signed-out": { value: OTHER, replaces: [null, EMPTY_MY_RANKED_TEAMS] } });
  });

  describe("saved while signed out", () => {
    beforeEach(async () => {
      server.user = null;
      await loadMyRankedTeams();
      await save(NEW);
      // Signing in loads the page again.
      resetMyRankedTeamsAccountForTests();
      server.user = "u1";
    });

    it("goes to the account that signs in, once", async () => {
      server.stored.u1 = null;
      expect(await loadMyRankedTeams()).toEqual(NEW);
      expect(server.stored.u1).toEqual(NEW);
      expect(pending()).toBeNull();

      server.user = "u2";
      await loadMyRankedTeams();
      expect(server.puts).toEqual([NEW]);
    });

    it("goes to an account whose team was cleared", async () => {
      server.stored.u1 = EMPTY_MY_RANKED_TEAMS;
      expect(await loadMyRankedTeams()).toEqual(NEW);
      expect(server.stored.u1).toEqual(NEW);
    });

    it("never replaces a team the account already has", async () => {
      expect(await loadMyRankedTeams()).toEqual(OLD);
      expect(server.puts).toEqual([]);
      expect(pending()).toBeNull();
    });

    it("is kept for that account when its first save fails", async () => {
      server.stored.u1 = null;
      server.putStatus = 500;
      expect(await loadMyRankedTeams()).toEqual(NEW);
      expect(Object.keys(pending())).toEqual(["u1"]);

      server.putStatus = 200;
      await loadMyRankedTeams();
      expect(server.stored.u1).toEqual(NEW);
      expect(pending()).toBeNull();
    });

    it("comes after the account's own unsent team", async () => {
      server.stored.u1 = null;
      localStorage.setItem(PENDING_KEY, JSON.stringify({ ...pending(), u1: { value: OTHER, replaces: [null] } }));
      expect(await loadMyRankedTeams()).toEqual(OTHER);
      expect(server.puts).toEqual([OTHER]);
      expect(pending()).toBeNull();
    });

    it("is taken back by saving an empty one", async () => {
      server.user = null;
      await save(EMPTY_MY_RANKED_TEAMS);
      expect(pending()).toBeNull();
    });
  });

  it("refiles a team saved before the browser turned out to be signed out", async () => {
    server.getStatus = 500;
    await save(NEW);
    expect(Object.keys(pending())).toEqual([""]);

    server.user = null;
    await loadMyRankedTeams();
    expect(pending()).toEqual({ "signed-out": { value: NEW, replaces: [null, EMPTY_MY_RANKED_TEAMS] } });
  });

  it("saves to the account signed in to since the page loaded signed out", async () => {
    server.user = null;
    await loadMyRankedTeams();
    server.user = "u1";
    expect(await save(NEW)).toBe("saved");
    expect(server.stored.u1).toEqual(NEW);
  });

  it("keeps a team saved after the session ended for that account's next sign-in", async () => {
    await loadMyRankedTeams();
    server.user = null;
    expect(await save(NEW)).toBe("signed-out");

    server.user = "u1";
    expect(await loadMyRankedTeams()).toEqual(NEW);
    expect(server.stored.u1).toEqual(NEW);
  });

  it("ignores a corrupt pending entry", async () => {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ u1: { value: { role: 3 } }, u2: null }));
    expect(await loadMyRankedTeams()).toEqual(OLD);
    expect(server.puts).toEqual([]);
  });
});

describe("useMyRankedTeams", () => {
  it("shows the account's team, then the unsent one after a failed save and a reload", async () => {
    let hook!: ReturnType<typeof useMyRankedTeams>;
    function Probe() {
      hook = useMyRankedTeams();
      return null;
    }
    let view = await mount(<Probe />);
    await vi.waitFor(() => expect(hook.value).toEqual(OLD));
    server.putStatus = 500;
    expect(await hook.save(NEW)).toBe("unsent");
    await view.unmount();

    resetMyRankedTeamsAccountForTests();
    view = await mount(<Probe />);
    await loadMyRankedTeams();
    expect(hook.value).toEqual(NEW);
    await view.unmount();
  });
});
