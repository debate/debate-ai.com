/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { TopicStarterLibraryTree } from "../../../src/components/admin/topic-starters/TopicStarterLibraryTree";
import {
  allByText,
  bodyText,
  button,
  change,
  cleanup,
  click,
  clickAsync,
  flush,
  installDomShims,
  jsonResponse,
  keyDown,
  mockFetch,
  mount,
} from "../../helpers/dom";

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const LIST = "/api/admin/topic-starters";
const STATS = "/api/admin/file-stats";

const ITEMS = [
  { id: 1, title: "Energy", parentId: null, isFolder: true, tags: "[]", published: true },
  { id: 3, title: "Solar case", parentId: 1, isFolder: false, tags: "[]", published: true },
  { id: 4, title: "Draft K", parentId: null, isFolder: false, tags: "[]", published: false },
];

const ld = (id: number, title: string, topicCode: string, parentId: number | null = null, isFolder = false) => ({
  id,
  title,
  parentId,
  isFolder,
  tags: "[]",
  published: true,
  topicCode,
});

function menuItem(text: string) {
  const item = allByText(text, "[role=menuitem]")[0];
  if (!item) throw new Error(`No menu item ${text}`);
  return item;
}
function openActions(title: string) {
  keyDown(document.querySelector(`[aria-label="Actions for ${title}"]`)!, "Enter");
}

describe("TopicStarterLibraryTree loading", () => {
  it("shows why the list could not load, then recovers on Refresh", async () => {
    let n = 0;
    mockFetch([{ method: "GET", match: LIST, respond: () => (++n === 1 ? new Response("x", { status: 503 }) : { items: ITEMS }) }]);
    mount(<TopicStarterLibraryTree />);
    await flush();
    expect(bodyText()).toContain("The imported files could not be loaded (the server answered 503).");
    await clickAsync(button("Refresh"));
    expect(bodyText()).not.toContain("could not be loaded");
    expect(bodyText()).toContain("Solar case");
  });

  it("reports a network failure and treats a missing items array as empty", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    mount(<TopicStarterLibraryTree />);
    await flush();
    expect(bodyText()).toContain("(offline)");
    cleanup();

    mockFetch([{ method: "GET", match: LIST, respond: {} }]);
    mount(<TopicStarterLibraryTree />);
    await flush();
    expect(bodyText()).toContain("0 files");
  });

  it("reloads when the importer bumps reloadKey", async () => {
    const { calls } = mockFetch([{ method: "GET", match: LIST, respond: { items: ITEMS } }]);
    const view = mount(<TopicStarterLibraryTree reloadKey={0} />);
    await flush();
    expect(calls).toHaveLength(1);
    view.rerender(<TopicStarterLibraryTree reloadKey={1} />);
    await flush();
    expect(calls).toHaveLength(2);
  });

  it("uses singular wording for exactly one file", async () => {
    mockFetch([{ method: "GET", match: LIST, respond: { items: [ITEMS[0], ITEMS[1]] } }]);
    mount(<TopicStarterLibraryTree />);
    await flush();
    expect(bodyText()).toContain("1 file.");
    expect(bodyText()).not.toContain("not shared publicly");
  });
});

describe("TopicStarterLibraryTree topic scope", () => {
  const ALL = [
    ld(1, "Policy root", "vcx27", null, true),
    ld(2, "Policy file", "vcx27", 1),
    ld(5, "LD root", "lda27", null, true),
    ld(6, "LD file", "lda27", 5),
  ];

  it("shows only the chosen topic's rows", async () => {
    mockFetch([{ method: "GET", match: LIST, respond: { items: ALL } }]);
    mount(<TopicStarterLibraryTree topicCode="lda27" />);
    await flush();
    expect(bodyText()).toContain("LD file");
    expect(bodyText()).not.toContain("Policy file");
    expect(bodyText()).toContain("1 file.");
  });

  it("files a top-level folder under the topic", async () => {
    const { calls } = mockFetch([
      { method: "POST", match: `${LIST}/items`, respond: { item: { id: 10 } }, status: 201 },
      { method: "GET", match: LIST, respond: { items: ALL } },
    ]);
    mount(<TopicStarterLibraryTree topicCode="lda27" />);
    await flush();
    click(button("New folder"));
    await flush();
    change(document.querySelector<HTMLInputElement>('[aria-label="Folder name"]')!, "Neg");
    click(button("Create"));
    await flush();
    expect(calls.find((c) => c.url.endsWith("/items"))!.body).toEqual({ title: "Neg", parentId: null, isFolder: true, topicCode: "lda27" });
  });

  it("does not stamp a topic when no topic is chosen", async () => {
    const { calls } = mockFetch([
      { method: "POST", match: `${LIST}/items`, respond: { item: { id: 10 } }, status: 201 },
      { method: "GET", match: LIST, respond: { items: ALL } },
    ]);
    mount(<TopicStarterLibraryTree />);
    await flush();
    click(button("New folder"));
    await flush();
    change(document.querySelector<HTMLInputElement>('[aria-label="Folder name"]')!, "Neg");
    click(button("Create"));
    await flush();
    expect(calls.find((c) => c.url.endsWith("/items"))!.body).not.toHaveProperty("topicCode");
  });
});

describe("TopicStarterLibraryTree actions", () => {
  it("copy announces itself, and deleting the copied row clears the clipboard", async () => {
    mockFetch([
      { method: "DELETE", match: /\/api\/admin\/topic-starters\/\d+$/, respond: { success: true } },
      { method: "GET", match: LIST, respond: { items: ITEMS } },
    ]);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mount(<TopicStarterLibraryTree />);
    await flush();
    openActions("Draft K");
    click(menuItem("Copy"));
    await flush();
    expect(bodyText()).toContain("Copied Draft K. Right-click a folder and choose Paste.");

    openActions("Energy");
    expect(allByText(/^Paste/, "[role=menuitem]")).toHaveLength(1);
    keyDown(document.body, "Escape");
    await flush();

    openActions("Draft K");
    click(menuItem("Delete"));
    await flush();
    expect(bodyText()).toContain("Draft K deleted.");

    mockFetch([{ method: "GET", match: LIST, respond: { items: ITEMS } }]);
    openActions("Energy");
    expect(allByText(/^Paste/, "[role=menuitem]")).toHaveLength(0);
  });

  it("a confirm for a file omits 'and everything in it'", async () => {
    mockFetch([
      { method: "DELETE", match: /\/api\/admin\/topic-starters\/\d+$/, respond: { success: true } },
      { method: "GET", match: LIST, respond: { items: ITEMS } },
    ]);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    mount(<TopicStarterLibraryTree />);
    await flush();
    openActions("Solar case");
    click(menuItem("Delete"));
    expect(confirm.mock.calls[0][0]).toBe("Delete Solar case? It disappears from Debate Editor for everyone.");
  });

  it("falls back to the HTTP status when a refused edit has no message", async () => {
    mockFetch([
      { method: "PATCH", match: /\/api\/admin\/topic-starters\/\d+$/, respond: new Response("<html>", { status: 500 }) },
      { method: "GET", match: LIST, respond: { items: ITEMS } },
    ]);
    mount(<TopicStarterLibraryTree />);
    await flush();
    openActions("Solar case");
    click(menuItem("Rename"));
    const input = document.querySelector<HTMLInputElement>('[aria-label="Rename Solar case"]')!;
    change(input, "Renamed");
    keyDown(input, "Enter");
    await flush();
    expect(bodyText()).toContain("The server refused it (500).");
    expect(bodyText()).not.toContain("Renamed to");
  });
});

describe("TopicStarterLibraryTree file stats", () => {
  const body = (ts: [number, number], docs: [number, number], done?: boolean) => ({
    done,
    topicStarters: { updated: ts[0], remaining: ts[1] },
    documents: { updated: docs[0], remaining: docs[1] },
  });

  it("repeats the backfill until nothing remains, totalling each round, then reloads", async () => {
    const rounds = [body([1200, 3000], [1, 5]), body([1800, 0], [4, 0], true)];
    const { calls } = mockFetch([
      { method: "POST", match: STATS, respond: () => rounds.shift() },
      { method: "GET", match: LIST, respond: { items: ITEMS } },
    ]);
    mount(<TopicStarterLibraryTree />);
    await flush();
    await clickAsync(button("Count file stats"));
    await flush();
    expect(calls.filter((c) => c.url === STATS)).toHaveLength(2);
    expect(bodyText()).toContain(
      "Counted stats for 3,000 Topic Starter files and 5 personal files. Every file has stats now.",
    );
    expect(calls.filter((c) => c.method === "GET")).toHaveLength(2);
    expect(button("Count file stats").disabled).toBe(false);
  });

  it("stops when a round updates nothing, even with files left", async () => {
    const { calls } = mockFetch([
      { method: "POST", match: STATS, respond: body([0, 7], [0, 0]) },
      { method: "GET", match: LIST, respond: { items: ITEMS } },
    ]);
    mount(<TopicStarterLibraryTree />);
    await flush();
    await clickAsync(button("Count file stats"));
    await flush();
    expect(calls.filter((c) => c.url === STATS)).toHaveLength(1);
    expect(bodyText()).toContain("Counted stats for 0 Topic Starter files and 0 personal files; 7 to go…");
  });

  it("singularises a count of one and tolerates missing sections", async () => {
    mockFetch([
      { method: "POST", match: STATS, respond: { done: true, topicStarters: { updated: 1, remaining: 0 } } },
      { method: "GET", match: LIST, respond: { items: ITEMS } },
    ]);
    mount(<TopicStarterLibraryTree />);
    await flush();
    await clickAsync(button("Count file stats"));
    await flush();
    expect(bodyText()).toContain("Counted stats for 1 Topic Starter file and 0 personal files.");
  });

  it("disables the button while counting", async () => {
    let release!: (r: Response) => void;
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") return new Promise<Response>((resolve) => (release = resolve));
      return jsonResponse({ items: ITEMS });
    }) as unknown as typeof fetch;
    mount(<TopicStarterLibraryTree />);
    await flush();
    await clickAsync(button("Count file stats"));
    expect(button("Count file stats").disabled).toBe(true);
    await act(async () => release(jsonResponse({ done: true })));
    await flush();
    expect(button("Count file stats").disabled).toBe(false);
  });

  it("reports the server's error, or the status when there is none", async () => {
    mockFetch([
      { method: "POST", match: STATS, respond: { error: "Backfill is locked" }, status: 423 },
      { method: "GET", match: LIST, respond: { items: ITEMS } },
    ]);
    mount(<TopicStarterLibraryTree />);
    await flush();
    await clickAsync(button("Count file stats"));
    await flush();
    expect(bodyText()).toContain("File stats could not be counted (Backfill is locked).");
    cleanup();

    mockFetch([
      { method: "POST", match: STATS, respond: new Response("nope", { status: 502 }) },
      { method: "GET", match: LIST, respond: { items: ITEMS } },
    ]);
    mount(<TopicStarterLibraryTree />);
    await flush();
    await clickAsync(button("Count file stats"));
    await flush();
    expect(bodyText()).toContain("File stats could not be counted (the server answered 502).");
  });
});
