// @vitest-environment jsdom
/**
 * @fileoverview Scheduled sprint sessions, simulated end to end with mock data.
 *
 * An in-memory `/api/sprint-sessions` server stands in for the Worker routes:
 * it keeps one account's `saved_sprint_sessions` rows, answers `GET` with
 * them, and applies `PUT /:id` (validated, id must match) and `DELETE /:id`
 * the way the routes do (401 signed out). The real panel, hook, state module
 * and fetch client run against it, so a test can play a session: the account
 * merge, scheduling, cancelling, a failed write, a slow merge, and malformed
 * rows on either side.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { isValidSprintSession } from "../src/state/sprintSessions";
import type { SprintSession } from "../src/lib/team-collaboration-mode";
import { button } from "./helpers/dom";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";

const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);

interface ServerCall {
  method: string;
  id: string | null;
  body: unknown;
}

interface MockServer {
  signedIn: boolean;
  /** Sent as `X-Account-Id` with the list; `null` leaves the header out. */
  accountId: string | null;
  /** Rows as stored — may hold malformed data to test the merge's guards. */
  rows: unknown[];
  calls: ServerCall[];
  /** Answer `GET` with this status instead of the rows. */
  failGet: number | null;
  /** Answer `GET` with this body instead of the rows. */
  getBody: unknown;
  /** Answer `PUT` / `DELETE` with this status instead of applying it. */
  failWrite: number | null;
  /** When set, `GET` waits on this promise before answering. */
  holdGet: Promise<void> | null;
}

let server: MockServer;
let view: Mounted | null = null;
let clock = 0;

const session = (id: string, title: string, scheduledDayKey: string, topic = "Tariffs"): SprintSession => ({
  id,
  topic,
  title,
  scheduledDayKey,
  createdAt: 1,
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

async function handle(method: string, id: string | null, body: unknown): Promise<Response> {
  server.calls.push({ method, id, body });
  if (method === "GET") {
    if (server.holdGet) await server.holdGet;
    if (!server.signedIn) return json({ error: "Sign in to view your synced sprint sessions." }, 401);
    if (server.failGet) return json({ error: "busy" }, server.failGet);
    const res = json(server.getBody !== undefined ? server.getBody : server.rows);
    if (server.accountId) res.headers.set("X-Account-Id", server.accountId);
    return res;
  }
  if (!server.signedIn) return json({ error: "Sign in." }, 401);
  if (server.failWrite) return json({ error: "Server error" }, server.failWrite);
  if (method === "PUT") {
    const sent = (body as { session?: unknown } | null)?.session;
    if (!isValidSprintSession(sent) || sent.id !== id) return json({ error: "invalid" }, 400);
    server.rows = server.rows.filter((row) => (row as SprintSession | null)?.id !== id).concat(sent);
    return json({ sessionId: id });
  }
  if (method === "DELETE") {
    server.rows = server.rows.filter((row) => (row as SprintSession | null)?.id !== id);
    return json({ success: true });
  }
  return json({ error: "Method not allowed" }, 405);
}

function installFetch() {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "https://debate.test");
    const match = /^\/api\/sprint-sessions(?:\/(.+))?$/.exec(url.pathname);
    if (!match) return json({ error: "Not found" }, 404);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    return handle(method, match[1] ? decodeURIComponent(match[1]) : null, body);
  }) as typeof fetch;
}

/** Seeds local sessions, then mounts a fresh copy of the panel (and its module-level merge state). */
async function open(local: unknown[] = []) {
  localStorage.setItem("sprintSessions", JSON.stringify(local));
  const { TopicSprintPanel } = await import("../src/panels/TopicSprintPanel");
  view = await mount(
    createElement(TopicSprintPanel, {
      topic: "Tariffs",
      now: NOW,
      quests: [],
      contributions: [],
      assignments: [],
      contributors: [],
      notes: [],
    }),
  );
  await settle();
  return view.container;
}

/** Lets pending fetches, their `.then`s and React's updates run. */
async function settle() {
  for (let i = 0; i < 5; i++) await flush(async () => {});
}

/** Reloads the page: this browser's storage stays, the panel and its module state start over. */
async function reload() {
  await view!.unmount();
  vi.resetModules();
  return open(stored());
}

const titles = () =>
  Array.from(view!.container.querySelectorAll("[data-sprint-session-id]")).map((row) =>
    row.getAttribute("data-sprint-session-id"),
  );
const stored = () => JSON.parse(localStorage.getItem("sprintSessions") ?? "[]") as SprintSession[];
const writes = () => server.calls.filter((call) => call.method !== "GET");
const text = () => view!.container.textContent ?? "";

function field(label: string): HTMLInputElement {
  const found = Array.from(view!.container.querySelectorAll("label")).find(
    (node) => node.querySelector("span")?.textContent === label,
  );
  const input = found?.querySelector("input");
  if (!input) throw new Error(`No field "${label}"`);
  return input;
}

async function schedule(title: string, dayKey: string) {
  await type(field("New session"), title);
  await type(field("Date"), dayKey);
  await click(button(view!.container, "Schedule"));
  await settle();
}

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
  clock = NOW;
  vi.spyOn(Date, "now").mockImplementation(() => ++clock);
  server = {
    signedIn: true,
    accountId: "alex",
    rows: [],
    calls: [],
    failGet: null,
    getBody: undefined,
    failWrite: null,
    holdGet: null,
  };
  installFetch();
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  vi.restoreAllMocks();
});

describe("TopicSprintPanel scheduled sessions — signed out", () => {
  it("keeps sessions on this device and never writes to the account", async () => {
    server.signedIn = false;
    await open();
    expect(text()).toContain("Sign in to sync sessions across your devices.");
    expect(text()).toContain("No upcoming sessions");

    await schedule("Neg prep", "2026-01-20");
    expect(stored().map((s) => s.title)).toEqual(["Neg prep"]);
    expect(titles()).toHaveLength(1);
    expect(text()).toContain("Neg prep");

    await click(button(view!.container, "Cancel"));
    await settle();
    expect(stored()).toEqual([]);
    expect(writes()).toEqual([]);
  });

  it("keeps Schedule disabled until both a title and a date are set", async () => {
    server.signedIn = false;
    await open();
    expect(button(view!.container, "Schedule").disabled).toBe(true);
    await type(field("New session"), "   ");
    await type(field("Date"), "2026-01-20");
    expect(button(view!.container, "Schedule").disabled).toBe(true);
    await type(field("New session"), "Aff blocks");
    expect(button(view!.container, "Schedule").disabled).toBe(false);
  });
});

describe("TopicSprintPanel scheduled sessions — signed in", () => {
  it("adopts account sessions and pushes local-only ones up", async () => {
    server.rows = [session("remote-1", "From laptop", "2026-01-18")];
    await open([session("local-1", "From phone", "2026-01-19")]);

    expect(text()).toContain("Synced to your account.");
    expect(titles()).toEqual(["remote-1", "local-1"]);
    expect(stored().map((s) => s.id).sort()).toEqual(["local-1", "remote-1"]);
    expect(writes()).toEqual([
      { method: "PUT", id: "local-1", body: { session: session("local-1", "From phone", "2026-01-19") } },
    ]);
    expect((server.rows as SprintSession[]).map((s) => s.id).sort()).toEqual(["local-1", "remote-1"]);
  });

  it("syncs a scheduled session, then its cancel", async () => {
    await open();
    await schedule("Neg prep", "2026-01-20");
    const [created] = stored();
    expect(created).toMatchObject({ topic: "Tariffs", title: "Neg prep", scheduledDayKey: "2026-01-20", createdAt: NOW });
    expect(server.rows).toEqual([created]);

    await click(button(view!.container, "Cancel"));
    await settle();
    expect(stored()).toEqual([]);
    expect(server.rows).toEqual([]);
    expect(writes().map((call) => `${call.method} ${call.id}`)).toEqual([`PUT ${created!.id}`, `DELETE ${created!.id}`]);
  });

  it("marks today's session, and lists and removes past ones behind a toggle", async () => {
    server.rows = [session("today", "Today's sprint", "2026-01-15"), session("old", "Last week", "2026-01-08")];
    await open();
    expect(titles()).toEqual(["today"]);
    expect(text()).toContain("Today");

    await click(button(view!.container, "Show past sessions (1)"));
    expect(titles()).toEqual(["today", "old"]);
    await click(button(view!.container, "Remove"));
    await settle();
    expect(titles()).toEqual(["today"]);
    expect(text()).not.toContain("past sessions");
    expect((server.rows as SprintSession[]).map((s) => s.id)).toEqual(["today"]);
  });

  it("keeps a session on this device when the account write fails", async () => {
    await open();
    server.failWrite = 500;
    await schedule("Neg prep", "2026-01-20");
    expect(stored()).toHaveLength(1);
    expect(titles()).toHaveLength(1);
    expect(server.rows).toEqual([]);

    await click(button(view!.container, "Cancel"));
    await settle();
    expect(stored()).toEqual([]);
    expect(writes().map((call) => call.method)).toEqual(["PUT", "DELETE"]);
  });

  it("stays local-only for the page load when the account is busy", async () => {
    server.failGet = 503;
    server.rows = [session("remote-1", "From laptop", "2026-01-18")];
    await open([session("local-1", "From phone", "2026-01-19")]);
    expect(text()).toContain("Sign in to sync sessions across your devices.");
    expect(titles()).toEqual(["local-1"]);

    await schedule("Neg prep", "2026-01-20");
    expect(writes()).toEqual([]);
  });

  it("pushes a session scheduled while the merge is still in flight", async () => {
    let release!: () => void;
    server.holdGet = new Promise<void>((resolve) => (release = resolve));
    await open();
    await schedule("Neg prep", "2026-01-20");
    expect(writes()).toEqual([]);

    await flush(async () => release());
    await settle();
    const [created] = stored();
    expect(server.rows).toEqual([created]);
    expect(text()).toContain("Synced to your account.");
  });

  it("does not bring back a session cancelled while the merge is in flight", async () => {
    server.rows = [session("shared", "Neg prep", "2026-01-20")];
    let release!: () => void;
    server.holdGet = new Promise<void>((resolve) => (release = resolve));
    await open([session("shared", "Neg prep", "2026-01-20")]);
    expect(titles()).toEqual(["shared"]);

    await click(button(view!.container, "Cancel"));
    await settle();
    expect(titles()).toEqual([]);

    await flush(async () => release());
    await settle();
    expect(titles()).toEqual([]);
    expect(stored()).toEqual([]);
    expect(writes()).toEqual([{ method: "DELETE", id: "shared", body: null }]);
    expect(server.rows).toEqual([]);
  });

  it("still merges the good rows when the account returns malformed ones", async () => {
    server.rows = [null, { id: "half" }, { ...session("bad-day", "Bad day", "soon") }, session("remote-1", "From laptop", "2026-01-18")];
    await open([session("local-1", "From phone", "2026-01-19")]);

    expect(text()).toContain("Synced to your account.");
    expect(titles()).toEqual(["remote-1", "local-1"]);
    expect(stored().map((s) => s.id).sort()).toEqual(["local-1", "remote-1"]);
    expect(text()).not.toContain("Invalid Date");
    expect(writes().map((call) => `${call.method} ${call.id}`)).toEqual(["PUT local-1"]);
  });

  it("treats a body that isn't a list as a failed merge", async () => {
    server.getBody = { sessions: [] };
    await open([session("local-1", "From phone", "2026-01-19")]);
    expect(text()).toContain("Sign in to sync sessions across your devices.");
    expect(titles()).toEqual(["local-1"]);
    expect(writes()).toEqual([]);
  });

  it("skips malformed entries on this device instead of blanking the panel", async () => {
    await open([null, "junk", { id: "no-day", topic: "Tariffs", title: "No day" }, session("local-1", "From phone", "2026-01-19")]);
    expect(titles()).toEqual(["local-1"]);
    expect(text()).toContain("From phone");
    expect(writes().map((call) => `${call.method} ${call.id}`)).toEqual(["PUT local-1"]);
  });

  it("refreshes the list when another tab schedules a session", async () => {
    await open();
    localStorage.setItem("sprintSessions", JSON.stringify([session("other-tab", "Other tab", "2026-01-21")]));
    await flush(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "sprintSessions" }));
    });
    expect(titles()).toEqual(["other-tab"]);
  });
});

describe("TopicSprintPanel scheduled sessions — a cancel the account hasn't confirmed", () => {
  const shared = session("shared", "Neg prep", "2026-01-20");
  const PENDING_KEY = "sprintSessions:pendingAccountDeletes";
  const deletes = () => writes().filter((call) => call.method === "DELETE").map((call) => call.id);

  async function cancel() {
    await click(button(view!.container, "Cancel"));
    await settle();
  }

  it("stays cancelled after a reload, and retries until the account confirms", async () => {
    server.rows = [shared];
    await open([shared]);
    server.failWrite = 500;
    await cancel();
    expect(titles()).toEqual([]);
    expect(server.rows).toEqual([shared]);

    // Still failing: not adopted back, still remembered.
    await reload();
    expect(titles()).toEqual([]);
    expect(stored()).toEqual([]);
    expect(JSON.parse(localStorage.getItem(PENDING_KEY)!)).toEqual([{ id: "shared", accountId: "alex" }]);

    server.failWrite = null;
    await reload();
    expect(titles()).toEqual([]);
    expect(server.rows).toEqual([]);
    expect(deletes()).toEqual(["shared", "shared", "shared"]);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("is sent on the next load when the account was busy", async () => {
    server.rows = [shared];
    server.failGet = 503;
    await open([shared]);
    await cancel();
    expect(deletes()).toEqual([]);

    server.failGet = null;
    await reload();
    expect(titles()).toEqual([]);
    expect(deletes()).toEqual(["shared"]);
    expect(server.rows).toEqual([]);
  });

  it("survives an expired login until the next sign-in", async () => {
    server.rows = [shared];
    await open([shared]);
    server.signedIn = false;
    await cancel();
    await reload();
    expect(titles()).toEqual([]);

    server.signedIn = true;
    await reload();
    expect(titles()).toEqual([]);
    expect(server.rows).toEqual([]);
  });

  it("sends one recorded before accounts were, then forgets it", async () => {
    localStorage.setItem(PENDING_KEY, '["gone"]');
    await open();
    expect(deletes()).toEqual(["gone"]);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("isn't recorded once the browser is known to be signed out", async () => {
    server.signedIn = false;
    await open([shared]);
    await cancel();
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });
});

describe("TopicSprintPanel scheduled sessions — the failed-delete notice", () => {
  const first = session("first", "Neg prep", "2026-01-20");
  const second = session("second", "Aff blocks", "2026-01-21");
  const PENDING_KEY = "sprintSessions:pendingAccountDeletes";
  const alert = () => view!.container.querySelector('[role="alert"]')?.textContent ?? null;
  const deletes = () => writes().filter((call) => call.method === "DELETE").map((call) => call.id);

  async function press(label: string) {
    await click(button(view!.container, label));
    await settle();
  }

  beforeEach(() => {
    server.rows = [first, second];
  });

  it("counts failed cancels, comes back when a retry fails, and clears when one works", async () => {
    await open([first, second]);
    expect(alert()).toBeNull();
    server.failWrite = 500;
    await press("Cancel");
    expect(alert()).toContain("1 sprint session couldn't be removed from your account.");
    await press("Cancel");
    expect(text()).toContain("No upcoming sessions");
    expect(alert()).toContain("2 sprint sessions couldn't be removed from your account.");

    await press("Try again");
    expect(alert()).toContain("2 sprint sessions");
    expect(deletes()).toEqual(["first", "second", "first", "second"]);

    server.failWrite = null;
    await press("Try again");
    expect(alert()).toBeNull();
    expect(server.rows).toEqual([]);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("hides on Dismiss but still sends the delete on the next page load", async () => {
    await open([first, second]);
    server.failWrite = 500;
    await press("Cancel");
    await press("Dismiss");
    expect(alert()).toBeNull();
    expect(JSON.parse(localStorage.getItem(PENDING_KEY)!)).toEqual([{ id: "first", accountId: "alex" }]);

    server.failWrite = null;
    await reload();
    expect(alert()).toBeNull();
    expect(server.rows).toEqual([second]);
  });

  it("shows when the page-load merge's own retry fails", async () => {
    localStorage.setItem(PENDING_KEY, '["first"]');
    server.failWrite = 503;
    await open([second]);
    expect(titles()).toEqual(["second"]);
    expect(alert()).toContain("1 sprint session couldn't");
  });

  it("doesn't resend a delete another tab already got through", async () => {
    await open([first, second]);
    server.failWrite = 500;
    await press("Cancel");
    localStorage.removeItem(PENDING_KEY);
    await press("Try again");
    expect(deletes()).toEqual(["first"]);
    expect(alert()).toBeNull();
  });

  it("stays quiet when this browser never synced or the browser is signed out", async () => {
    server.failGet = 503;
    await open([first]);
    await press("Cancel");
    expect(alert()).toBeNull();

    server.failGet = null;
    server.signedIn = false;
    localStorage.clear();
    await view!.unmount();
    vi.resetModules();
    await open([second]);
    await press("Cancel");
    expect(alert()).toBeNull();
    expect(writes()).toEqual([]);
  });
});

describe("TopicSprintPanel scheduled sessions — a cancel while the account can't be loaded", () => {
  const first = session("first", "Neg prep", "2026-01-20");
  const second = session("second", "Aff blocks", "2026-01-21");
  const PENDING_KEY = "sprintSessions:pendingAccountDeletes";
  const alert = () => view!.container.querySelector('[role="alert"]')?.textContent ?? null;
  const gets = () => server.calls.filter((call) => call.method === "GET").length;

  async function press(label: string) {
    await click(button(view!.container, label));
    await settle();
  }

  /** Syncs once so the browser knows its account, then reloads with the account down. */
  async function openWithAccountDown() {
    server.rows = [first];
    await open([first]);
    server.failGet = 503;
    await reload();
    server.calls = [];
  }

  it("says so, and Try again loads the account, sends it and merges", async () => {
    await openWithAccountDown();
    expect(alert()).toBeNull();
    await press("Cancel");
    expect(alert()).toContain("1 sprint session couldn't be removed from your account.");
    expect(server.calls).toEqual([]);

    await press("Try again");
    expect(alert()).toContain("1 sprint session");
    expect(gets()).toBe(1);
    expect(writes()).toEqual([]);

    server.failGet = null;
    server.rows = [first, second];
    await press("Try again");
    expect(alert()).toBeNull();
    expect(server.rows).toEqual([second]);
    expect(titles()).toEqual(["second"]);
    expect(text()).toContain("Synced to your account.");
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("reports a cancel made before the load failed", async () => {
    server.rows = [first];
    await open([first]);
    let release!: () => void;
    server.holdGet = new Promise<void>((resolve) => (release = resolve));
    server.failGet = 503;
    await reload();
    await press("Cancel");
    expect(alert()).toBeNull();
    await flush(async () => release());
    await settle();
    expect(alert()).toContain("1 sprint session");
  });

  it("saves a session scheduled meanwhile once Try again gets through", async () => {
    await openWithAccountDown();
    await press("Cancel");
    await schedule("Case edits", "2026-01-22");
    expect(writes()).toEqual([]);

    server.failGet = null;
    await press("Try again");
    expect(server.rows).toEqual(stored());
    expect(stored().map((s) => s.title)).toEqual(["Case edits"]);
  });

  it("keeps the notice when the login has ended", async () => {
    await openWithAccountDown();
    await press("Cancel");
    server.failGet = null;
    server.signedIn = false;
    await press("Try again");
    expect(alert()).toContain("1 sprint session");

    server.signedIn = true;
    await reload();
    expect(alert()).toBeNull();
    expect(server.rows).toEqual([]);
  });

  it("never deletes from a different account that signed in since", async () => {
    await openWithAccountDown();
    await press("Cancel");
    server.failGet = null;
    server.accountId = "sam";
    await press("Try again");
    expect(writes()).toEqual([]);
    expect(server.rows).toEqual([first]);

    server.accountId = "alex";
    await view!.unmount();
    vi.resetModules();
    await open();
    expect(server.rows).toEqual([]);
  });

  it("hides on Dismiss and still sends it on the next page load", async () => {
    await openWithAccountDown();
    await press("Cancel");
    await press("Dismiss");
    expect(alert()).toBeNull();
    server.failGet = null;
    await reload();
    expect(server.rows).toEqual([]);
  });
});

describe("TopicSprintPanel scheduled sessions — cancelled on another device", () => {
  const shared = session("shared", "Neg prep", "2026-01-20");
  const other = session("other", "Aff blocks", "2026-01-21");
  const puts = () => writes().filter((call) => call.method === "PUT").map((call) => call.id);
  const rowIds = () => (server.rows as SprintSession[]).map((row) => row.id);

  it("drops the session here instead of pushing it back up", async () => {
    server.rows = [shared, other];
    await open([shared, other]);

    server.rows = [other]; // The other device cancels it.
    await reload();
    expect(titles()).toEqual(["other"]);
    expect(stored()).toEqual([other]);
    expect(rowIds()).toEqual(["other"]);
    expect(writes()).toEqual([]);
  });

  it("drops one this browser scheduled, and one its merge pushed", async () => {
    await open([shared]);
    await schedule("Case edits", "2026-01-22");
    expect(rowIds()).toHaveLength(2);

    server.rows = [];
    await reload();
    expect(titles()).toEqual([]);
    expect(server.rows).toEqual([]);
    expect(puts()).toHaveLength(2);
  });

  it("still pushes a session whose save never reached the account", async () => {
    await open();
    server.failWrite = 500;
    await schedule("Neg prep", "2026-01-20");
    server.failWrite = null;
    await reload();
    expect(titles()).toHaveLength(1);
    expect(server.rows).toEqual(stored());
  });

  it("keeps sessions when a different account signs in", async () => {
    server.rows = [shared];
    await open([shared]);

    server.accountId = "sam";
    server.rows = [];
    await reload();
    expect(titles()).toEqual(["shared"]);
    expect(rowIds()).toEqual(["shared"]);
  });

  it("keeps sessions when the answer doesn't name the account", async () => {
    server.rows = [shared];
    await open([shared]);

    server.accountId = null;
    server.rows = [];
    await reload();
    expect(titles()).toEqual(["shared"]);
    expect(rowIds()).toEqual(["shared"]);
  });

  it("keeps sessions when the account can't be read", async () => {
    server.rows = [shared];
    await open([shared]);
    server.failGet = 503;
    await reload();
    expect(titles()).toEqual(["shared"]);
  });

  it("doesn't take a malformed account row for a cancel", async () => {
    server.rows = [shared];
    await open([shared]);
    server.rows = [null, { ...shared, scheduledDayKey: "soon" }];
    await reload();
    expect(titles()).toEqual(["shared"]);
    expect(puts()).toEqual(["shared"]);
  });

  it("keeps a session another tab saved while the account was answering", async () => {
    await open();
    await view!.unmount();
    vi.resetModules();
    let release!: () => void;
    server.holdGet = new Promise<void>((resolve) => (release = resolve));
    server.getBody = []; // Read before the other tab's save landed.
    await open([shared]);
    localStorage.setItem(
      "toolRecordSyncedIds",
      JSON.stringify({ accountId: "alex", collections: { sprintSessions: ["shared"] } }),
    );
    await flush(async () => release());
    await settle();
    expect(titles()).toEqual(["shared"]);
    expect(stored()).toEqual([shared]);
  });
});
