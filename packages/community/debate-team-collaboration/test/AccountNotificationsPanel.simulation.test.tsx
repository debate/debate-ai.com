// @vitest-environment jsdom
/**
 * @fileoverview Account notifications, simulated end to end with mock data.
 *
 * An in-memory `/api/notifications` server stands in for the Worker route: it
 * keeps one account's notifications, answers `GET` newest first with the
 * unread count, and applies `PATCH { id }` / `PATCH { all: true }` the way the
 * route does (ownership, 400 on a bad id, 401 signed out). The real state
 * module and hook run against it, with fake timers driving the 30s poll, so a
 * test can play a session: notifications arrive, the user marks them read
 * from the panel, a write fails, and the account signs out.
 *
 * The dock's copy of the hook is mounted beside the panel, as the app shell
 * does on every page, to check that a notification arriving while
 * `/notifications` is open toasts once, not once per copy.
 */
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { AccountNotification } from "../src/state/accountNotifications";
import { button } from "./helpers/dom";
import { click, flush, mount, type Mounted } from "./helpers/mount";
import { renderHook, settle } from "./helpers/render-hook";

const m = vi.hoisted(() => ({ toast: vi.fn(), push: vi.fn() }));
vi.mock("sonner", () => ({ toast: m.toast }));
const router = vi.hoisted(() => ({ push: (href: string) => m.push(href) }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...rest }, children),
}));

const { AccountNotificationsPanel } = await import("../src/panels/AccountNotificationsPanel");
const { useAccountNotifications } = await import("../src/hooks/useAccountNotifications");

const POLL_MS = 30_000;

interface ServerCall {
  method: string;
  body: Record<string, unknown> | null;
}

interface MockServer {
  signedIn: boolean;
  notifications: AccountNotification[];
  calls: ServerCall[];
  /** Answer the next `PATCH` with this status + error instead of applying it. */
  failPatch: { status: number; error?: string } | null;
  /** When set, `GET` waits on this promise before answering. */
  holdGet: Promise<void> | null;
}

let server: MockServer;
let nextId = 1;
let testDay = 0;
const mounted: Mounted[] = [];

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

function addNotification(extra: Partial<AccountNotification> = {}): AccountNotification {
  const id = nextId++;
  const notification: AccountNotification = {
    id,
    type: "round_invite",
    title: `Invite ${id}`,
    body: null,
    link: null,
    createdAt: new Date(Date.now()).toISOString(),
    readAt: null,
    ...extra,
  };
  server.notifications.push(notification);
  return notification;
}

async function handle(method: string, body: Record<string, unknown> | null): Promise<Response> {
  server.calls.push({ method, body });
  if (method === "GET") {
    if (server.holdGet) await server.holdGet;
    if (!server.signedIn) return json({ error: "Sign in to view your notifications." }, 401);
    const newestFirst = [...server.notifications].sort((a, b) => b.id - a.id);
    return json({ notifications: newestFirst, unreadCount: newestFirst.filter((n) => !n.readAt).length });
  }
  if (method === "PATCH") {
    if (!server.signedIn) return json({ error: "Sign in to update your notifications." }, 401);
    if (server.failPatch) {
      const { status, error } = server.failPatch;
      server.failPatch = null;
      return error ? json({ error }, status) : new Response("oops", { status });
    }
    const now = new Date(Date.now()).toISOString();
    if (body?.all === true) {
      for (const n of server.notifications) n.readAt ??= now;
      return json({ ok: true });
    }
    const target = server.notifications.find((n) => n.id === body?.id);
    if (!target) return json({ error: "Invalid notification id." }, 400);
    target.readAt ??= now;
    return json({ ok: true });
  }
  return json({ error: "Method not allowed" }, 405);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  // `lib/shared-fetch` reuses a request for ~28s across tests (module-level),
  // so every test starts a day after the last one.
  vi.setSystemTime(Date.UTC(2031, 0, 1) + ++testDay * 86_400_000);
  localStorage.clear();
  m.toast.mockReset();
  m.push.mockReset();
  server = { signedIn: true, notifications: [], calls: [], failPatch: null, holdGet: null };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) =>
      handle(init?.method ?? "GET", init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null),
    ),
  );
});

afterEach(async () => {
  for (const view of mounted.splice(0)) await view.unmount();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function mountPanel() {
  const view = await mount(createElement(AccountNotificationsPanel));
  mounted.push(view);
  await settle();
  return view;
}

const text = (view: Mounted) => view.container.textContent ?? "";
const gets = () => server.calls.filter((c) => c.method === "GET").length;
const alert = (view: Mounted) => view.container.querySelector('[role="alert"]')?.textContent ?? null;

async function poll() {
  await flush(() => {
    vi.advanceTimersByTime(POLL_MS);
  });
  await settle();
}

describe("AccountNotificationsPanel against a mock /api/notifications", () => {
  it("shows the empty state for an account with no notifications", async () => {
    const view = await mountPanel();
    expect(text(view)).toContain("No notifications yet.");
    expect(text(view)).toContain("0 unread");
    expect(() => button(view.container, "Mark all read")).toThrow();
  });

  it("shows the loading line until the first load answers", async () => {
    let release!: () => void;
    server.holdGet = new Promise((resolve) => (release = resolve));
    addNotification();
    const view = await mount(createElement(AccountNotificationsPanel));
    mounted.push(view);
    expect(text(view)).toContain("Loading notifications…");
    server.holdGet = null;
    await flush(() => release());
    await settle();
    expect(text(view)).toContain("Invite 1");
  });

  it("lists notifications newest first with bodies, links and read badges", async () => {
    addNotification({ title: "Round invite from Coach", body: "Quarters, room 204", link: "/round/abc" });
    addNotification({ title: "Old update", readAt: "2031-01-01T00:00:00.000Z" });
    const view = await mountPanel();

    const titles = Array.from(view.container.querySelectorAll("p.text-foreground")).map((p) => p.textContent);
    expect(titles).toEqual(["Old update", "Round invite from Coach"]);
    expect(text(view)).toContain("Quarters, room 204");
    expect(text(view)).toContain("1 unread");
    expect(view.container.querySelector('a[href="/round/abc"]')).not.toBeNull();
    expect(text(view)).toContain("Read");
  });

  it("marks one read, then all read, and the list follows the server", async () => {
    const first = addNotification();
    addNotification();
    addNotification();
    const view = await mountPanel();
    expect(text(view)).toContain("3 unread");

    await click(button(view.container, "Mark read", 2));
    await settle();
    expect(server.calls).toContainEqual({ method: "PATCH", body: { id: first.id } });
    expect(text(view)).toContain("2 unread");

    await click(button(view.container, "Mark all read"));
    await settle();
    expect(server.calls).toContainEqual({ method: "PATCH", body: { all: true } });
    expect(text(view)).toContain("0 unread");
    expect(() => button(view.container, "Mark read")).toThrow();
    expect(server.notifications.every((n) => n.readAt)).toBe(true);
  });

  it("marks a linked notification read when it is opened", async () => {
    const linked = addNotification({ link: "/round/xyz" });
    const view = await mountPanel();
    const link = view.container.querySelector<HTMLAnchorElement>('a[href="/round/xyz"]')!;
    link.addEventListener("click", (event) => event.preventDefault());
    await click(link);
    await settle();
    expect(server.calls).toContainEqual({ method: "PATCH", body: { id: linked.id } });
    expect(text(view)).toContain("0 unread");
  });

  // Vitest fails the run on an unhandled rejection, which is how the old
  // panel's bare `onClick={() => markRead(id)}` broke this test.
  it("shows the server's error when Mark read fails, and clears it on the next try", async () => {
    addNotification();
    const view = await mountPanel();

    server.failPatch = { status: 400, error: "Invalid notification id." };
    await click(button(view.container, "Mark read"));
    await settle();
    expect(alert(view)).toBe("Invalid notification id.");
    expect(text(view)).toContain("1 unread");

    await click(button(view.container, "Mark read"));
    await settle();
    expect(alert(view)).toBeNull();
    expect(text(view)).toContain("0 unread");
  });

  it("falls back to a generic message when Mark all read fails without a JSON error", async () => {
    addNotification();
    const view = await mountPanel();
    server.failPatch = { status: 500 };
    await click(button(view.container, "Mark all read"));
    await settle();
    expect(alert(view)).toBe("Failed to mark your notifications read.");
    expect(text(view)).toContain("1 unread");
  });

  it("picks up a notification that arrives on the next poll", async () => {
    const view = await mountPanel();
    expect(text(view)).toContain("No notifications yet.");
    addNotification({ title: "Judge assigned" });
    await poll();
    expect(text(view)).toContain("Judge assigned");
    expect(text(view)).toContain("1 unread");
  });

  it("keeps the last list when a poll fails", async () => {
    addNotification({ title: "Kept" });
    const view = await mountPanel();
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await poll();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
    expect(text(view)).toContain("Kept");
  });

  it("toasts an arrival once when the dock's copy runs beside the panel", async () => {
    const dock = await renderHook(() => useAccountNotifications(true));
    mounted.push(dock);
    await mountPanel();
    await settle();
    expect(m.toast).not.toHaveBeenCalled();

    addNotification({ title: "Pairing posted", link: "/pairings" });
    await poll();
    expect(m.toast).toHaveBeenCalledTimes(1);
    expect(m.toast.mock.calls[0][0]).toBe("Pairing posted");
  });

  it("does not toast from the panel on its own", async () => {
    await mountPanel();
    addNotification();
    await poll();
    expect(m.toast).not.toHaveBeenCalled();
    expect(localStorage.getItem("accountNotifications:lastSeenId")).toBeNull();
  });
});

describe("useAccountNotifications sign-out against the mock server", () => {
  function Probe({ enabled }: { enabled: boolean }) {
    probe.current = useAccountNotifications(enabled, { toastOnArrival: false });
    return null;
  }
  const probe: { current: ReturnType<typeof useAccountNotifications> | null } = { current: null };

  it("clears the previous account's list and unread count on sign-out", async () => {
    addNotification();
    addNotification();
    const view = await mount(createElement(Probe, { enabled: true }));
    mounted.push(view);
    await settle();
    expect(probe.current!.unreadCount).toBe(2);

    server.signedIn = false;
    await view.rerender(createElement(Probe, { enabled: false }));
    expect(probe.current!.notifications).toEqual([]);
    expect(probe.current!.unreadCount).toBe(0);
    expect(probe.current!.loading).toBe(false);
  });

  it("drops a load that answers after sign-out", async () => {
    addNotification();
    let release!: () => void;
    server.holdGet = new Promise((resolve) => (release = resolve));
    const view = await mount(createElement(Probe, { enabled: true }));
    mounted.push(view);
    expect(probe.current!.loading).toBe(true);

    await view.rerender(createElement(Probe, { enabled: false }));
    server.holdGet = null;
    await flush(() => release());
    await settle();
    expect(probe.current!.notifications).toEqual([]);
    expect(probe.current!.unreadCount).toBe(0);
    expect(probe.current!.loading).toBe(false);
  });

  it("does not fetch on refresh() while signed out, and stops polling", async () => {
    const view = await mount(createElement(Probe, { enabled: false }));
    mounted.push(view);
    await flush(() => probe.current!.refresh());
    await poll();
    expect(gets()).toBe(0);
  });

  it("loads the new account's list after signing back in", async () => {
    addNotification({ title: "First account" });
    const view = await mount(createElement(Probe, { enabled: true }));
    mounted.push(view);
    await settle();
    await view.rerender(createElement(Probe, { enabled: false }));

    server.notifications = [];
    addNotification({ title: "Second account" });
    await view.rerender(createElement(Probe, { enabled: true }));
    await settle();
    expect(probe.current!.notifications.map((n) => n.title)).toEqual(["Second account"]);
  });
});
