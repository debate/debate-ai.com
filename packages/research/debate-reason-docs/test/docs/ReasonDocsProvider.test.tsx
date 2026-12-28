/** @vitest-environment jsdom */
import { act, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  ReasonDocsProvider,
  useReasonDocs,
  type ReasonDocsContextValue,
} from "../../src/docs/ReasonDocsProvider";
import { DebateEditorImportError } from "../../src/lib/debate-editor/import-files";
import { contentVersion } from "../../src/lib/reason-docs/content-version";
import { registerStoredCmir, type StoredCmir } from "../../src/lib/debate-editor/lazy-stored-cmir";
import type { ReasonDocument } from "../../src/docs/types";
import type { TopicStarterItem } from "../../src/docs/topic-starters/TopicStarterTree";
import { cleanup, flush, jsonResponse, mockFetch, mount, type FetchCall, type Route } from "../helpers/dom";
import { configureMyFilesCache, type CachedDocument, type MyFilesBackend } from "../../src/lib/my-files/local-cache";
import { ReasonSessionProvider, type ReasonSession } from "../../src/session";

const discardSavedState = vi.hoisted(() => vi.fn(() => true));
vi.mock("@debate-ai/editor", () => ({ discardSavedState }));

const engine = {
  storedContentToHtml: vi.fn((doc: { content?: string | null }) => `<p>html:${doc.content ?? ""}</p>`),
  htmlToDocxBytes: vi.fn(async (html: string) => new TextEncoder().encode(html)),
  htmlToStoredCmir: vi.fn(async (html: string) => `cmir(${html})`),
  htmlToStoredCmirSync: vi.fn((html: string) => `cmirSync(${html})`),
  fileToStoredCmir: vi.fn(async (file: File) => ({ title: file.name, content: `cmir-of-${file.name}`, format: "cmir" })),
};

let ctx: ReasonDocsContextValue;
function Probe() {
  ctx = useReasonDocs();
  return (
    <div data-testid="probe">
      {ctx.documents.map((d) => `${d.id}:${d.title}:${d.content}`).join("|")}
    </div>
  );
}

const anchorClicks: Array<{ href: string; download: string }> = [];

beforeAll(() => {
  registerStoredCmir(engine as unknown as StoredCmir);
  URL.createObjectURL = vi.fn(() => "blob:fake");
  URL.revokeObjectURL = vi.fn();
});
beforeEach(() => {
  anchorClicks.length = 0;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    anchorClicks.push({ href: this.href, download: this.download });
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  localStorage.removeItem("debate-ai:my-files:file-index");
  vi.restoreAllMocks();
  for (const fn of Object.values(engine)) fn.mockClear();
  discardSavedState.mockClear();
});

function doc(overrides: Partial<ReasonDocument>): ReasonDocument {
  return { id: 1, title: "Doc", content: "", format: "html", parentId: null, isFolder: false, updatedAt: 0, ...overrides } as ReasonDocument;
}

const DOCS = [
  doc({ id: 1, title: "Case", content: "<p>aff</p>" }),
  doc({ id: 2, title: "Folder", isFolder: true }),
  doc({ id: 3, title: "Child", parentId: 2, content: "<p>child</p>" }),
  doc({ id: 4, title: "Grandchild", parentId: 3 }),
  doc({ id: 5, title: "Brief.cmir", content: "H4sIAAAAAAAA", format: "cmir" }),
];

function routes(extra: Route[] = []) {
  return mockFetch([
    ...extra,
    { method: "GET", match: "/api/doc/documents", respond: DOCS },
    { method: "GET", match: "/api/topic-starters/by-path", respond: { item: { id: 900, title: "Linked.cmir", isFolder: false, content: "x", format: "cmir" } } },
    { method: "GET", match: "/api/topic-starters", respond: { items: [{ id: 800, title: "Topic", isFolder: false }] } },
    { method: "PUT", match: "/api/doc/documents/", respond: { ok: true } },
    { method: "DELETE", match: "/api/doc/documents/", respond: { ok: true } },
  ]);
}

async function mountLoaded(extra: Route[] = []) {
  const fetchMock = routes(extra);
  mount(
    <ReasonDocsProvider>
      <Probe />
    </ReasonDocsProvider>,
  );
  act(() => ctx.ensureLoaded());
  await flush();
  return fetchMock;
}

function pagehide() {
  act(() => {
    window.dispatchEvent(new Event("pagehide"));
  });
}

describe("useReasonDocs", () => {
  it("throws outside the provider", () => {
    const Bare = () => {
      useReasonDocs();
      return null;
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderToStaticMarkup(<Bare />)).toThrow("useReasonDocs must be used inside <ReasonDocsProvider>");
  });
});

describe("ReasonDocsProvider", () => {
  it("loads documents and topic starters lazily, once", async () => {
    const { calls } = routes();
    mount(
      <ReasonDocsProvider>
        <Probe />
      </ReasonDocsProvider>,
    );
    expect(calls).toHaveLength(0);
    expect(ctx.loaded).toBe(false);
    act(() => {
      ctx.ensureLoaded();
      ctx.ensureLoaded();
    });
    expect(ctx.loading).toBe(true);
    await flush();
    // The My Files index check comes first; this mock answers it with the
    // plain list (not an index), so the provider falls back to the full list.
    expect(calls.map((c) => c.url)).toEqual([
      "/api/doc/documents/file-index",
      "/api/topic-starters",
      "/api/topic-starters/file-index",
      "/api/doc/documents",
    ]);
    expect(ctx.loaded).toBe(true);
    expect(ctx.loading).toBe(false);
    expect(ctx.documents).toHaveLength(5);
    expect(ctx.topicItems).toEqual([{ id: 800, title: "Topic", isFolder: false }]);
  });

  it("falls back to empty lists when the loads fail", async () => {
    mockFetch([
      { match: "/api/doc/documents", respond: {}, status: 500 },
      { match: "/api/topic-starters", respond: {}, status: 500 },
    ]);
    mount(
      <ReasonDocsProvider>
        <Probe />
      </ReasonDocsProvider>,
    );
    act(() => ctx.ensureLoaded());
    await flush();
    expect(ctx.documents).toEqual([]);
    expect(ctx.topicItems).toEqual([]);
    expect(ctx.loaded).toBe(true);
  });

  it("opens, selects and closes tabs, falling through to a neighbour", async () => {
    await mountLoaded();
    act(() => ctx.openDocument(1));
    act(() => ctx.openDocument(3));
    act(() => ctx.openDocument(5));
    act(() => ctx.openDocument(3));
    expect(ctx.openTabs).toEqual([1, 3, 5]);
    expect(ctx.activeId).toBe(3);

    act(() => ctx.selectTab(1));
    expect(ctx.activeId).toBe(1);

    act(() => ctx.selectTab(3));
    act(() => ctx.closeTab(3));
    expect(ctx.openTabs).toEqual([1, 5]);
    expect(ctx.activeId).toBe(5);

    act(() => ctx.closeTab(5));
    expect(ctx.activeId).toBe(1);
    act(() => ctx.closeTab(1));
    expect(ctx.activeId).toBeNull();
  });

  it("opens every topic starter in its own tab beside the documents", async () => {
    await mountLoaded();
    const starter = (id: number, title: string) => ({ id, title, parentId: null, isFolder: false }) as TopicStarterItem;
    act(() => ctx.openDocument(1));
    act(() => ctx.selectTopicDocument(starter(1, "Space aff")));
    act(() => ctx.selectTopicDocument(starter(2, "Space neg")));
    // Topic Starter 1 and document 1 share a row id but not a tab.
    expect(ctx.openTabs).toEqual([1, -1, -2]);
    expect(ctx.activeTab).toBe(-2);
    expect(ctx.activeId).toBeNull();
    expect(ctx.topicDocument).toMatchObject({ id: 2 });
    expect(ctx.tabTitle(-1)).toBe("Space aff");
    expect(ctx.tabTitle(1)).toBe("Case");

    // Clicking an open starter again switches to its tab, not a second copy.
    act(() => ctx.selectTopicDocument(starter(1, "Space aff")));
    expect(ctx.openTabs).toEqual([1, -1, -2]);
    expect(ctx.topicDocument).toMatchObject({ id: 1 });

    act(() => ctx.selectTab(1));
    expect(ctx.activeId).toBe(1);
    expect(ctx.topicDocument).toBeNull();

    act(() => ctx.closeTab(-2));
    expect(ctx.canReopenTab).toBe(true);
    act(() => ctx.reopenClosedTab());
    expect(ctx.openTabs).toEqual([1, -1, -2]);
    expect(ctx.topicDocument).toMatchObject({ id: 2 });
  });

  it("suspends the least recently used tabs past five, freeing their editor state", async () => {
    const many = [1, 2, 3, 4, 5, 6, 7].map((id) =>
      doc({ id, title: `File ${id}`, content: `<p>${id}</p>`, ...(id === 7 ? { format: "cmir", content: "H4sI" } : {}) }),
    );
    await mountLoaded([{ method: "GET", match: /\/api\/doc\/documents$/, respond: many }]);
    for (const id of [1, 2, 3, 4, 5]) act(() => ctx.openDocument(id));
    expect(ctx.suspendedTabs).toEqual([]);

    // An edit in a tab about to be suspended must survive it.
    act(() => ctx.selectTab(1));
    act(() => ctx.updateContent(1, "<p>edited 1</p>"));
    act(() => ctx.openDocument(6));
    act(() => ctx.openDocument(7));
    act(() => ctx.updateContent(7, "<p>edited 7</p>"));
    // Used 2,3,4,5,1,6,7: 2 and 3 are the least recent; every tab stays open.
    expect(ctx.openTabs).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(ctx.suspendedTabs).toEqual([2, 3]);
    await flush();
    expect(discardSavedState).toHaveBeenCalledWith("2");
    expect(discardSavedState).toHaveBeenCalledWith("3");
    expect(discardSavedState).not.toHaveBeenCalledWith("1");

    // Coming back to a suspended tab makes it live and suspends the next least
    // recent — tab 4 — which brings back its stored content with its edit.
    act(() => ctx.selectTab(2));
    expect(ctx.suspendedTabs).toEqual([3, 4]);
    act(() => ctx.selectTab(6));
    act(() => ctx.selectTab(5));
    act(() => ctx.selectTab(3));
    act(() => ctx.selectTab(4));
    // Used 1,7,2,6,5,3,4: 1 and 7 are suspended now.
    expect(ctx.suspendedTabs).toEqual([1, 7]);
    await flush();
    // The `.cmir` edit still waiting for its encode is encoded on suspension…
    expect(engine.htmlToStoredCmirSync).toHaveBeenCalledWith("<p>edited 7</p>");
    expect(ctx.documents.find((d) => d.id === 7)!.content).toBe("cmirSync(<p>edited 7</p>)");
    // …and the HTML copy dropped: the tab reloads from its stored content.
    expect(ctx.documentHtml(ctx.documents.find((d) => d.id === 7)!)).toBe("<p>html:cmirSync(<p>edited 7</p>)</p>");
    expect(ctx.documents.find((d) => d.id === 1)!.content).toBe("<p>edited 1</p>");

    act(() => ctx.closeTabs(ctx.suspendedTabs));
    expect(ctx.openTabs).toEqual([2, 3, 4, 5, 6]);
    expect(ctx.suspendedTabs).toEqual([]);
  });

  it("creates documents and folders", async () => {
    const { calls } = await mountLoaded([
      {
        method: "POST",
        match: "/api/doc/documents",
        respond: (call: FetchCall) => {
          const body = call.body as { title: string; isFolder: boolean; parentId: number | null };
          return doc({ id: body.isFolder ? 21 : 20, title: body.title, isFolder: body.isFolder, parentId: body.parentId });
        },
      },
    ]);
    await act(async () => ctx.createDocument());
    expect(calls.at(-1)!.body).toEqual({ title: "Untitled", content: "", parentId: null, isFolder: false });
    expect(ctx.documents[0].id).toBe(20);
    expect(ctx.activeId).toBe(20);

    await act(async () => ctx.createDocument(2, true));
    expect(calls.at(-1)!.body).toEqual({ title: "New Folder", content: "", parentId: 2, isFolder: true });
    expect(ctx.documents[0].id).toBe(21);
    expect(ctx.activeId).toBe(20);
  });

  it("deletes a folder with every descendant and drops their tabs", async () => {
    const { calls } = await mountLoaded();
    act(() => ctx.openDocument(3));
    act(() => ctx.openDocument(1));
    act(() => ctx.selectTab(3));
    act(() => ctx.updateTitle(3, "Pending rename"));
    await act(async () => ctx.deleteDocument(2));

    const deletes = calls.filter((c) => c.method === "DELETE").map((c) => c.url).sort();
    expect(deletes).toEqual(["/api/doc/documents/2", "/api/doc/documents/3", "/api/doc/documents/4"]);
    expect(ctx.documents.map((d) => d.id)).toEqual([1, 5]);
    expect(ctx.openTabs).toEqual([1]);
    expect(ctx.activeId).toBeNull();
    // The cancelled rename never reaches the server.
    expect(ctx.unsaved).toBe(false);
    pagehide();
    await flush();
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("keeps a file the server didn't delete, with its unsaved edit, and says so", async () => {
    let status = 503;
    const { calls } = await mountLoaded([
      { method: "DELETE", match: "/api/doc/documents/1", respond: () => jsonResponse({ error: "busy" }, status) },
    ]);
    act(() => ctx.openDocument(1));
    act(() => ctx.updateContent(1, "<p>unsaved</p>"));
    await act(async () => ctx.deleteDocument(1));
    await flush();
    expect(ctx.documents.some((d) => d.id === 1)).toBe(true);
    expect(ctx.openTabs).toEqual([1]);
    expect(ctx.saveRefusal).toBe("\u201cCase\u201d wasn't deleted. The server couldn't do it just now. Try again in a moment.");

    pagehide();
    await flush();
    expect(calls.filter((c) => c.method === "PUT").map((c) => c.body)).toEqual([
      { content: "<p>unsaved</p>", baseVersions: ["<p>aff</p>", "<p>unsaved</p>"].map(contentVersion) },
    ]);

    // Trying again clears the line once it works.
    status = 200;
    await act(async () => ctx.deleteDocument(1));
    expect(ctx.documents.some((d) => d.id === 1)).toBe(false);
    expect(ctx.openTabs).toEqual([]);
    expect(ctx.saveRefusal).toBeNull();
  });

  it("keeps a folder whose file wasn't deleted, so that file stays reachable", async () => {
    const { calls } = await mountLoaded([
      { method: "DELETE", match: "/api/doc/documents/3", respond: () => Promise.reject(new TypeError("offline")) },
    ]);
    await act(async () => ctx.deleteDocument(2));
    expect(calls.filter((c) => c.method === "DELETE").map((c) => c.url)).toEqual([
      "/api/doc/documents/4",
      "/api/doc/documents/3",
    ]);
    expect(ctx.documents.map((d) => d.id)).toEqual([1, 2, 3, 5]);
    expect(ctx.saveRefusal).toBe("Only part of \u201cFolder\u201d was deleted. Check your connection and try again.");
  });

  it("queues title, move and HTML content edits and flushes them on pagehide", async () => {
    const { calls } = await mountLoaded();
    act(() => ctx.updateTitle(1, "Renamed"));
    act(() => ctx.updateContent(1, "<p>new aff</p>"));
    await act(async () => ctx.moveDocument(3, null));
    expect(ctx.unsaved).toBe(true);
    expect(ctx.documents.find((d) => d.id === 1)).toMatchObject({ title: "Renamed", content: "<p>new aff</p>" });
    expect(ctx.documents.find((d) => d.id === 3)!.parentId).toBeNull();

    pagehide();
    await flush();
    const puts = calls.filter((c) => c.method === "PUT");
    expect(puts.find((c) => c.url === "/api/doc/documents/1")!.body).toEqual({
      title: "Renamed",
      content: "<p>new aff</p>",
      baseVersions: ["<p>aff</p>", "<p>new aff</p>"].map(contentVersion),
    });
    expect(puts.find((c) => c.url === "/api/doc/documents/3")!.body).toEqual({ parentId: null });
    expect(puts[0].init!.keepalive).toBe(true);
    expect(ctx.unsaved).toBe(false);
  });

  it("puts a move the server refuses back, says why, and does not retry it", async () => {
    const { calls } = await mountLoaded([
      { method: "PUT", match: "/api/doc/documents/3", status: 400, respond: { error: "That folder no longer exists." } },
    ]);
    await act(async () => ctx.moveDocument(3, 99));
    expect(ctx.documents.find((d) => d.id === 3)!.parentId).toBe(99);

    pagehide();
    await flush();
    expect(ctx.documents.find((d) => d.id === 3)!.parentId).toBe(2);
    expect(ctx.saveRefusal).toBe("That move wasn't saved: That folder no longer exists. The file is back where it was.");
    expect(ctx.unsaved).toBe(false);
    expect(ctx.saveFailed).toBe(false);
    expect(calls.filter((c) => c.method === "PUT" && c.url === "/api/doc/documents/3")).toHaveLength(1);

    act(() => ctx.dismissSaveRefusal());
    expect(ctx.saveRefusal).toBeNull();
  });

  it("takes a file deleted elsewhere out of the tree and its tabs when its save answers 404", async () => {
    const { calls } = await mountLoaded([
      { method: "PUT", match: "/api/doc/documents/2", status: 404, respond: { error: "Document not found" } },
    ]);
    act(() => ctx.openDocument(3));
    act(() => ctx.openDocument(1));
    act(() => ctx.openDocument(2));
    act(() => ctx.updateTitle(2, "Renamed folder"));
    act(() => ctx.updateTitle(3, "Renamed child"));

    pagehide();
    await flush();
    // The folder and everything filed under it leave the tree; the rest stays.
    expect(ctx.documents.map((d) => d.id).sort()).toEqual([1, 5]);
    expect(ctx.openTabs).toEqual([1]);
    expect(ctx.activeId).toBeNull();
    expect(ctx.saveRefusal).toBe(
      "\u201cRenamed folder\u201d was deleted elsewhere, so it was removed from your files. Its last change wasn't saved.",
    );
    expect(ctx.unsaved).toBe(false);
    expect(ctx.saveFailed).toBe(false);
    // Not retried, and nothing is sent for the gone files afterwards.
    expect(calls.filter((c) => c.method === "PUT" && c.url === "/api/doc/documents/2")).toHaveLength(1);
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    const before = calls.length;
    pagehide();
    await flush();
    expect(calls.slice(before).filter((c) => c.method === "PUT")).toEqual([]);
  });

  it("keeps the edits of files deleted elsewhere as copies to download", async () => {
    await mountLoaded([
      { method: "PUT", match: "/api/doc/documents/2", status: 404, respond: { error: "Document not found" } },
    ]);
    act(() => ctx.openDocument(3));
    act(() => ctx.updateContent(3, "<p>child, edited</p>"));
    act(() => ctx.updateTitle(2, "Renamed folder"));
    expect(ctx.unsavedCopies).toEqual([]);

    pagehide();
    await flush();
    // The folder has no body; the child edited under it does. Grandchild 4 was
    // never edited here, so there is nothing of it to keep.
    expect(ctx.documents.map((d) => d.id).sort()).toEqual([1, 5]);
    expect(ctx.unsavedCopies).toEqual([{ id: 3, title: "Child", html: "<p>child, edited</p>" }]);

    let outcome: unknown;
    await act(async () => {
      outcome = await ctx.downloadUnsavedCopies();
    });
    expect(outcome).toEqual({ ok: true });
    expect(engine.htmlToDocxBytes).toHaveBeenCalledWith("<p>child, edited</p>");
    expect(anchorClicks).toEqual([{ href: "blob:fake", download: "Child.docx" }]);

    engine.htmlToDocxBytes.mockRejectedValueOnce(new Error("bad html"));
    await act(async () => {
      outcome = await ctx.downloadUnsavedCopies();
    });
    expect(outcome).toEqual({ ok: false, error: "Your copy of Child could not be downloaded (bad html)." });

    act(() => ctx.dismissSaveRefusal());
    expect(ctx.saveRefusal).toBeNull();
    expect(ctx.unsavedCopies).toEqual([]);
  });

  it("ignores the editor's last edit to a file that has already left the tree", async () => {
    const { calls } = await mountLoaded([
      { method: "PUT", match: "/api/doc/documents/1", status: 404, respond: { error: "Document not found" } },
    ]);
    act(() => ctx.openDocument(1));
    // The handler the editor holds for this file, called again as its tab closes.
    const lateEdit = ctx.updateContent;
    act(() => ctx.updateContent(1, "<p>typed here</p>"));
    pagehide();
    await flush();
    expect(ctx.documents.some((d) => d.id === 1)).toBe(false);
    expect(ctx.unsavedCopies).toHaveLength(1);
    const line = ctx.saveRefusal;
    const sent = calls.length;

    act(() => lateEdit(1, "<p>typed here, late</p>"));
    pagehide();
    await flush();
    expect(calls).toHaveLength(sent);
    expect(ctx.saveRefusal).toBe(line);
    expect(ctx.unsavedCopies).toHaveLength(1);
  });

  it("keeps a .cmir file's edit that was still waiting to be encoded when its save answered 404", async () => {
    await mountLoaded([
      { method: "PUT", match: "/api/doc/documents/5", status: 404, respond: { error: "Document not found" } },
    ]);
    act(() => ctx.openDocument(5));
    act(() => ctx.updateContent(5, "<p>new brief</p>"));
    act(() => ctx.updateTitle(5, "Brief v2.cmir"));
    pagehide();
    await flush();
    expect(ctx.documents.some((d) => d.id === 5)).toBe(false);
    expect(ctx.unsavedCopies).toEqual([{ id: 5, title: "Brief v2.cmir", html: "<p>new brief</p>" }]);
    await act(async () => {
      await ctx.downloadUnsavedCopies();
    });
    expect(anchorClicks.at(-1)!.download).toBe("Brief v2.docx");
  });

  it("adds the file another device's text was kept as, and says so", async () => {
    const otherVersion = doc({ id: 77, title: "Case (other version)", content: "<p>from the laptop</p>" });
    const saved = () =>
      new Response(JSON.stringify({ id: 1, otherVersion }), {
        headers: { "content-type": "application/json", "x-other-version": "77" },
      });
    await mountLoaded([{ method: "PUT", match: "/api/doc/documents/1", respond: saved }]);
    act(() => ctx.updateContent(1, "<p>from the phone</p>"));
    pagehide();
    await flush();
    expect(ctx.documents.find((d) => d.id === 77)?.content).toBe("<p>from the laptop</p>");
    expect(ctx.documents.find((d) => d.id === 1)?.content).toBe("<p>from the phone</p>");
    expect(ctx.saveRefusal).toBe(
      "“Case” was also changed on another device or tab. This tab's version was saved, and the other one was kept as “Case (other version)”.",
    );
    expect(ctx.unsaved).toBe(false);
  });

  it("drops the kept copies when a later refusal replaces the 404's line", async () => {
    await mountLoaded([
      { method: "PUT", match: "/api/doc/documents/1", status: 404, respond: { error: "Document not found" } },
      { method: "PUT", match: "/api/doc/documents/3", status: 400, respond: { error: "No." } },
    ]);
    act(() => ctx.updateContent(1, "<p>aff, edited</p>"));
    pagehide();
    await flush();
    expect(ctx.unsavedCopies).toHaveLength(1);

    await act(async () => ctx.moveDocument(3, 99));
    pagehide();
    await flush();
    expect(ctx.saveRefusal).toBe("That move wasn't saved: No. The file is back where it was.");
    expect(ctx.unsavedCopies).toEqual([]);
  });

  it("puts a refused second move back to the folder the first one saved", async () => {
    let n = 0;
    await mountLoaded([
      { method: "PUT", match: "/api/doc/documents/3", respond: () => (++n === 1 ? { ok: true } : jsonResponse({ error: "No." }, 400)) },
    ]);
    await act(async () => ctx.moveDocument(3, null));
    pagehide();
    await flush();
    await act(async () => ctx.moveDocument(3, 4));
    pagehide();
    await flush();
    expect(ctx.documents.find((d) => d.id === 3)!.parentId).toBeNull();
  });

  it("re-encodes a .cmir edit synchronously when the page goes away", async () => {
    const { calls } = await mountLoaded();
    act(() => ctx.updateContent(5, "<p>first</p>"));
    act(() => ctx.updateContent(5, "<p>edited</p>"));
    // The live HTML wins over the stored copy.
    expect(ctx.documentHtml(ctx.documents.find((d) => d.id === 5)!)).toBe("<p>edited</p>");

    act(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await flush();
    expect(engine.htmlToStoredCmirSync).toHaveBeenCalledTimes(1);
    expect(engine.htmlToStoredCmirSync).toHaveBeenCalledWith("<p>edited</p>");
    expect(calls.find((c) => c.method === "PUT")!.body).toEqual({
      content: "cmirSync(<p>edited</p>)",
      baseVersions: ["H4sIAAAAAAAA", "cmirSync(<p>edited</p>)"].map(contentVersion),
    });
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  });

  it("re-encodes a .cmir edit after its debounce", async () => {
    await mountLoaded();
    act(() => ctx.updateContent(5, "<p>debounced</p>"));
    await vi.waitFor(() => expect(ctx.documents.find((d) => d.id === 5)!.content).toBe("cmir(<p>debounced</p>)"), { timeout: 3000 });
    expect(engine.htmlToStoredCmir).toHaveBeenCalledWith("<p>debounced</p>");
  });

  it("converts stored rows to HTML through the engine", async () => {
    await mountLoaded();
    expect(ctx.documentHtml(DOCS[0])).toBe("<p>html:<p>aff</p></p>");
    expect(engine.storedContentToHtml).toHaveBeenCalledWith(DOCS[0]);
  });

  it("downloads an owned document as .docx", async () => {
    await mountLoaded();
    let outcome: unknown;
    await act(async () => {
      outcome = await ctx.downloadDocument(5);
    });
    expect(outcome).toEqual({ ok: true });
    expect(anchorClicks).toEqual([{ href: "blob:fake", download: "Brief.docx" }]);
    expect(engine.htmlToDocxBytes).toHaveBeenCalledWith("<p>html:H4sIAAAAAAAA</p>");

    await act(async () => {
      outcome = await ctx.downloadDocument(2);
    });
    expect(outcome).toEqual({ ok: false, error: "That file could not be found." });

    engine.htmlToDocxBytes.mockRejectedValueOnce(new Error("bad html"));
    await act(async () => {
      outcome = await ctx.downloadDocument(1);
    });
    expect(outcome).toEqual({ ok: false, error: "Case could not be downloaded (bad html)." });
  });

  it("downloads a topic starter as .docx", async () => {
    await mountLoaded();
    const item = { id: 800, title: "Topic.cmir", isFolder: false, content: "c", format: "cmir" } as unknown as TopicStarterItem;
    let outcome: unknown;
    await act(async () => {
      outcome = await ctx.downloadTopicDocument(item);
    });
    expect(outcome).toEqual({ ok: true });
    expect(anchorClicks.at(-1)!.download).toBe("Topic.docx");

    await act(async () => {
      outcome = await ctx.downloadTopicDocument({ ...item, isFolder: true } as TopicStarterItem);
    });
    expect(outcome).toEqual({ ok: false, error: "That file could not be found." });

    engine.htmlToDocxBytes.mockRejectedValueOnce("boom");
    await act(async () => {
      outcome = await ctx.downloadTopicDocument({ ...item, title: "" } as TopicStarterItem);
    });
    expect(outcome).toEqual({ ok: false, error: "This file could not be downloaded (boom)." });
  });

  it("imports files as .cmir rows and reports the ones that fail", async () => {
    let nextId = 100;
    const { calls } = await mountLoaded([
      { method: "POST", match: "/api/doc/documents", once: true, respond: () => doc({ id: nextId++, title: "a.docx" }) },
      { method: "POST", match: "/api/doc/documents", respond: {}, status: 507 },
    ]);
    engine.fileToStoredCmir.mockImplementationOnce(async (file: File) => ({ title: file.name, content: "cmir-a", format: "cmir" }));
    engine.fileToStoredCmir.mockImplementationOnce(async () => {
      throw new DebateEditorImportError("b.pdf is not a supported file type.");
    });

    let outcome: Awaited<ReturnType<ReasonDocsContextValue["importFiles"]>> | undefined;
    await act(async () => {
      outcome = await ctx.importFiles([new File(["a"], "a.docx"), new File(["b"], "b.pdf"), new File(["c"], "c.docx")], 2);
    });
    expect(outcome!.created.map((d) => [d.id, d.format])).toEqual([[100, "cmir"]]);
    expect(outcome!.failures).toEqual([
      "b.pdf is not a supported file type.",
      "c.docx could not be uploaded (the server refused it (507)).",
    ]);
    expect(calls.filter((c) => c.method === "POST")[0].body).toEqual({ title: "a.docx", content: "cmir-a", format: "cmir", parentId: 2, isFolder: false });
    expect(ctx.activeId).toBe(100);
    expect(ctx.documents[0].id).toBe(100);
    expect(ctx.importing).toBe(false);

    let empty: unknown;
    await act(async () => {
      empty = await ctx.importFiles([]);
    });
    expect(empty).toEqual({ created: [], failures: [] });
  });

  it("opens a public file by path and selects topic documents", async () => {
    await mountLoaded();
    act(() => ctx.openDocument(1));
    let found: boolean | undefined;
    await act(async () => {
      found = await ctx.openPublicByRef("Camp/Linked");
    });
    expect(found).toBe(true);
    expect(ctx.topicDocument).toMatchObject({ id: 900 });
    expect(ctx.activeId).toBeNull();
    expect(ctx.topicItems.map((t) => t.id)).toEqual([800, 900]);

    // Opening the same file again does not duplicate it in the catalogue.
    await act(async () => {
      await ctx.openPublicByRef("Camp/Linked");
    });
    expect(ctx.topicItems.map((t) => t.id)).toEqual([800, 900]);

    act(() => ctx.selectTab(1));
    expect(ctx.topicDocument).toBeNull();
  });

  it("paints the tree from the stored file index, then loads a file's content when opened", async () => {
    const index = {
      version: 3,
      generatedAt: "2026-11-03T06:00:00.000Z",
      count: 2,
      items: [
        { id: 700, title: "Aff", parentId: null, isFolder: true, tags: "[]", year: null },
        { id: 701, title: "Deep file", parentId: 700, isFolder: false, tags: "[]", year: 2026, format: "cmir" },
      ],
    };
    localStorage.setItem("debate-ai:topic-starters:file-index", JSON.stringify(index));
    try {
      const { calls } = routes([
        { method: "GET", match: "/api/topic-starters/file-index", respond: index },
        {
          method: "GET",
          match: "/api/topic-starters/by-path?path=701",
          respond: { item: { id: 701, title: "Deep file", parentId: 700, isFolder: false, content: "deep", format: "cmir", tags: "[]" } },
        },
      ]);
      mount(
        <ReasonDocsProvider>
          <Probe />
        </ReasonDocsProvider>,
      );
      act(() => ctx.ensureLoaded());
      // Before any request answers, the whole tree is already there.
      expect(ctx.topicItems.map((t) => t.id)).toEqual([700, 701]);
      expect(ctx.topicItems[1]).toMatchObject({ content: "", indexOnly: true });
      await flush();
      expect(ctx.topicItems.map((t) => t.id)).toEqual([800, 700, 701]);

      act(() => ctx.selectTopicDocument(ctx.topicItems.find((t) => t.id === 701)!));
      await flush();
      expect(calls.some((c) => c.url === "/api/topic-starters/by-path?path=701")).toBe(true);
      expect(ctx.topicDocument).toMatchObject({ id: 701, content: "deep" });
      expect(ctx.topicItems.find((t) => t.id === 701)).toMatchObject({ content: "deep" });
      expect(ctx.topicItems.find((t) => t.id === 701)?.indexOnly).toBeUndefined();
    } finally {
      localStorage.removeItem("debate-ai:topic-starters:file-index");
    }
  });

  it("ignores a slower by-path for an earlier Topic Starter click", async () => {
    const index = {
      version: 3,
      generatedAt: "2026-11-03T06:00:00.000Z",
      count: 3,
      items: [
        { id: 700, title: "Aff", parentId: null, isFolder: true, tags: "[]", year: null },
        { id: 701, title: "First", parentId: 700, isFolder: false, tags: "[]", year: 2026, format: "cmir" },
        { id: 702, title: "Second", parentId: 700, isFolder: false, tags: "[]", year: 2026, format: "cmir" },
      ],
    };
    localStorage.setItem("debate-ai:topic-starters:file-index", JSON.stringify(index));
    let releaseFirst: (body: unknown) => void = () => {};
    const firstBody = new Promise<unknown>((resolve) => {
      releaseFirst = resolve;
    });
    try {
      routes([
        { method: "GET", match: "/api/topic-starters/file-index", respond: index },
        {
          method: "GET",
          match: "/api/topic-starters/by-path?path=701",
          respond: () => firstBody,
        },
        {
          method: "GET",
          match: "/api/topic-starters/by-path?path=702",
          respond: {
            item: { id: 702, title: "Second", parentId: 700, isFolder: false, content: "second", format: "cmir", tags: "[]" },
          },
        },
      ]);
      mount(
        <ReasonDocsProvider>
          <Probe />
        </ReasonDocsProvider>,
      );
      act(() => ctx.ensureLoaded());
      await flush();

      act(() => ctx.selectTopicDocument(ctx.topicItems.find((t) => t.id === 701)!));
      act(() => ctx.selectTopicDocument(ctx.topicItems.find((t) => t.id === 702)!));
      await flush();
      expect(ctx.topicDocument).toMatchObject({ id: 702, content: "second" });

      await act(async () => {
        releaseFirst({
          item: { id: 701, title: "First", parentId: 700, isFolder: false, content: "first", format: "cmir", tags: "[]" },
        });
        await flush();
      });
      // The later click wins — the late first response must not reopen First.
      expect(ctx.topicDocument).toMatchObject({ id: 702, content: "second" });
    } finally {
      localStorage.removeItem("debate-ai:topic-starters:file-index");
    }
  });

  it("shows My Files without waiting for the Topic Starters catalogue", async () => {
    const index = {
      version: 2,
      generatedAt: "2026-11-15T00:00:00.000Z",
      count: 1,
      items: [{ id: 70, title: "Cached case", parentId: null, isFolder: false, format: "html", updatedAt: 0 }],
    };
    localStorage.setItem("debate-ai:my-files:file-index", JSON.stringify(index));
    let releaseCatalogue: () => void = () => {};
    const catalogue = new Promise<{ items: [] }>((resolve) => {
      releaseCatalogue = () => resolve({ items: [] });
    });
    const { calls } = mockFetch([
      { method: "GET", match: "/api/doc/documents/file-index", respond: index },
      { method: "GET", match: "/api/topic-starters", respond: () => catalogue },
    ]);
    mount(
      <ReasonDocsProvider>
        <Probe />
      </ReasonDocsProvider>,
    );
    act(() => ctx.ensureLoaded());
    // Painted from localStorage, synchronously, and not hidden behind a spinner.
    expect(ctx.documents.map((d) => d.title)).toEqual(["Cached case"]);
    expect(ctx.filesLoading).toBe(false);
    // The update check is the first request, sent before any local read.
    expect(calls[0]?.url).toBe("/api/doc/documents/file-index");
    await flush();
    expect(ctx.loading).toBe(true);
    expect(ctx.filesLoading).toBe(false);
    releaseCatalogue();
    await flush();
    expect(ctx.loading).toBe(false);
  });

  it("keeps the painted tree and asks for no full list when the index answers 503 busy", async () => {
    const index = {
      version: 2,
      generatedAt: "2026-11-30T07:48:59.000Z",
      count: 1,
      items: [{ id: 70, title: "Cached case", parentId: null, isFolder: false, format: "html", updatedAt: 0 }],
    };
    localStorage.setItem("debate-ai:my-files:file-index", JSON.stringify(index));
    const { calls } = mockFetch([
      { method: "GET", match: "/api/doc/documents/file-index", status: 503, respond: { error: "busy", busy: true } },
      { method: "GET", match: "/api/doc/documents", respond: DOCS },
      { method: "GET", match: "/api/topic-starters", respond: { items: [] } },
    ]);
    mount(
      <ReasonDocsProvider>
        <Probe />
      </ReasonDocsProvider>,
    );
    act(() => ctx.ensureLoaded());
    await flush();
    expect(ctx.documents.map((d) => d.title)).toEqual(["Cached case"]);
    expect(ctx.filesLoading).toBe(false);
    expect(calls.some((c) => c.url === "/api/doc/documents")).toBe(false);
  });

  it("clears filesLoading once the first sync answers when nothing was cached", async () => {
    let releaseCatalogue: () => void = () => {};
    const catalogue = new Promise<{ items: [] }>((resolve) => {
      releaseCatalogue = () => resolve({ items: [] });
    });
    mockFetch([
      { method: "GET", match: "/api/doc/documents", respond: [] },
      { method: "GET", match: "/api/topic-starters", respond: () => catalogue },
    ]);
    mount(
      <ReasonDocsProvider>
        <Probe />
      </ReasonDocsProvider>,
    );
    act(() => ctx.ensureLoaded());
    expect(ctx.filesLoading).toBe(true);
    await flush();
    expect(ctx.filesLoading).toBe(false);
    expect(ctx.loading).toBe(true);
    releaseCatalogue();
    await flush();
  });

  it("paints My Files from the stored index and loads a file's content before opening it", async () => {
    const index = {
      version: 2,
      generatedAt: "2026-11-03T06:00:00.000Z",
      count: 2,
      items: [
        { id: 60, title: "Mine", parentId: null, isFolder: true, updatedAt: 0 },
        { id: 61, title: "My case", parentId: 60, isFolder: false, format: "html", updatedAt: 0 },
      ],
    };
    localStorage.setItem("debate-ai:my-files:file-index", JSON.stringify(index));
    const { calls } = mockFetch([
      // Offline for the list: the tree keeps the local copy instead of emptying.
      { method: "GET", match: "/api/doc/documents/61", respond: doc({ id: 61, title: "My case", parentId: 60, content: "<p>mine</p>" }) },
      { method: "GET", match: "/api/doc/documents", respond: () => Promise.reject(new Error("offline")) },
      { method: "GET", match: "/api/topic-starters", respond: { items: [] } },
      { method: "PUT", match: "/api/doc/documents/", respond: { ok: true } },
    ]);
    mount(
      <ReasonDocsProvider>
        <Probe />
      </ReasonDocsProvider>,
    );
    act(() => ctx.ensureLoaded());
    expect(ctx.documents.map((d) => d.id)).toEqual([60, 61]);
    expect(ctx.documents[1]).toMatchObject({ content: "", indexOnly: true });
    await flush();
    expect(ctx.documents.map((d) => d.id)).toEqual([60, 61]);

    // An edit reaching a row whose content isn't loaded is never saved.
    act(() => ctx.updateContent(61, "<p>blank</p>"));
    act(() => ctx.openDocument(61));
    expect(ctx.activeId).toBeNull();
    await flush();
    expect(calls.some((c) => c.url === "/api/doc/documents/61" && c.method === "GET")).toBe(true);
    expect(ctx.activeId).toBe(61);
    expect(ctx.documents.find((d) => d.id === 61)).toMatchObject({ content: "<p>mine</p>" });
    pagehide();
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  describe("opening a file known only from the My Files index", () => {
    const index = {
      version: 2,
      generatedAt: "2026-11-03T06:00:00.000Z",
      count: 4,
      items: [
        { id: 70, title: "Gone folder", parentId: null, isFolder: true, updatedAt: 0 },
        { id: 71, title: "Gone case", parentId: 70, isFolder: false, format: "html", updatedAt: 0 },
        { id: 72, title: "Filed under it", parentId: 71, isFolder: false, format: "html", updatedAt: 0 },
        { id: 73, title: "Kept", parentId: null, isFolder: false, format: "html", updatedAt: 0 },
      ],
    };

    function mountIndexed(file71: Route["respond"], status?: number) {
      localStorage.setItem("debate-ai:my-files:file-index", JSON.stringify(index));
      const fetchMock = mockFetch([
        { method: "GET", match: "/api/doc/documents/71", status, respond: file71 },
        { method: "GET", match: "/api/doc/documents", respond: () => Promise.reject(new Error("offline")) },
        { method: "GET", match: "/api/topic-starters", respond: { items: [] } },
        { method: "PUT", match: "/api/doc/documents/", respond: { ok: true } },
        { method: "DELETE", match: "/api/doc/documents/", respond: { ok: true } },
      ]);
      mount(
        <ReasonDocsProvider>
          <Probe />
        </ReasonDocsProvider>,
      );
      act(() => ctx.ensureLoaded());
      return fetchMock;
    }

    it("takes a file deleted elsewhere out of the tree when reading it answers 404", async () => {
      const { calls } = mountIndexed({ error: "Document not found" }, 404);
      await flush();
      expect(ctx.documents.map((d) => d.id)).toEqual([70, 71, 72, 73]);

      act(() => ctx.openDocument(71));
      await flush();
      // The file and what is filed under it leave; its folder and the rest stay.
      expect(ctx.documents.map((d) => d.id)).toEqual([70, 73]);
      expect(ctx.openTabs).toEqual([]);
      expect(ctx.activeId).toBeNull();
      expect(ctx.saveRefusal).toBe("\u201cGone case\u201d was deleted elsewhere, so it was removed from your files.");
      // The row is already gone: nothing is deleted or saved for it.
      expect(calls.some((c) => c.method === "DELETE")).toBe(false);
      pagehide();
      expect(calls.some((c) => c.method === "PUT")).toBe(false);
    });

    it("keeps a file it couldn't read and says why instead of doing nothing", async () => {
      mountIndexed(() => Promise.reject(new Error("offline")));
      await flush();
      act(() => ctx.openDocument(71));
      await flush();
      expect(ctx.documents.map((d) => d.id)).toEqual([70, 71, 72, 73]);
      expect(ctx.activeId).toBeNull();
      expect(ctx.saveRefusal).toBe("\u201cGone case\u201d couldn't be opened. Check your connection and try again.");
    });

    it("does not treat a server error as a deleted file", async () => {
      mountIndexed({ error: "boom" }, 500);
      await flush();
      act(() => ctx.openDocument(71));
      await flush();
      expect(ctx.documents.map((d) => d.id)).toEqual([70, 71, 72, 73]);
      expect(ctx.saveRefusal).toMatch(/couldn't be opened/);
    });
  });

  describe("checking My Files for updates", () => {
    const T1 = "2026-11-01T10:00:00.000Z";
    const T2 = "2026-11-08T10:00:00.000Z";
    function cacheWith(rows: ReasonDocument[]): Map<number, CachedDocument> {
      const store = new Map<number, CachedDocument>(rows.map((row) => [row.id, { ...row, cachedAt: 1 }]));
      const backend: MyFilesBackend = {
        getAll: async () => [...store.values()],
        get: async (id) => store.get(id) ?? null,
        put: async (list) => {
          for (const row of list) store.set(row.id, row);
        },
        remove: async (ids) => {
          for (const id of ids) store.delete(id);
        },
        clear: async () => store.clear(),
      };
      configureMyFilesCache(backend);
      return store;
    }
    function serverIndex(items: Array<Record<string, unknown>>) {
      return { version: 2, generatedAt: T2, count: items.length, items };
    }
    afterEach(() => configureMyFilesCache(null));

    it("downloads nothing when the cached files match the server's index", async () => {
      cacheWith([doc({ id: 1, title: "Case", content: "<p>aff</p>", updatedAt: T1 })]);
      const { calls } = mockFetch([
        {
          method: "GET",
          match: "/api/doc/documents/file-index",
          respond: serverIndex([
            { id: 1, title: "Case renamed", parentId: null, isFolder: false, format: "html", updatedAt: T1 },
            { id: 2, title: "Folder", parentId: null, isFolder: true, updatedAt: T1 },
          ]),
        },
        { method: "GET", match: "/api/topic-starters", respond: { items: [] } },
      ]);
      mount(
        <ReasonDocsProvider>
          <Probe />
        </ReasonDocsProvider>,
      );
      act(() => ctx.ensureLoaded());
      await flush();
      expect(calls.filter((c) => c.url.startsWith("/api/doc/documents")).map((c) => c.url)).toEqual([
        "/api/doc/documents/file-index",
      ]);
      expect(ctx.documents.find((d) => d.id === 1)).toMatchObject({ title: "Case renamed", content: "<p>aff</p>" });
      expect(ctx.documents.find((d) => d.id === 1)).not.toHaveProperty("indexOnly");
      expect(ctx.documents.find((d) => d.id === 2)).toMatchObject({ isFolder: true });
      const stored = JSON.parse(localStorage.getItem("debate-ai:my-files:file-index") ?? "null");
      expect(stored.items.map((row: { id: number }) => row.id)).toEqual([1, 2]);
    });

    it("fetches only the files that changed elsewhere and drops deleted ones", async () => {
      const store = cacheWith([
        doc({ id: 1, title: "Case", content: "<p>old</p>", updatedAt: T1 }),
        doc({ id: 3, title: "Same", content: "<p>same</p>", updatedAt: T1 }),
        doc({ id: 9, title: "Deleted", content: "<p>gone</p>", updatedAt: T1 }),
      ]);
      const { calls } = mockFetch([
        {
          method: "GET",
          match: "/api/doc/documents/file-index",
          respond: serverIndex([
            { id: 1, title: "Case", parentId: null, isFolder: false, format: "html", updatedAt: T2 },
            { id: 3, title: "Same", parentId: null, isFolder: false, format: "html", updatedAt: T1 },
          ]),
        },
        { method: "GET", match: "/api/doc/documents/1", respond: doc({ id: 1, title: "Case", content: "<p>new</p>", updatedAt: T2 }) },
        { method: "GET", match: "/api/topic-starters", respond: { items: [] } },
      ]);
      mount(
        <ReasonDocsProvider>
          <Probe />
        </ReasonDocsProvider>,
      );
      act(() => ctx.ensureLoaded());
      await flush();
      expect(calls.filter((c) => c.url.startsWith("/api/doc/documents")).map((c) => c.url)).toEqual([
        "/api/doc/documents/file-index",
        "/api/doc/documents/1",
      ]);
      expect(ctx.documents.map((d) => [d.id, d.content])).toEqual([
        [1, "<p>new</p>"],
        [3, "<p>same</p>"],
      ]);
      expect(store.get(1)?.content).toBe("<p>new</p>");
      expect(store.has(9)).toBe(false);
    });
  });

  describe("keeping My Files to one account", () => {
    const KEY = "debate-ai:my-files:file-index";
    function storeIndexFor(owner: string, items: Array<Record<string, unknown>>) {
      localStorage.setItem(KEY, JSON.stringify({ version: 2, generatedAt: "", count: items.length, items, owner }));
    }
    const SECRET = [{ id: 70, title: "Alice's case", parentId: null, isFolder: false, format: "html", updatedAt: 0 }];
    function serverFor(rows: Array<Record<string, unknown>>) {
      return mockFetch([
        { method: "GET", match: "/api/doc/documents/file-index", respond: { version: 2, generatedAt: "", count: rows.length, items: rows } },
        { method: "GET", match: "/api/topic-starters", respond: { items: [] } },
      ]);
    }
    let setSession: (session: ReasonSession) => void = () => {};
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
    afterEach(() => configureMyFilesCache(null));

    it("does not paint another account's stored files", async () => {
      storeIndexFor("alice", SECRET);
      serverFor([{ id: 80, title: "Bob's case", parentId: null, isFolder: false, format: "html", updatedAt: 0 }]);
      mount(<Host initial={as("bob")} />);
      act(() => ctx.ensureLoaded());
      expect(ctx.documents).toEqual([]);
      await flush();
      expect(ctx.documents.map((d) => d.id)).toEqual([80]);
      expect(JSON.parse(localStorage.getItem(KEY) ?? "null")).toMatchObject({ owner: "bob" });
    });

    it("paints the stored files for their own account before the server answers", async () => {
      storeIndexFor("alice", SECRET);
      serverFor(SECRET);
      mount(<Host initial={as("alice")} />);
      act(() => ctx.ensureLoaded());
      expect(ctx.documents.map((d) => d.id)).toEqual([70]);
    });

    it("wipes the painted files and loads the new account's when the session turns out to be someone else", async () => {
      storeIndexFor("alice", SECRET);
      const cleared = vi.fn();
      configureMyFilesCache({
        getAll: async () => [],
        get: async () => null,
        put: async () => {},
        remove: async () => {},
        clear: async () => cleared(),
      });
      serverFor([{ id: 80, title: "Bob's case", parentId: null, isFolder: false, format: "html", updatedAt: 0 }]);
      mount(<Host initial={{ isLoading: true, isAuthenticated: false, user: null }} />);
      act(() => ctx.ensureLoaded());
      // Session still loading: the stored copy paints optimistically.
      expect(ctx.documents.map((d) => d.id)).toEqual([70]);
      await flush();
      act(() => setSession(as("bob")));
      await flush();
      expect(cleared).toHaveBeenCalled();
      expect(ctx.documents.map((d) => d.id)).toEqual([80]);
      expect(JSON.parse(localStorage.getItem(KEY) ?? "null")).toMatchObject({ owner: "bob" });
    });
  });

  it("stores the My Files index in localStorage after loading", async () => {
    await mountLoaded();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    const stored = JSON.parse(localStorage.getItem("debate-ai:my-files:file-index") ?? "null");
    expect(stored).toMatchObject({ version: 2, count: DOCS.length });
    expect(stored.items.map((row: { id: number }) => row.id)).toEqual(DOCS.map((d) => d.id));
    expect(stored.items[0]).not.toHaveProperty("content");
  });

  it("reports when a public path is unknown or the lookup fails", async () => {
    await mountLoaded([
      { match: "path=missing", respond: {}, status: 404 },
      { match: "path=empty", respond: {} },
      { match: "path=throws", respond: () => Promise.reject(new Error("offline")) },
    ]);
    for (const ref of ["missing", "empty", "throws"]) {
      let found: boolean | undefined;
      await act(async () => {
        found = await ctx.openPublicByRef(ref);
      });
      expect(found).toBe(false);
    }
  });
});

describe("moving files between Files and Topic Starters", () => {
  const TOPICS = [
    { id: 70, title: "Energy", content: "", parentId: null, isFolder: true, tags: "[]" },
    { id: 71, title: "Solar Aff", content: "H4sIcmir", format: "cmir", parentId: 70, isFolder: false, tags: "[]" },
    { id: 72, title: "Wind", content: "", parentId: 70, isFolder: true, tags: "[]" },
    { id: 73, title: "Offshore", content: "<p>wind</p>", format: "html", parentId: 72, isFolder: false, tags: "[]" },
  ];

  function creating(startId: number): Route {
    let nextId = startId;
    return {
      method: "POST",
      match: "/api/doc/documents",
      respond: (call: FetchCall) => {
        const body = call.body as Partial<ReasonDocument>;
        return doc({ ...body, id: nextId++ });
      },
    };
  }

  it("copies a topic starter folder and everything in it into the reader's files", async () => {
    const { calls } = await mountLoaded([
      { method: "GET", match: "/api/topic-starters", respond: { items: TOPICS } },
      creating(100),
    ]);
    let result: Awaited<ReturnType<ReasonDocsContextValue["copyTopicToDocuments"]>> | undefined;
    await act(async () => {
      result = await ctx.copyTopicToDocuments(ctx.topicItems.find((t) => t.id === 70)!, 2);
    });
    expect(result?.ok).toBe(true);
    const posts = calls.filter((c) => c.method === "POST").map((c) => c.body);
    // Parents before children, each child re-pointed at its new parent, and
    // the stored format kept so a `.cmir` stays a `.cmir`.
    expect(posts).toEqual([
      { title: "Energy", content: "", parentId: 2, isFolder: true },
      { title: "Solar Aff", content: "H4sIcmir", format: "cmir", parentId: 100, isFolder: false },
      { title: "Wind", content: "", parentId: 100, isFolder: true },
      { title: "Offshore", content: "<p>wind</p>", format: "html", parentId: 102, isFolder: false },
    ]);
    expect(ctx.documents.filter((d) => d.id >= 100).map((d) => d.title).sort()).toEqual(["Energy", "Offshore", "Solar Aff", "Wind"]);
  });

  it("reports a copy the server refuses, keeping what was already written", async () => {
    await mountLoaded([
      { method: "GET", match: "/api/topic-starters", respond: { items: TOPICS } },
      { method: "POST", match: "/api/doc/documents", once: true, respond: () => doc({ id: 200, title: "Energy", isFolder: true }) },
      { method: "POST", match: "/api/doc/documents", respond: {}, status: 507 },
    ]);
    let result: Awaited<ReturnType<ReasonDocsContextValue["copyTopicToDocuments"]>> | undefined;
    await act(async () => {
      result = await ctx.copyTopicToDocuments(ctx.topicItems.find((t) => t.id === 70)!);
    });
    expect(result).toEqual({ ok: false, error: "Energy could not be copied (the server refused it (507))." });
    expect(ctx.documents.some((d) => d.id === 200)).toBe(true);
  });

  it("duplicates a file next to itself, or into another folder", async () => {
    const { calls } = await mountLoaded([creating(300)]);
    await act(async () => {
      await ctx.duplicateDocument(3);
    });
    expect(calls.at(-1)!.body).toEqual({ title: "Child copy", content: "<p>child</p>", format: "html", parentId: 2, isFolder: false });
    await act(async () => {
      await ctx.duplicateDocument(1, null);
    });
    expect(calls.at(-1)!.body).toMatchObject({ title: "Case copy", parentId: null });
    let missing: Awaited<ReturnType<ReasonDocsContextValue["duplicateDocument"]>> | undefined;
    await act(async () => {
      missing = await ctx.duplicateDocument(999);
    });
    expect(missing).toEqual({ ok: false, error: "That file could not be found." });
  });

  it("submits a file to Topic Starters: applied for staff, pending for everyone else", async () => {
    const { calls } = await mountLoaded([
      { method: "POST", match: "/api/topic-starters/changes", once: true, respond: { status: "applied" } },
      {
        method: "GET",
        match: "/api/topic-starters",
        respond: { items: [{ id: 500, title: "Case", content: "<p>aff</p>", format: "html", parentId: 70, isFolder: false, tags: "[]" }] },
      },
      { method: "POST", match: "/api/topic-starters/changes", once: true, respond: { status: "pending", id: 9 }, status: 202 },
      { method: "POST", match: "/api/topic-starters/changes", respond: { error: "Sign in to suggest changes to Topic Starters." }, status: 401 },
    ]);
    let published: Awaited<ReturnType<ReasonDocsContextValue["publishToTopics"]>> | undefined;
    await act(async () => {
      published = await ctx.publishToTopics(1, 70);
    });
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({
      kind: "submit",
      title: "Case",
      content: "<p>aff</p>",
      format: "html",
      parentId: 70,
      year: null,
    });
    expect(published).toEqual({ ok: true, pending: false, title: "Case" });
    // Applied: the catalogue is re-read rather than patched locally.
    expect(ctx.topicItems.some((t) => t.id === 500)).toBe(true);

    await act(async () => {
      published = await ctx.publishToTopics(1);
    });
    expect(published).toEqual({ ok: true, pending: true, title: "Case" });

    await act(async () => {
      published = await ctx.publishToTopics(1);
    });
    expect(published).toMatchObject({ ok: false, error: expect.stringContaining("Sign in") });

    await act(async () => {
      published = await ctx.publishToTopics(2);
    });
    expect(published).toEqual({ ok: false, error: "Only a file can be added to Topic Starters." });
  });

  it("sends moves, renames, deletes and new folders as change requests", async () => {
    const { calls } = await mountLoaded([
      { method: "POST", match: "/api/topic-starters/changes", respond: { status: "pending", id: 1 }, status: 202 },
      { method: "GET", match: "/api/topic-starters", respond: { items: TOPICS } },
    ]);
    let outcome: Awaited<ReturnType<ReasonDocsContextValue["moveTopicStarter"]>> | undefined;
    await act(async () => {
      outcome = await ctx.moveTopicStarter(71, null);
    });
    expect(outcome).toEqual({ ok: true, pending: true });
    await act(async () => {
      await ctx.renameTopicStarter(71, "  Solar 1AC ");
      await ctx.deleteTopicStarter(70);
      await ctx.createTopicFolder("Neg", null);
    });
    const posts = calls.filter((c) => c.method === "POST").map((c) => c.body);
    expect(posts).toEqual([
      { kind: "move", itemId: 71, parentId: null },
      { kind: "rename", itemId: 71, title: "Solar 1AC" },
      { kind: "delete", itemId: 70 },
      { kind: "create-folder", title: "Neg", parentId: null },
    ]);

    // Refused client-side without a request: a folder into its own subtree,
    // a no-op move, and an id the catalogue doesn't have.
    await act(async () => {
      outcome = await ctx.moveTopicStarter(70, 72);
    });
    expect(outcome).toEqual({ ok: false, error: "A folder cannot be moved into its own subtree." });
    await act(async () => {
      outcome = await ctx.moveTopicStarter(71, 70);
    });
    expect(outcome).toEqual({ ok: true, pending: false });
    await act(async () => {
      outcome = await ctx.deleteTopicStarter(999);
    });
    expect(outcome).toEqual({ ok: false, error: "That topic starter could not be found." });
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(4);
  });

  it("asks the organizer for a proposal without applying it", async () => {
    const change = { kind: "reorganize", assignments: [{ itemId: 71, side: "aff", type: "case" }] };
    const { calls } = await mountLoaded([
      { method: "POST", match: "/api/topic-starters/organize", once: true, respond: { change, summary: "Organize 1 file by argument (Aff/Case 1)", moves: 1 } },
      { method: "POST", match: "/api/topic-starters/organize", respond: { error: "AI features are not configured on the server." }, status: 503 },
    ]);
    let outcome: Awaited<ReturnType<ReasonDocsContextValue["organizeTopicStarters"]>> | undefined;
    await act(async () => {
      outcome = await ctx.organizeTopicStarters();
    });
    expect(outcome).toEqual({ ok: true, change, summary: "Organize 1 file by argument (Aff/Case 1)", moves: 1 });
    expect(calls.some((c) => c.url.includes("/changes"))).toBe(false);
    await act(async () => {
      outcome = await ctx.organizeTopicStarters();
    });
    expect(outcome).toEqual({ ok: false, error: "AI features are not configured on the server." });
  });

  it("adds nothing to the tree when the server refuses a new document", async () => {
    await mountLoaded([{ method: "POST", match: "/api/doc/documents", respond: { error: "quota" }, status: 429 }]);
    const before = ctx.documents.length;
    let created: boolean | undefined;
    await act(async () => {
      created = await ctx.createDocument();
    });
    expect(created).toBe(false);
    expect(ctx.documents.length).toBe(before);
    expect(ctx.activeId).toBeNull();
    expect(ctx.saveRefusal).toBe("The new file wasn't created. quota.");
  });

  it("says when a new folder got no answer from the server", async () => {
    await mountLoaded([
      { method: "POST", match: "/api/doc/documents", respond: () => Promise.reject(new TypeError("offline")) },
    ]);
    await act(async () => {
      expect(await ctx.createDocument(null, true)).toBe(false);
    });
    expect(ctx.saveRefusal).toBe("The new folder wasn't created. Check your connection and try again.");
  });
});
