/** @vitest-environment jsdom */
import { act, useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ReasonDocsProvider, useReasonDocs, type ReasonDocsContextValue } from "../../src/docs/ReasonDocsProvider";
import { registerStoredCmir, type StoredCmir } from "../../src/lib/debate-editor/lazy-stored-cmir";
import { configureUnsentSaves, type UnsentSave } from "../../src/lib/my-files/unsent-saves";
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
const ACCOUNT_ROW = { id: 1, title: "Case", content: "<p>account</p>", format: "html", parentId: null, isFolder: false, updatedAt: 5 };

let kept: Map<number, UnsentSave>;
const unsentCase = (extra: Partial<UnsentSave> = {}): UnsentSave => ({
  id: 1,
  owner: "alice",
  title: "Case",
  format: "html",
  content: "<p>typed offline</p>",
  baseVersions: [contentVersion("<p>account</p>")],
  ...extra,
});

async function visit(session: ReasonSession, put: Partial<Route> = {}, rows: object[] = [ACCOUNT_ROW]) {
  const mock = mockFetch([
    { method: "PUT", match: "/api/doc/documents/", respond: { ok: true }, ...put } as Route,
    { method: "GET", match: "/api/doc/documents", respond: rows },
    { method: "GET", match: "/api/topic-starters", respond: { items: [] } },
  ]);
  mount(<Host initial={session} />);
  act(() => ctx.ensureLoaded());
  await flush();
  return mock;
}
const puts = (mock: Awaited<ReturnType<typeof visit>>) => mock.calls.filter((call) => call.method === "PUT");
const shown = () => ctx.documents.find((d) => d.id === 1)?.content;

beforeAll(() => {
  registerStoredCmir({
    storedContentToHtml: (doc: { content?: string | null }) => `<p>html:${doc.content ?? ""}</p>`,
  } as unknown as StoredCmir);
});
beforeEach(() => {
  kept = new Map();
  configureUnsentSaves({
    getAll: async () => [...kept.values()],
    put: async (save) => void kept.set(save.id, save),
    remove: async (id) => void kept.delete(id),
  });
});
afterEach(() => {
  cleanup();
  configureUnsentSaves(null);
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("file edits that didn't reach the account", () => {
  it("keeps one whose save failed, then shows and sends it on the next visit", async () => {
    await visit(as("alice"), { status: 503 });
    act(() => ctx.updateContent(1, "<p>typed offline</p>"));
    act(() => void window.dispatchEvent(new Event("pagehide")));
    await flush();
    expect(kept.get(1)).toMatchObject({ owner: "alice", title: "Case", content: "<p>typed offline</p>" });
    cleanup();

    const mock = await visit(as("alice"));
    expect(shown()).toBe("<p>typed offline</p>");
    expect(puts(mock)).toHaveLength(1);
    const body = puts(mock)[0]!.body as { content: string; baseVersions: string[] };
    expect(body.content).toBe("<p>typed offline</p>");
    expect(body.baseVersions).toContain(contentVersion("<p>account</p>"));
    expect(kept.size).toBe(0);
    expect(ctx.unsaved).toBe(false);
  });

  it("waits for the session before sending, and keeps it when the save fails again", async () => {
    kept.set(1, unsentCase());
    const mock = await visit(LOADING, { status: 503 });
    expect(shown()).toBe("<p>typed offline</p>");
    expect(puts(mock)).toHaveLength(0);
    act(() => setSession(as("alice")));
    await flush();
    expect(puts(mock)).toHaveLength(1);
    expect(kept.get(1)?.content).toBe("<p>typed offline</p>");
  });

  it("neither shows nor sends another account's, and leaves it for them", async () => {
    kept.set(1, unsentCase());
    const mock = await visit(as("bob"));
    expect(shown()).toBe("<p>account</p>");
    expect(puts(mock)).toHaveLength(0);
    expect(kept.has(1)).toBe(true);
  });

  it("sends it when its account signs in on an open page", async () => {
    kept.set(1, unsentCase());
    const mock = await visit(SIGNED_OUT);
    expect(puts(mock)).toHaveLength(0);
    act(() => setSession(as("alice")));
    await flush();
    expect(shown()).toBe("<p>typed offline</p>");
    expect(puts(mock)).toHaveLength(1);
    expect(kept.size).toBe(0);
  });

  it("keeps nothing for signed-out files", async () => {
    await visit(SIGNED_OUT, { status: 503 });
    act(() => ctx.updateContent(1, "<p>typed</p>"));
    act(() => void window.dispatchEvent(new Event("pagehide")));
    await flush();
    expect(kept.size).toBe(0);
  });

  it("offers the text as a download when the file was deleted elsewhere", async () => {
    kept.set(1, unsentCase());
    await visit(as("alice"), { status: 404, respond: { error: "Document not found" } }, []);
    expect(ctx.saveRefusal).toContain("Case");
    expect(ctx.unsavedCopies).toEqual([{ id: 1, title: "Case", html: "<p>html:<p>typed offline</p></p>" }]);
    expect(kept.size).toBe(0);
  });

  it("sends waiting edits as soon as the connection is back", async () => {
    let status = 503;
    const mock = await visit(as("alice"), {
      respond: () => new Response(JSON.stringify({ ok: status === 200 }), { status }),
    });
    act(() => ctx.updateContent(1, "<p>typed offline</p>"));
    act(() => void window.dispatchEvent(new Event("pagehide")));
    await flush();
    expect(kept.size).toBe(1);
    status = 200;
    act(() => void window.dispatchEvent(new Event("online")));
    await flush();
    expect(puts(mock)).toHaveLength(2);
    expect(kept.size).toBe(0);
  });
});
