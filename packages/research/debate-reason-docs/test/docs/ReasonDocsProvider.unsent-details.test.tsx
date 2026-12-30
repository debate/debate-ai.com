/** @vitest-environment jsdom */
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ReasonDocsProvider, useReasonDocs, type ReasonDocsContextValue } from "../../src/docs/ReasonDocsProvider";
import { getUnsentDetails, keepUnsentDetails } from "../../src/lib/my-files/unsent-details";
import { configureMyFilesCache } from "../../src/lib/my-files/local-cache";
import { configureUnsentSaves } from "../../src/lib/my-files/unsent-saves";
import { contentVersion } from "../../src/lib/reason-docs/content-version";
import { ReasonSessionProvider, type ReasonSession } from "../../src/session";
import { cleanup, flush, mockFetch, mount, type Route } from "../helpers/dom";

vi.mock("@debate-ai/editor", () => ({ discardSavedState: () => true }));

let ctx: ReasonDocsContextValue;
let setSession: (session: ReasonSession) => void;
function Probe() {
  ctx = useReasonDocs();
  return null;
}
function Host({ initial }: { initial: ReasonSession }) {
  const [session, set] = useState(initial);
  setSession = set;
  return (
    <ReasonSessionProvider session={session}>
      <ReasonDocsProvider>
        <Probe />
      </ReasonDocsProvider>
    </ReasonSessionProvider>
  );
}

const as = (id: string): ReasonSession => ({ isLoading: false, isAuthenticated: true, user: { id } });
const LOADING: ReasonSession = { isLoading: true, isAuthenticated: false, user: null };
const SIGNED_OUT: ReasonSession = { isLoading: false, isAuthenticated: false, user: null };
const FILE = { id: 1, title: "Case", content: "<p>a</p>", format: "html", parentId: null, isFolder: false, updatedAt: 5 };
const FOLDER = { id: 7, title: "Aff", content: "", format: "html", parentId: null, isFolder: true, updatedAt: 5 };

/** The account: its rows, and how it answers. `list: 0` is no answer. */
let account: { rows: (typeof FILE)[]; list: number; put: Partial<Route> };

async function visit(session: ReasonSession) {
  const list = (body: () => unknown) => () => {
    if (account.list !== 200) throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(body()), { status: 200 });
  };
  const mock = mockFetch([
    { method: "PUT", match: "/api/doc/documents/", respond: { ok: true }, ...account.put } as Route,
    {
      method: "GET",
      match: "/api/doc/documents/file-index",
      respond: list(() => ({
        version: 2,
        generatedAt: "",
        items: account.rows.map(({ content: _content, ...entry }) => entry),
      })),
    },
    { method: "GET", match: "/api/doc/documents", respond: list(() => account.rows) },
    { method: "GET", match: "/api/topic-starters", respond: { items: [] } },
  ]);
  mount(<Host initial={session} />);
  act(() => ctx.ensureLoaded());
  await flush();
  return mock;
}
const puts = (mock: Awaited<ReturnType<typeof visit>>) =>
  mock.calls.filter((call) => call.method === "PUT").map((call) => call.body);
const file = () => ctx.documents.find((d) => d.id === 1);
async function closeTab() {
  act(() => void window.dispatchEvent(new Event("pagehide")));
  await flush();
  cleanup();
}

beforeEach(() => {
  account = { rows: [FILE, FOLDER], list: 200, put: {} };
  configureUnsentSaves({ getAll: async () => [], put: async () => {}, remove: async () => {} });
});
afterEach(() => {
  cleanup();
  configureUnsentSaves(null);
  configureMyFilesCache(null);
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("renames and moves that didn't reach the account", () => {
  it("shows and sends them on the next visit", async () => {
    account.put = { status: 503 };
    await visit(as("alice"));
    act(() => ctx.updateTitle(1, "Renamed"));
    await act(() => ctx.moveDocument(1, 7));
    await closeTab();

    account.put = {};
    const mock = await visit(as("alice"));
    expect(file()).toMatchObject({ title: "Renamed", parentId: 7, content: "<p>a</p>" });
    expect(puts(mock)).toEqual([{ title: "Renamed", parentId: 7 }]);
    expect(getUnsentDetails(null).size).toBe(0);
    expect(ctx.unsaved).toBe(false);
  });

  it("keeps nothing once the account has them", async () => {
    await visit(as("alice"));
    act(() => ctx.updateTitle(1, "Renamed"));
    expect(getUnsentDetails("alice").size).toBe(1);
    await closeTab();
    expect(getUnsentDetails(null).size).toBe(0);
  });

  it("lets a name set on another device since stand", async () => {
    keepUnsentDetails("alice", FILE, { title: "Renamed" });
    account.rows = [{ ...FILE, title: "From the phone" }, FOLDER];
    const mock = await visit(as("alice"));
    expect(file()?.title).toBe("From the phone");
    expect(puts(mock)).toEqual([]);
    expect(getUnsentDetails(null).size).toBe(0);
  });

  it("doesn't take its own save, landed without an answer, for another device's", async () => {
    account.put = { status: 503 };
    await visit(as("alice"));
    act(() => ctx.updateTitle(1, "First"));
    act(() => void window.dispatchEvent(new Event("pagehide")));
    await flush();
    act(() => ctx.updateTitle(1, "Second"));
    cleanup();

    account.put = {};
    account.rows = [{ ...FILE, title: "First" }, FOLDER];
    const mock = await visit(as("alice"));
    expect(file()?.title).toBe("Second");
    expect(puts(mock)).toEqual([{ title: "Second" }]);
  });

  it("puts the file back when the server refuses a kept move", async () => {
    keepUnsentDetails("alice", FILE, { parentId: 7 });
    account.put = { status: 400, respond: { error: "That folder is gone." } };
    await visit(as("alice"));
    expect(file()?.parentId).toBeNull();
    expect(ctx.saveRefusal).toContain("That folder is gone.");
    expect(getUnsentDetails(null).size).toBe(0);
  });

  it("waits for the session before sending", async () => {
    keepUnsentDetails("alice", FILE, { title: "Renamed" });
    const mock = await visit(LOADING);
    expect(file()?.title).toBe("Renamed");
    expect(puts(mock)).toEqual([]);
    act(() => setSession(as("alice")));
    await flush();
    expect(puts(mock)).toEqual([{ title: "Renamed" }]);
  });

  it("compares with the names-only list when this device already has the files", async () => {
    configureMyFilesCache({
      getAll: async () => [{ ...FILE, cachedAt: 1 }],
      get: async () => null,
      put: async () => {},
      remove: async () => {},
      clear: async () => {},
    });
    keepUnsentDetails("alice", FILE, { title: "Renamed", parentId: 7 });
    account.rows = [{ ...FILE, title: "From the phone" }, FOLDER];
    const mock = await visit(as("alice"));
    expect(mock.calls.some((call) => call.method === "GET" && call.url.endsWith("/api/doc/documents"))).toBe(false);
    expect(file()).toMatchObject({ title: "From the phone", parentId: 7 });
    expect(puts(mock)).toEqual([{ parentId: 7 }]);
  });

  it("sends nothing for an account whose files couldn't be read after a sign-in", async () => {
    keepUnsentDetails("alice", FILE, { title: "Renamed" });
    const mock = await visit(as("bob"));
    account.list = 0;
    act(() => setSession(as("alice")));
    await flush();
    expect(puts(mock)).toEqual([]);
    expect(getUnsentDetails("alice").size).toBe(1);
  });

  it("neither shows nor sends another account's, and leaves it for them", async () => {
    keepUnsentDetails("alice", FILE, { title: "Renamed" });
    const mock = await visit(as("bob"));
    expect(file()?.title).toBe("Case");
    expect(puts(mock)).toEqual([]);
    act(() => setSession(as("alice")));
    await flush();
    expect(file()?.title).toBe("Renamed");
    expect(puts(mock)).toEqual([{ title: "Renamed" }]);
  });

  it("keeps nothing for signed-out files", async () => {
    await visit(SIGNED_OUT);
    act(() => ctx.updateTitle(1, "Renamed"));
    expect(getUnsentDetails(null).size).toBe(0);
  });

  it("sends a rename and a kept text as one save", async () => {
    keepUnsentDetails("alice", FILE, { title: "Renamed" });
    const save = { id: 1, owner: "alice", title: "Case", content: "<p>b</p>", baseVersions: [contentVersion("<p>a</p>")] };
    configureUnsentSaves({ getAll: async () => [save], put: async () => {}, remove: async () => {} });
    const mock = await visit(as("alice"));
    expect(puts(mock)).toHaveLength(1);
    expect(puts(mock)[0]).toMatchObject({ title: "Renamed", content: "<p>b</p>" });
  });

  describe("after opening offline", () => {
    /** One good visit, so this device has the tree, then one with no answers. */
    async function openOffline() {
      await visit(as("alice"));
      act(() => ctx.updateTitle(7, "Affirmative"));
      await new Promise((resolve) => setTimeout(resolve, 600));
      await closeTab();
      keepUnsentDetails("alice", FILE, { title: "Renamed" });
      account.list = 0;
      return visit(as("alice"));
    }

    it("shows them, and sends them only once the account could be compared", async () => {
      const mock = await openOffline();
      expect(file()?.title).toBe("Renamed");
      expect(puts(mock)).toEqual([]);
      account.list = 200;
      act(() => void window.dispatchEvent(new Event("online")));
      await flush();
      expect(puts(mock)).toEqual([{ title: "Renamed" }]);
    });

    it("takes a name set on another device meanwhile", async () => {
      const mock = await openOffline();
      account.list = 200;
      account.rows = [{ ...FILE, title: "From the phone" }, FOLDER];
      act(() => void window.dispatchEvent(new Event("online")));
      await flush();
      expect(file()?.title).toBe("From the phone");
      expect(puts(mock)).toEqual([]);
    });
  });
});
