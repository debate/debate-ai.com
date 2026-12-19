/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { DocsEditSuggestionsPanel } from "../../../src/components/admin/docs/DocsEditSuggestionsPanel";
import { bodyText, button, change, cleanup, clickAsync, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";

beforeAll(installDomShims);
afterEach(cleanup);

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: "s1",
    page: "/docs/features/history",
    title: "History",
    original: "Original page text.",
    proposed: "Proposed page text with a fix.",
    note: "Fixed a typo",
    status: "pending",
    userId: null,
    userName: null,
    createdAt: "2026-11-27T04:00:00.000Z",
    resolvedAt: null,
    resolvedBy: null,
    ...overrides,
  };
}

const COUNTS = { pending: 1, approved: 1, dismissed: 0 };

describe("DocsEditSuggestionsPanel", () => {
  it("lists pending suggestions with the page, proposed text, note and counts", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: "/api/admin/docs-edit-suggestions", respond: { suggestions: [row()], counts: COUNTS } },
    ]);
    mount(<DocsEditSuggestionsPanel />);
    await flush();

    expect(calls[0]!.url).toBe("/api/admin/docs-edit-suggestions?status=pending");
    const text = bodyText();
    expect(text).toContain("History");
    expect(text).toContain("/docs/features/history");
    expect(text).toContain("Proposed page text with a fix.");
    expect(text).toContain("Fixed a typo");
    expect(text).toContain("an anonymous guest");
    expect(text).toContain("Pending (1)");
    expect(text).toContain("Approved (1)");
    const link = document.querySelector<HTMLAnchorElement>("li a")!;
    expect(link.getAttribute("href")).toBe("/docs/features/history");
  });

  it("approves, dismisses and deletes, reloading after each", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: "/api/admin/docs-edit-suggestions", respond: { suggestions: [row()], counts: COUNTS } },
      { method: "PATCH", match: "/api/admin/docs-edit-suggestions", respond: { ok: true } },
      { method: "DELETE", match: "/api/admin/docs-edit-suggestions", respond: { ok: true } },
    ]);
    mount(<DocsEditSuggestionsPanel />);
    await flush();

    await clickAsync(button("Approve"));
    expect(calls.find((c) => c.method === "PATCH")!.body).toEqual({ id: "s1", status: "approved" });
    await clickAsync(button("Dismiss"));
    expect(calls.filter((c) => c.method === "PATCH").at(-1)!.body).toEqual({ id: "s1", status: "dismissed" });
    await clickAsync(button("Delete"));
    expect(calls.find((c) => c.method === "DELETE")!.url).toBe("/api/admin/docs-edit-suggestions?id=s1");
    expect(calls.filter((c) => c.method === "GET").length).toBe(4);
  });

  it("shows the original when expanded", async () => {
    mockFetch([
      { method: "GET", match: "/api/admin/docs-edit-suggestions", respond: { suggestions: [row()], counts: COUNTS } },
    ]);
    mount(<DocsEditSuggestionsPanel />);
    await flush();
    expect(bodyText()).not.toContain("Original page text.");
    await clickAsync(button("Show original"));
    expect(bodyText()).toContain("Original page text.");
  });

  it("shows the error when the list cannot be loaded", async () => {
    mockFetch([{ method: "GET", match: "/api/admin/docs-edit-suggestions", respond: { error: "Forbidden" }, status: 403 }]);
    mount(<DocsEditSuggestionsPanel />);
    await flush();
    expect(document.querySelector("[role=alert]")?.textContent).toBe("Forbidden");
  });

  it("narrows by text filter", async () => {
    mockFetch([
      { method: "GET", match: "/api/admin/docs-edit-suggestions", respond: { suggestions: [row()], counts: COUNTS } },
    ]);
    mount(<DocsEditSuggestionsPanel />);
    await flush();
    change(document.querySelector("input[aria-label='Filter suggestions']")!, "zzz");
    expect(bodyText()).toContain("Nothing matches that filter.");
  });
});
