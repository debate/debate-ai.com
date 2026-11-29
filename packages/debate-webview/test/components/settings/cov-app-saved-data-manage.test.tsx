/** @vitest-environment jsdom */
/** Manage-list failure, rename and search paths of Settings → "Saved to your account". */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => ({ user: { id: "u1" }, isLoading: false }) }));

import { SavedDataSection } from "../../../src/components/settings/sections/SavedDataSection";
import { bodyText, button, change, click, cleanup, flush, installDomShims, mockFetch, mount, submit } from "../../helpers/dom";

const SUMMARY = { total: 2, items: [{ key: "docs", label: "Documents", count: 2 }] };
const item = (id: number, title: string) => ({ id, title, updatedAt: "2024-01-01T00:00:00.000Z", href: null });
const LIST = "/api/settings/saved-data/docs";

beforeAll(() => installDomShims());
beforeEach(() => {
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.stubGlobal("prompt", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function openManage(routes: Parameters<typeof mockFetch>[0]) {
  const fetcher = mockFetch([{ match: /\/api\/settings\/saved-data$/, respond: SUMMARY }, ...routes]);
  mount(<SavedDataSection />);
  await flush();
  click(button("Manage"));
  await flush();
  return fetcher;
}

describe("SavedDataSection manage: loading", () => {
  it("shows a retry when the first page fails, and recovers on Try again", async () => {
    let attempts = 0;
    await openManage([
      {
        match: LIST,
        respond: () => (++attempts === 1 ? new Response("nope", { status: 500 }) : { items: [item(1, "Case A")] }),
      },
    ]);
    expect(bodyText()).toContain("Couldn't load documents.");
    click(button("Try again"));
    await flush();
    expect(bodyText()).toContain("Case A");
    expect(bodyText()).not.toContain("Couldn't load documents.");
  });

  it("keeps the rows and reports an error when loading more fails", async () => {
    await openManage([
      { match: `${LIST}?offset=1`, respond: () => new Response("", { status: 500 }) },
      { match: LIST, respond: { items: [item(1, "Case A")], hasMore: true } },
    ]);
    click(button("Load more"));
    await flush();
    expect(bodyText()).toContain("Case A");
    expect(bodyText()).toContain("Couldn't load more documents. Try again.");
    expect(button("Load more").disabled).toBe(false);
  });

  it("does not duplicate rows when a further page overlaps what is shown", async () => {
    await openManage([
      { match: `${LIST}?offset=1`, respond: { items: [item(1, "Case A"), item(2, "Case B")], hasMore: false } },
      { match: LIST, respond: { items: [item(1, "Case A")], hasMore: true } },
    ]);
    click(button("Load more"));
    await flush();
    expect(document.querySelectorAll("ul[aria-label='Saved documents'] li")).toHaveLength(2);
    expect(document.body.textContent).not.toContain("Load more");
  });
});

describe("SavedDataSection manage: search", () => {
  it("shows everything again as soon as the search box is cleared, without a submit", async () => {
    const { calls } = await openManage([
      { match: `${LIST}?q=zzz`, respond: { items: [] } },
      { match: LIST, respond: { items: [item(1, "Case A")] } },
    ]);
    const input = document.querySelector<HTMLInputElement>("input[type=search]")!;
    change(input, " zzz ");
    submit(document.querySelector("form[role=search]")!);
    await flush();
    expect(calls.at(-1)!.url).toBe(`${LIST}?q=zzz`);
    expect(bodyText()).toContain('No saved documents match "zzz".');

    change(input, "");
    await flush();
    expect(calls.at(-1)!.url).toBe(LIST);
    expect(bodyText()).toContain("Case A");
    expect(bodyText()).not.toContain("No saved documents match");
  });
});

describe("SavedDataSection manage: rename", () => {
  const list = { match: LIST, method: "GET", respond: { items: [item(5, "Old title")] } };

  it("renames a document and shows the title the server saved", async () => {
    vi.mocked(prompt).mockReturnValue("  New title  ");
    const { calls } = await openManage([
      { match: "/api/doc/documents/5", method: "PUT", respond: { title: "New title (saved)" } },
      list,
    ]);
    click(button("Rename"));
    await flush();
    expect(prompt).toHaveBeenCalledWith('Rename "Old title"', "Old title");
    const put = calls.find((c) => c.method === "PUT")!;
    expect(put.body).toEqual({ title: "New title" });
    expect(bodyText()).toContain("New title (saved)");
  });

  it("falls back to the typed title when the server's reply has none", async () => {
    vi.mocked(prompt).mockReturnValue("Typed");
    await openManage([{ match: "/api/doc/documents/5", method: "PUT", respond: new Response("not json", { status: 200 }) }, list]);
    click(button("Rename"));
    await flush();
    expect(bodyText()).toContain("Typed");
  });

  it("sends nothing when the prompt is cancelled, blank or unchanged", async () => {
    const { calls } = await openManage([list]);
    for (const answer of [null, "   ", "Old title"]) {
      vi.mocked(prompt).mockReturnValue(answer);
      click(button("Rename"));
      await flush();
    }
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("reports a failed rename and keeps the old title", async () => {
    vi.mocked(prompt).mockReturnValue("Other");
    await openManage([{ match: "/api/doc/documents/5", method: "PUT", respond: {}, status: 500 }, list]);
    click(button("Rename"));
    await flush();
    expect(bodyText()).toContain('Couldn\'t rename "Old title". Try again.');
    expect(bodyText()).toContain("Old title");
  });
});

describe("SavedDataSection manage: delete", () => {
  const list = { match: LIST, method: "GET", respond: { items: [item(5, "Case A"), item(6, "Case B")] } };

  it("does nothing when the confirmation is declined", async () => {
    vi.mocked(confirm).mockReturnValue(false);
    const { calls } = await openManage([list]);
    click(button("Delete"));
    await flush();
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    expect(bodyText()).toContain("Case A");
  });

  it("reports a failed delete and keeps the row", async () => {
    await openManage([{ match: `${LIST}?id=5`, method: "DELETE", respond: {}, status: 500 }, list]);
    click(button("Delete"));
    await flush();
    expect(bodyText()).toContain('Couldn\'t delete "Case A". Try again.');
    expect(bodyText()).toContain("Case A");
  });

  it("removes the row and lowers the kind's count on success", async () => {
    await openManage([{ match: `${LIST}?id=5`, method: "DELETE", respond: { ok: true } }, list]);
    click(button("Delete"));
    await flush();
    expect(bodyText()).not.toContain("Case A");
    expect(bodyText()).toContain("Case B");
    expect(document.querySelector("dd")!.textContent).toContain("1");
  });
});
