/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { TopicStartersAdminPanel } from "../../../src/components/admin/topic-starters/TopicStartersAdminPanel";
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

const CHANGES = "/api/admin/topic-starters/changes";
const LIST = "/api/admin/topic-starters";
const EDIT = "/api/topic-starters/changes";

const ITEMS = [
  { id: 1, title: "Neg", parentId: null, isFolder: true, tags: "[]", published: true },
  { id: 2, title: "Elections DA", parentId: 1, isFolder: false, tags: "[]", published: true },
  { id: 3, title: "Draft K", parentId: null, isFolder: false, tags: "[]", published: false },
];

function change_(id: number, over: Record<string, unknown> = {}) {
  return {
    id,
    change: { kind: "rename", itemId: 2, title: "New" },
    summary: `Summary ${id}`,
    status: "pending",
    submittedBy: "reader@example.com",
    reviewedBy: null,
    error: null,
    createdAt: "2026-10-19T00:00:00.000Z",
    ...over,
  };
}

function menuItem(text: string) {
  const item = allByText(text, "[role=menuitem]")[0];
  if (!item) throw new Error(`No menu item ${text}`);
  return item;
}
function openActions(title: string) {
  keyDown(document.querySelector(`[aria-label="Actions for ${title}"]`)!, "Enter");
}

function baseRoutes(changes: unknown[] = [], extra: Parameters<typeof mockFetch>[0] = []) {
  return mockFetch([
    ...extra,
    { method: "GET", match: CHANGES, respond: { changes } },
    { method: "GET", match: LIST, respond: { items: ITEMS } },
  ]);
}

describe("TopicStartersAdminPanel review queue", () => {
  it("labels each kind of change and shows who proposed it", async () => {
    const kinds = [
      [{ kind: "move", itemId: 2, parentId: null }, "Move"],
      [{ kind: "rename", itemId: 2, title: "x" }, "Rename"],
      [{ kind: "delete", itemId: 2 }, "Delete"],
      [{ kind: "create-folder", title: "f", parentId: null }, "New folder"],
      [{ kind: "submit" }, "New file"],
      [{ kind: "reorganize" }, "AI organize"],
    ] as const;
    baseRoutes(kinds.map(([change, _l], i) => change_(i + 1, { change, submittedBy: i === 0 ? null : "r@x.test" })));
    mount(<TopicStartersAdminPanel />);
    await flush();
    const text = bodyText();
    for (const [, label] of kinds) expect(text).toContain(label);
    expect(text).toContain("Unknown reader");
    expect(text).toContain(new Date("2026-10-19T00:00:00.000Z").toLocaleString());
  });

  it("rejects a change and refreshes the queue", async () => {
    let queue = [change_(7)];
    const { calls } = mockFetch([
      { method: "POST", match: `${CHANGES}/7`, respond: () => ((queue = []), { change: { status: "rejected" } }) },
      { method: "GET", match: CHANGES, respond: () => ({ changes: queue }) },
      { method: "GET", match: LIST, respond: { items: ITEMS } },
    ]);
    mount(<TopicStartersAdminPanel />);
    await flush();
    await clickAsync(button("Reject"));
    await flush();
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ decision: "reject" });
    expect(bodyText()).toContain("Nothing is waiting for review.");
  });

  it("shows a stored change error, replaces it with a fresh row error, and clears it on retry", async () => {
    let first = true;
    baseRoutes([change_(7, { error: "Stored failure" })], [
      {
        method: "POST",
        match: `${CHANGES}/7`,
        respond: () => (first ? ((first = false), jsonResponse({}, 500)) : { change: {} }),
      },
    ]);
    mount(<TopicStartersAdminPanel />);
    await flush();
    expect(bodyText()).toContain("Stored failure");
    await clickAsync(button("Approve"));
    await flush();
    expect(bodyText()).toContain("The server refused it (500).");
    expect(bodyText()).not.toContain("Stored failure");
    await clickAsync(button("Approve"));
    await flush();
    expect(bodyText()).not.toContain("The server refused it");
  });

  it("disables only the row being reviewed", async () => {
    let release!: (r: Response) => void;
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const u = String(url);
      if (init?.method === "POST") return new Promise<Response>((resolve) => (release = resolve));
      if (u.endsWith("/changes")) return jsonResponse({ changes: [change_(1), change_(2)] });
      return jsonResponse({ items: ITEMS });
    }) as unknown as typeof fetch;
    mount(<TopicStartersAdminPanel />);
    await flush();
    const labelled = (label: string) => document.querySelector(`[aria-label="${label}"]`) as HTMLButtonElement;
    await clickAsync(labelled("Approve: Summary 1"));
    expect(labelled("Approve: Summary 1").disabled).toBe(true);
    expect(labelled("Reject: Summary 1").disabled).toBe(true);
    expect(labelled("Approve: Summary 2").disabled).toBe(false);
    await act(async () => release(jsonResponse({ change: {} })));
    await flush();
    expect(labelled("Approve: Summary 1").disabled).toBe(false);
  });
});

describe("TopicStartersAdminPanel loading", () => {
  it("explains which request failed and recovers on Refresh", async () => {
    let n = 0;
    mockFetch([
      { method: "GET", match: CHANGES, respond: () => (++n === 1 ? new Response("x", { status: 502 }) : { changes: [] }) },
      { method: "GET", match: LIST, respond: { items: ITEMS } },
    ]);
    mount(<TopicStartersAdminPanel />);
    await flush();
    expect(bodyText()).toContain("Topic Starters could not be loaded (the server answered 502).");
    await clickAsync(button("Refresh"));
    await flush();
    expect(bodyText()).not.toContain("could not be loaded");
  });

  it("reports the items request's status when only it fails", async () => {
    mockFetch([
      { method: "GET", match: CHANGES, respond: { changes: [] } },
      { method: "GET", match: LIST, respond: new Response("x", { status: 500 }) },
    ]);
    mount(<TopicStartersAdminPanel />);
    await flush();
    expect(bodyText()).toContain("(the server answered 500)");
  });

  it("reports a network failure", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    mount(<TopicStartersAdminPanel />);
    await flush();
    expect(bodyText()).toContain("(offline)");
  });

  it("tolerates responses without arrays and pluralises the file count", async () => {
    mockFetch([
      { method: "GET", match: CHANGES, respond: {} },
      { method: "GET", match: LIST, respond: {} },
    ]);
    mount(<TopicStartersAdminPanel />);
    await flush();
    expect(bodyText()).toContain("(0 files)");
    expect(bodyText()).toContain("Nothing is waiting for review.");
  });
});

describe("TopicStartersAdminPanel staff edits", () => {
  it("renames through the change endpoint and reloads the tree", async () => {
    const { calls } = baseRoutes([], [{ method: "POST", match: EDIT, respond: { ok: true } }]);
    mount(<TopicStartersAdminPanel />);
    await flush();
    openActions("Elections DA");
    click(menuItem("Rename"));
    const input = document.querySelector<HTMLInputElement>('[aria-label="Rename Elections DA"]')!;
    change(input, "Elections Disad");
    keyDown(input, "Enter");
    await flush();
    expect(calls.find((c) => c.url === EDIT)!.body).toEqual({ kind: "rename", itemId: 2, title: "Elections Disad" });
    expect(bodyText()).toContain("Renamed to Elections Disad.");
    expect(calls.filter((c) => c.method === "GET" && c.url === LIST)).toHaveLength(2);
  });

  it("moves a row dropped on a folder, naming it in the notice", async () => {
    const loose = { id: 4, title: "Loose file", parentId: null, isFolder: false, tags: "[]", published: true };
    const { calls } = mockFetch([
      { method: "POST", match: EDIT, respond: { ok: true } },
      { method: "GET", match: CHANGES, respond: { changes: [] } },
      { method: "GET", match: LIST, respond: { items: [...ITEMS, loose] } },
    ]);
    mount(<TopicStartersAdminPanel />);
    await flush();
    const row = allByText("Neg", "div.group")[0].firstElementChild!;
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", {
      value: { files: [], getData: (key: string) => (key === "text/topic-starter-id" ? "4" : ""), setData: vi.fn() },
    });
    act(() => {
      row.dispatchEvent(drop);
    });
    await flush();
    const post = calls.find((c) => c.url === EDIT)!;
    expect(post.body).toEqual({ kind: "move", itemId: 4, parentId: 1 });
    expect(bodyText()).toContain("Loose file moved.");
  });

  it("deletes after confirming, with a folder-specific prompt", async () => {
    const { calls } = baseRoutes([], [{ method: "POST", match: EDIT, respond: { ok: true } }]);
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    mount(<TopicStartersAdminPanel />);
    await flush();
    openActions("Neg");
    click(menuItem("Delete"));
    await flush();
    expect(confirm.mock.calls[0][0]).toBe("Delete Neg and everything in it?");
    expect(calls.some((c) => c.url === EDIT)).toBe(false);
    openActions("Elections DA");
    click(menuItem("Delete"));
    await flush();
    expect(confirm.mock.calls[1][0]).toBe("Delete Elections DA?");
    expect(calls.find((c) => c.url === EDIT)!.body).toEqual({ kind: "delete", itemId: 2 });
    expect(bodyText()).toContain("Elections DA deleted.");
  });

  it("creates a folder from the header button", async () => {
    const { calls } = baseRoutes([], [{ method: "POST", match: EDIT, respond: { ok: true } }]);
    mount(<TopicStartersAdminPanel />);
    await flush();
    click(button("New folder"));
    await flush();
    change(document.querySelector<HTMLInputElement>('[aria-label="Folder name"]')!, "Aff");
    click(button("Create"));
    await flush();
    expect(calls.find((c) => c.url === EDIT)!.body).toEqual({ kind: "create-folder", title: "Aff", parentId: null });
    expect(bodyText()).toContain("Folder Aff created.");
  });

  it("shows the server's refusal, or the status, and no success notice", async () => {
    baseRoutes([], [{ method: "POST", match: EDIT, respond: { error: "Not allowed" }, status: 403 }]);
    mount(<TopicStartersAdminPanel />);
    await flush();
    click(button("New folder"));
    await flush();
    change(document.querySelector<HTMLInputElement>('[aria-label="Folder name"]')!, "Aff");
    click(button("Create"));
    await flush();
    expect(bodyText()).toContain("Not allowed");
    expect(bodyText()).not.toContain("created.");
    cleanup();

    baseRoutes([], [{ method: "POST", match: EDIT, respond: new Response("<html>", { status: 500 }) }]);
    mount(<TopicStartersAdminPanel />);
    await flush();
    click(button("New folder"));
    await flush();
    change(document.querySelector<HTMLInputElement>('[aria-label="Folder name"]')!, "Aff");
    click(button("Create"));
    await flush();
    expect(bodyText()).toContain("The server refused it (500).");
  });

  it("hides unpublished files from the public tree and the count", async () => {
    baseRoutes();
    mount(<TopicStartersAdminPanel />);
    await flush();
    expect(bodyText()).toContain("(1 file)");
    expect(bodyText()).not.toContain("Draft K");
  });
});
