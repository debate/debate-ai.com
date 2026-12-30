// @vitest-environment jsdom
/**
 * @fileoverview Tournament results and the account stay in step: a result
 * logged or removed while the account loads isn't undone, a removal that
 * failed is sent again, and one made on another device reaches this browser.
 * Runs the real page and stores against a fake account.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import { TournamentResultsPanel } from "../../src/leaderboard/standings/TournamentResultsPanel";
import { createTournamentResultsAccount } from "../../src/state/tournamentResultsAccount";
import { listTournamentResults, saveTournamentResult, type TournamentResultRecord } from "../../src/state/tournamentResults";
import { click, flush, mount, type, type Mounted } from "../helpers/mount";

const result = (id: string, overrides: Partial<TournamentResultRecord> = {}): TournamentResultRecord => ({
  id,
  teamId: `Team ${id}`,
  tournamentName: "Glenbrooks",
  date: "2026-11-21",
  division: "PF",
  bidLevel: 2,
  finish: "quarterfinalist",
  prelimWins: 5,
  prelimLosses: 2,
  ...overrides,
});

/** The account server: who is signed in, what each account holds, and what is broken. */
const server = {
  user: "alex" as string | null,
  accounts: {} as Record<string, Map<string, unknown>>,
  /** Requests by this method answer 503. */
  failing: new Set<string>(),
  /** Held requests by method; each answers once its gate opens. The work is done on arrival for GET, on release otherwise. */
  gates: {} as Record<string, Promise<void> | undefined>,
  /** Leaves `X-Account-Id` out, as when a stored row can't be read. */
  anonymousList: false,
};
const held = (user = "alex") => [...(server.accounts[user] ??= new Map()).keys()];
const put = (records: TournamentResultRecord[], user = "alex") => {
  const account = (server.accounts[user] ??= new Map());
  for (const record of records) account.set(record.id, record);
};

/** Holds requests by `method` until the returned function is called. */
function hold(method: string): () => void {
  let open!: () => void;
  server.gates[method] = new Promise<void>((resolve) => (open = resolve));
  return () => {
    server.gates[method] = undefined;
    open();
  };
}

const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

async function fakeFetch(url: string, init?: RequestInit): Promise<Response> {
  const method = init?.method ?? "GET";
  const user = server.user;
  if (!user) return reply({ error: "Sign in" }, 401);
  const account = (server.accounts[user] ??= new Map());
  if (method === "GET") {
    const failing = server.failing.has("GET");
    const list = [...account.values()];
    await server.gates.GET;
    if (failing) return reply({ error: "down" }, 503);
    return reply(list, 200, server.anonymousList ? {} : { "X-Account-Id": user });
  }
  await server.gates[method];
  if (server.failing.has(method)) return reply({ error: "down" }, 503);
  const id = decodeURIComponent(url.split("/").pop()!);
  if (method === "PUT") account.set(id, (JSON.parse(String(init!.body)) as { record: unknown }).record);
  else account.delete(id);
  return reply({ success: true });
}

const localIds = () => listTournamentResults().map((record) => record.id);
const settle = async () => {
  for (let i = 0; i < 5; i++) await flush(() => new Promise((resolve) => setTimeout(resolve, 0)));
};

let mounted: Mounted | null = null;
async function open(): Promise<HTMLElement> {
  await mounted?.unmount();
  mounted = await mount(<TournamentResultsPanel />);
  await settle();
  return mounted.container;
}
const removeButton = (c: HTMLElement, id: string) => c.querySelector(`button[aria-label="Remove Team ${id} at Glenbrooks"]`)!;
const button = (c: HTMLElement, name: string) => [...c.querySelectorAll("button")].find((b) => b.textContent === name)!;

beforeEach(() => {
  localStorage.clear();
  Object.assign(server, { user: "alex", accounts: {}, failing: new Set(), gates: {}, anonymousList: false });
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
});
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  vi.unstubAllGlobals();
});

describe("while the account is loading", () => {
  it("keeps and uploads a result logged meanwhile", async () => {
    put([result("acct")]);
    const answer = hold("GET");
    const c = await open();
    const fields: Record<string, string> = { Team: "Lex AB", School: "Lexington", Tournament: "Greenhill", Date: "2026-09-20", Division: "PF", Entries: "125", "Schools attending": "16" };
    for (const [label, value] of Object.entries(fields)) {
      const field = [...c.querySelectorAll("form label")].find((l) => l.textContent?.startsWith(label))!;
      await type(field.querySelector("input")!, value);
    }
    await act(async () => {
      c.querySelector('form[aria-label="Log a result"]')!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    const [logged] = localIds();
    expect(logged).toContain("Greenhill");

    answer();
    await settle();
    expect(localIds()).toEqual([logged, "acct"]);
    expect(held().sort()).toEqual([logged, "acct"].sort());
    expect(c.textContent).toContain("Results (2)");
  });

  it("doesn't bring back a result removed meanwhile, and removes it from the account", async () => {
    saveTournamentResult(result("r1"));
    put([result("r1"), result("r2")]);
    const answer = hold("GET");
    const c = await open();
    await click(removeButton(c, "r1"));

    answer();
    await settle();
    expect(localIds()).toEqual(["r2"]);
    expect(held()).toEqual(["r2"]);
  });
});

describe("a removal the account didn't take", () => {
  it("stays removed and is sent again on the next visit", async () => {
    put([result("r1")]);
    const c = await open();
    server.failing.add("DELETE");
    await click(removeButton(c, "r1"));
    await settle();
    expect(c.querySelector('[role="alert"]')!.textContent).toContain("1 tournament result couldn't be removed from your account");
    expect(held()).toEqual(["r1"]);

    server.failing.clear();
    const again = await open();
    expect(localIds()).toEqual([]);
    expect(held()).toEqual([]);
    expect(again.querySelector('[role="alert"]')).toBeNull();
  });

  it("goes through with Try again", async () => {
    put([result("r1")]);
    const c = await open();
    server.failing.add("DELETE");
    await click(removeButton(c, "r1"));
    await settle();
    server.failing.clear();
    await click(button(c, "Try again"));
    await settle();
    expect(held()).toEqual([]);
    expect(c.querySelector('[role="alert"]')).toBeNull();
  });

  it("loads the account first when that is what failed", async () => {
    put([result("r1"), result("r2")]);
    // This browser has synced before; the next visit can't reach the account.
    await open();
    server.failing.add("GET");
    const c = await open();
    expect(c.textContent).toContain("Couldn't reach your account");
    await click(removeButton(c, "r1"));
    await settle();
    expect(held()).toEqual(["r1", "r2"]);

    server.failing.clear();
    await click(button(c, "Try again"));
    await settle();
    expect(held()).toEqual(["r2"]);
    expect(localIds()).toEqual(["r2"]);
    expect(c.textContent).toContain("follow you to every device");
  });

  it("isn't sent to someone else who signs in on this browser", async () => {
    put([result("r1")]);
    const c = await open();
    server.failing.add("DELETE");
    await click(removeButton(c, "r1"));
    await settle();

    server.failing.clear();
    server.user = "sam";
    put([result("r1")], "sam");
    await open();
    expect(held("sam")).toEqual(["r1"]);
    expect(localIds()).toEqual(["r1"]);

    // Back on the first account, the copy Sam's account left here doesn't undo the removal.
    server.user = "alex";
    await open();
    expect(held("alex")).toEqual([]);
    expect(localIds()).toEqual([]);
  });
});

describe("a result removed on another device", () => {
  it("is dropped here instead of being uploaded again", async () => {
    put([result("r1"), result("r2")]);
    await open();
    server.accounts.alex.delete("r1");
    const c = await open();
    expect(localIds()).toEqual(["r2"]);
    expect(held()).toEqual(["r2"]);
    expect(c.textContent).toContain("Results (1)");
  });

  it("covers a result this browser uploaded itself", async () => {
    saveTournamentResult(result("mine"));
    await open();
    expect(held()).toEqual(["mine"]);
    server.accounts.alex.delete("mine");
    await open();
    expect(localIds()).toEqual([]);
    expect(held()).toEqual([]);
  });

  it("isn't assumed for a result whose upload failed", async () => {
    server.failing.add("PUT");
    saveTournamentResult(result("mine"));
    const c = await open();
    expect(c.querySelector('[role="status"]')!.textContent).toContain("1 result from this browser couldn't be saved");
    server.failing.clear();
    await open();
    expect(localIds()).toEqual(["mine"]);
    expect(held()).toEqual(["mine"]);
  });

  it("isn't assumed when the account's list is incomplete or holds a bad copy", async () => {
    put([result("r1"), result("r2")]);
    await open();
    server.accounts.alex.delete("r1");
    server.anonymousList = true;
    await open();
    expect(localIds()).toEqual(["r1", "r2"]);

    server.anonymousList = false;
    server.accounts.alex.set("r2", { id: "r2" });
    await open();
    expect(localIds()).toContain("r2");
  });
});

describe("createTournamentResultsAccount", () => {
  it("undoes an upload that lands after its result was removed", async () => {
    const account = createTournamentResultsAccount();
    await account.load();
    saveTournamentResult(result("r1"));
    const finishUpload = hold("PUT");
    const upload = account.upload([result("r1")]);
    account.remove("r1");
    await settle();
    finishUpload();
    expect(await upload).toBe(0);
    await settle();
    expect(held()).toEqual([]);
    expect(account.deleteFailures.count()).toBe(0);
  });

  it("changes nothing when cancelled before the answer", async () => {
    put([result("r1")]);
    const account = createTournamentResultsAccount();
    const answer = hold("GET");
    const load = account.load();
    account.cancel();
    answer();
    expect(await load).toBeNull();
    expect(localIds()).toEqual([]);
  });

  it("uploads nothing and records no removal when signed out", async () => {
    server.user = null;
    saveTournamentResult(result("r1"));
    const account = createTournamentResultsAccount();
    expect(await account.load()).toEqual({ state: "signed-out" });
    expect(await account.upload([result("r1")])).toBe(0);
    account.remove("r1");
    expect(localStorage.getItem("tournamentResults:pendingAccountDeletes")).toBeNull();
    expect(localIds()).toEqual([]);
  });
});
