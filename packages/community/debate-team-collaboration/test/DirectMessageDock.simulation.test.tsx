// @vitest-environment jsdom
/**
 * @fileoverview Direct messages, simulated end to end with mock data.
 *
 * An in-memory `/api/contacts/messages` server stands in for the Worker route:
 * it keeps the D1 `direct_messages` rows between the signed-in user (`me`) and
 * their contacts, answers `GET ?with=` with the newest page and
 * `GET ?with=&after=` with the oldest page after that id (both capped at
 * `DIRECT_MESSAGE_PAGE_SIZE` and listed oldest first), stores `POST { peerId, body }` and applies
 * `PATCH { peerId, action: "read" }` the way the route does (403 for someone
 * who isn't a contact, 401 signed out). The real dock, hook and state module
 * run against it, with fake timers driving the 4s poll, so a test can play a
 * conversation: the peer writes, the user replies, a send fails, the window is
 * minimized, and a slow load races a send.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { DirectMessageDock } from "../src/panels/DirectMessageDock";
import { DIRECT_MESSAGE_PAGE_SIZE, MAX_OPEN_CHAT_WINDOWS, openDirectMessage } from "../src/lib/direct-messages";
import type { DirectMessageEntry } from "../src/state/directMessages";
import { user } from "./helpers/contacts";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";
import { useDirectMessageThread } from "../src/hooks/useDirectMessageThread";

const POLL_MS = 4_000;
const ME = "me";

interface ServerCall {
  method: string;
  url: string;
  body: Record<string, unknown> | null;
}

interface MockServer {
  signedIn: boolean;
  contacts: Set<string>;
  online: Set<string>;
  rows: DirectMessageEntry[];
  calls: ServerCall[];
  /** Answer the next request of this method with this status + error instead of serving it. */
  fail: Partial<Record<"GET" | "POST" | "PATCH", { status: number; error?: string }>>;
  /** When set, the next `GET` waits on this promise before reading the rows. */
  holdGet: Promise<void> | null;
  /** When set, `PATCH` waits on this promise before answering. */
  holdPatch: Promise<void> | null;
}

let server: MockServer;
let nextId = 1;
let view: Mounted | undefined;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/** Writes a row straight into the mock D1 table, as another device or the peer would. */
function addRow(senderId: string, recipientId: string, body: string): DirectMessageEntry {
  const row: DirectMessageEntry = {
    id: nextId++,
    senderId,
    recipientId,
    body,
    createdAt: new Date(Date.now()).toISOString(),
    readAt: null,
  };
  server.rows.push(row);
  return row;
}

function threadWith(peerId: string) {
  return server.rows.filter(
    (r) => (r.senderId === ME && r.recipientId === peerId) || (r.senderId === peerId && r.recipientId === ME),
  );
}

async function handle(method: string, url: string, body: Record<string, unknown> | null): Promise<Response> {
  server.calls.push({ method, url, body });
  const failure = server.fail[method as "GET" | "POST" | "PATCH"];
  if (failure) {
    delete server.fail[method as "GET" | "POST" | "PATCH"];
    return failure.error ? json({ error: failure.error }, failure.status) : new Response("oops", { status: failure.status });
  }
  if (method === "GET") {
    // The D1 read happens when the request arrives; a held request answers
    // later with that snapshot, like a slow response on a real network.
    const held = server.holdGet;
    server.holdGet = null;
    let response: Response;
    if (!server.signedIn) response = json({ error: "Sign in to view messages." }, 401);
    else {
      const params = new URL(url, "http://test").searchParams;
      const peerId = params.get("with") ?? "";
      if (!server.contacts.has(peerId)) response = json({ error: "You can only message your contacts." }, 403);
      else {
        const after = params.get("after");
        const thread = threadWith(peerId)
          .filter((r) => after == null || r.id > Number(after))
          .sort((a, b) => a.id - b.id);
        const page =
          after == null ? thread.slice(-DIRECT_MESSAGE_PAGE_SIZE) : thread.slice(0, DIRECT_MESSAGE_PAGE_SIZE);
        const messages = page.map((r) => ({ ...r }));
        response = json({ peer: user(peerId), online: server.online.has(peerId), messages });
      }
    }
    if (held) await held;
    return response;
  }
  if (!server.signedIn) return json({ error: "Sign in to send messages." }, 401);
  const peerId = String(body?.peerId ?? "");
  if (!server.contacts.has(peerId)) return json({ error: "You can only message your contacts." }, 403);
  if (method === "POST") {
    const row = addRow(ME, peerId, String(body?.body ?? "").trim());
    return json({ message: { ...row } });
  }
  if (method === "PATCH") {
    if (server.holdPatch) await server.holdPatch;
    const now = new Date(Date.now()).toISOString();
    for (const r of server.rows) if (r.senderId === peerId && r.recipientId === ME) r.readAt ??= now;
    return json({ ok: true });
  }
  return json({ error: "Method not allowed" }, 405);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  vi.setSystemTime(Date.UTC(2031, 0, 1));
  nextId = 1;
  server = {
    signedIn: true,
    contacts: new Set(["alice", "bob", "cara", "dev", "eli"]),
    online: new Set(["alice"]),
    rows: [],
    calls: [],
    fail: {},
    holdGet: null,
    holdPatch: null,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) =>
      handle(init?.method ?? "GET", url, init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null),
    ),
  );
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  await view?.unmount();
  view = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
});

async function settle(rounds = 4) {
  for (let i = 0; i < rounds; i++) await flush(async () => {});
}

async function tick(ms = POLL_MS) {
  await flush(async () => {
    vi.advanceTimersByTime(ms);
  });
  await settle();
}

async function dock(props: { enabled?: boolean; meId?: string | null } = {}) {
  view = await mount(createElement(DirectMessageDock, { enabled: true, meId: ME, ...props }));
  return view;
}

async function openChat(peerId: string) {
  await flush(() => openDirectMessage(user(peerId)));
  await settle();
}

function chatWindow(peerId: string): HTMLElement {
  const el = view!.container.querySelector<HTMLElement>(`[data-peer-id="${peerId}"]`);
  if (!el) throw new Error(`No chat window for ${peerId}`);
  return el;
}

function bubbles(peerId: string): { text: string; mine: boolean }[] {
  return Array.from(chatWindow(peerId).querySelectorAll<HTMLElement>("p.whitespace-pre-wrap")).map((p) => ({
    text: p.textContent ?? "",
    mine: p.closest("div.flex")?.className.includes("justify-end") ?? false,
  }));
}

function input(peerId: string) {
  return chatWindow(peerId).querySelector<HTMLInputElement>("input")!;
}

function sendButton(peerId: string) {
  return Array.from(chatWindow(peerId).querySelectorAll("button")).find((b) => b.textContent === "Send")!;
}

async function sendText(peerId: string, text: string) {
  await type(input(peerId), text);
  await click(sendButton(peerId));
  await settle();
}

function callsOf(method: string) {
  return server.calls.filter((c) => c.method === method);
}

describe("direct messages simulation", () => {
  it("loads a conversation, aligns bubbles and marks the peer's messages read", async () => {
    addRow("alice", ME, "Did you cut the warming card?");
    addRow(ME, "alice", "Yes, sending it now");
    addRow("alice", ME, "Thanks!");
    await dock();
    await openChat("alice");

    expect(bubbles("alice")).toEqual([
      { text: "Did you cut the warming card?", mine: false },
      { text: "Yes, sending it now", mine: true },
      { text: "Thanks!", mine: false },
    ]);
    expect(chatWindow("alice").textContent).toContain("Active now");
    expect(callsOf("PATCH")).toHaveLength(1);
    expect(callsOf("PATCH")[0].body).toEqual({ peerId: "alice", action: "read" });
    expect(server.rows.filter((r) => r.senderId === "alice").every((r) => r.readAt)).toBe(true);
  });

  it("shows the empty state for a new conversation and an away peer", async () => {
    await dock();
    await openChat("bob");
    expect(chatWindow("bob").textContent).toContain("Say hello");
    expect(chatWindow("bob").textContent).toContain("Away");
    expect(callsOf("PATCH")).toHaveLength(0);
  });

  it("polls only for messages after the newest one it has", async () => {
    addRow("alice", ME, "first");
    await dock();
    await openChat("alice");
    addRow("alice", ME, "second");

    await tick();
    const lastGet = callsOf("GET").at(-1)!;
    expect(lastGet.url).toContain("with=alice");
    expect(lastGet.url).toContain("after=1");
    expect(bubbles("alice").map((b) => b.text)).toEqual(["first", "second"]);
    expect(server.rows.every((r) => r.readAt)).toBe(true);
  });

  it("opens a thread longer than one page on its newest messages", async () => {
    const total = DIRECT_MESSAGE_PAGE_SIZE + 10;
    for (let i = 1; i <= total; i++) addRow(i % 2 ? "alice" : ME, i % 2 ? ME : "alice", `m${i}`);
    await dock();
    await openChat("alice");

    const texts = bubbles("alice").map((b) => b.text);
    expect(texts).toHaveLength(DIRECT_MESSAGE_PAGE_SIZE);
    expect(texts[0]).toBe("m11");
    expect(texts.at(-1)).toBe(`m${total}`);

    // The next poll asks only for messages after the newest one: nothing to catch up.
    addRow("alice", ME, "fresh");
    await tick();
    expect(callsOf("GET").at(-1)!.url).toContain(`after=${total}`);
    expect(bubbles("alice").map((b) => b.text).at(-1)).toBe("fresh");
  });

  it("sends with the Send button and Enter, clearing the draft", async () => {
    await dock();
    await openChat("alice");

    await sendText("alice", "  see you at round 3  ");
    expect(callsOf("POST")[0].body).toEqual({ peerId: "alice", body: "see you at round 3" });
    expect(input("alice").value).toBe("");

    await type(input("alice"), "bring the flow");
    await flush(() => {
      input("alice").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await settle();

    expect(bubbles("alice")).toEqual([
      { text: "see you at round 3", mine: true },
      { text: "bring the flow", mine: true },
    ]);
    // Polling after a send doesn't duplicate the sent bubbles.
    await tick();
    expect(bubbles("alice")).toHaveLength(2);
  });

  it("doesn't send a blank draft", async () => {
    await dock();
    await openChat("alice");
    await type(input("alice"), "   ");
    expect(sendButton("alice").disabled).toBe(true);
    await flush(() => {
      input("alice").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(callsOf("POST")).toHaveLength(0);
  });

  it("shows the server's error and restores the draft when a send fails", async () => {
    await dock();
    await openChat("alice");
    server.fail.POST = { status: 429, error: "Slow down — too many messages." };

    await sendText("alice", "hello?");
    expect(chatWindow("alice").textContent).toContain("Slow down — too many messages.");
    expect(input("alice").value).toBe("hello?");
    expect(bubbles("alice")).toHaveLength(0);

    // Retrying succeeds and clears the error.
    await click(sendButton("alice"));
    await settle();
    expect(bubbles("alice").map((b) => b.text)).toEqual(["hello?"]);
    expect(chatWindow("alice").textContent).not.toContain("Slow down");
  });

  it("falls back to a generic error when the failed send has no JSON body", async () => {
    await dock();
    await openChat("alice");
    server.fail.POST = { status: 500 };
    await sendText("alice", "ping");
    expect(chatWindow("alice").textContent).toContain("Could not send that message.");
  });

  it("reports a failed first load, and a later poll recovers", async () => {
    addRow("alice", ME, "are you there");
    server.fail.GET = { status: 500 };
    await dock();
    await openChat("alice");
    expect(chatWindow("alice").textContent).toContain("Could not load messages.");

    await tick();
    expect(chatWindow("alice").textContent).not.toContain("Could not load messages.");
    expect(bubbles("alice").map((b) => b.text)).toEqual(["are you there"]);
  });

  it("keeps a message sent while the first load is still in flight", async () => {
    addRow("alice", ME, "old message");
    const gate = deferred();
    server.holdGet = gate.promise;
    await dock();
    await openChat("alice");
    expect(chatWindow("alice").textContent).toContain("Loading…");

    // The load read the table before this send, and answers after it.
    await sendText("alice", "sent before the load answered");
    gate.resolve();
    await settle();
    expect(bubbles("alice").map((b) => b.text)).toEqual(["old message", "sent before the load answered"]);

    // …and polling (which only asks for newer ids) doesn't lose it either.
    await tick();
    await tick();
    expect(bubbles("alice").map((b) => b.text)).toEqual(["old message", "sent before the load answered"]);
  });

  it("doesn't leave an unhandled rejection when marking read fails, and retries on the next poll", async () => {
    addRow("alice", ME, "unread");
    server.fail.PATCH = { status: 500, error: "D1 unavailable" };
    await dock();
    await openChat("alice");
    await settle();

    expect(callsOf("PATCH")).toHaveLength(1);
    // Vitest fails the run on an unhandled rejection, which is what the old hook left here.
    expect(server.rows[0].readAt).toBeNull();

    addRow("alice", ME, "still there?");
    await tick();
    expect(callsOf("PATCH")).toHaveLength(2);
    expect(server.rows.every((r) => r.readAt)).toBe(true);
  });

  it("sends one mark-read at a time while polls keep arriving", async () => {
    addRow("alice", ME, "a");
    const gate = deferred();
    server.holdPatch = gate.promise;
    await dock();
    await openChat("alice");
    expect(callsOf("PATCH")).toHaveLength(1);

    addRow("alice", ME, "b");
    await tick();
    addRow("alice", ME, "c");
    await tick();
    expect(callsOf("PATCH")).toHaveLength(1);

    server.holdPatch = null;
    gate.resolve();
    await settle();
    expect(server.rows.every((r) => r.readAt)).toBe(true);
  });

  it("stops polling while minimized and reloads when expanded", async () => {
    addRow("alice", ME, "hi");
    await dock();
    await openChat("alice");
    const getsBefore = callsOf("GET").length;

    await click(chatWindow("alice").querySelector('button[aria-label="Minimize"]')!);
    expect(chatWindow("alice").querySelector("input")).toBeNull();
    await tick();
    await tick();
    expect(callsOf("GET")).toHaveLength(getsBefore);

    addRow("alice", ME, "while you were away");
    await click(chatWindow("alice").querySelector('button[aria-label="Expand chat with Alice"]')!);
    await settle();
    expect(callsOf("GET").at(-1)!.url).not.toContain("after=");
    expect(bubbles("alice").map((b) => b.text)).toEqual(["hi", "while you were away"]);
  });

  it("skips polls while the tab is hidden", async () => {
    await dock();
    await openChat("alice");
    const gets = callsOf("GET").length;
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    await tick();
    expect(callsOf("GET")).toHaveLength(gets);
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    await tick();
    expect(callsOf("GET")).toHaveLength(gets + 1);
  });

  it("caps the dock at the window limit and re-expands an open chat instead of duplicating it", async () => {
    await dock();
    for (const id of ["alice", "bob", "cara", "dev", "eli"]) await openChat(id);
    const peers = Array.from(view!.container.querySelectorAll("[data-peer-id]")).map((el) =>
      el.getAttribute("data-peer-id"),
    );
    expect(peers).toHaveLength(MAX_OPEN_CHAT_WINDOWS);
    expect(peers).toEqual(["bob", "cara", "dev", "eli"]);

    await click(chatWindow("cara").querySelector('button[aria-label="Minimize"]')!);
    await openChat("cara");
    expect(view!.container.querySelectorAll('[data-peer-id="cara"]')).toHaveLength(1);
    expect(chatWindow("cara").querySelector("input")).toBeTruthy();

    await click(chatWindow("cara").querySelector('button[aria-label="Close chat"]')!);
    expect(view!.container.querySelector('[data-peer-id="cara"]')).toBeNull();
  });

  it("closes every window and ignores open requests when signed out", async () => {
    await dock();
    await openChat("alice");
    await view!.rerender(createElement(DirectMessageDock, { enabled: false, meId: null }));
    expect(view!.container.querySelector('[data-testid="direct-message-dock"]')).toBeNull();
    await openChat("bob");
    expect(view!.container.querySelector('[data-testid="direct-message-dock"]')).toBeNull();
  });

  it("shows an error for someone who isn't a contact and doesn't send to them", async () => {
    await dock();
    await openChat("zed");
    expect(chatWindow("zed").textContent).toContain("Could not load messages.");
    await sendText("zed", "hey");
    expect(chatWindow("zed").textContent).toContain("You can only message your contacts.");
    expect(server.rows).toHaveLength(0);
  });

  it("drops a load for the previous peer when the thread switches peers", async () => {
    addRow("alice", ME, "from alice");
    addRow("bob", ME, "from bob");
    const latest: { current: ReturnType<typeof useDirectMessageThread> | null } = { current: null };
    function Thread({ peerId, enabled }: { peerId: string; enabled: boolean }) {
      latest.current = useDirectMessageThread(peerId, enabled, ME);
      return null;
    }
    const gate = deferred();
    server.holdGet = gate.promise;
    view = await mount(createElement(Thread, { peerId: "alice", enabled: true }));
    await view.rerender(createElement(Thread, { peerId: "bob", enabled: true }));
    await settle();
    expect(latest.current!.messages.map((m) => m.body)).toEqual(["from bob"]);

    // Alice's load answers last; none of it lands in Bob's thread.
    gate.resolve();
    await settle();
    expect(latest.current!.peer?.id).toBe("bob");
    expect(latest.current!.messages.map((m) => m.body)).toEqual(["from bob"]);
    expect(callsOf("PATCH").map((c) => c.body?.peerId)).toEqual(["bob"]);

    // Turning the thread off while a load is in flight drops it too.
    const gate2 = deferred();
    server.holdGet = gate2.promise;
    addRow("bob", ME, "late");
    await tick();
    await view.rerender(createElement(Thread, { peerId: "bob", enabled: false }));
    gate2.resolve();
    await settle();
    expect(latest.current!.messages).toEqual([]);
    expect(server.rows.find((r) => r.body === "late")!.readAt).toBeNull();
  });
});
