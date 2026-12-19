/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { EmailListsPanel } from "../../../src/components/admin/users/EmailListsPanel";
import { bodyText, button, change, cleanup, clickAsync, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";

const field = (label: string) => document.querySelector(`[aria-label='${label}']`) as HTMLInputElement & HTMLTextAreaElement;
type Route = Parameters<typeof mockFetch>[0][number];

const L1 = { id: "l1", name: "Coaches", count: 2, emails: ["a@x.com", "b@x.com"] };
const L2 = { id: "l2", name: "Judges", count: 1, emails: ["j@x.com"] };

function routes(extra: Route[] = [], lists: unknown[] = [L1, L2]) {
  return mockFetch([
    ...extra,
    { match: "/lists?id=l1", respond: { list: L1 } },
    { match: "/lists?id=l2", respond: { list: L2 } },
    { match: "/lists", method: "GET", respond: { lists: lists.map(({ id, name, count }: any) => ({ id, name, count })) } },
  ]);
}

beforeAll(installDomShims);
beforeEach(() => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("EmailListsPanel", () => {
  it("lists saved lists with singular and plural counts, or an empty hint", async () => {
    routes();
    mount(<EmailListsPanel />);
    await flush();
    expect(bodyText()).toContain("2 addresses");
    expect(bodyText()).toContain("1 address");
    cleanup();
    routes([], []);
    mount(<EmailListsPanel />);
    await flush();
    expect(bodyText()).toContain("No saved lists yet.");
  });

  it("shows a load error", async () => {
    mockFetch([{ match: "/lists", respond: { error: "Admins only" }, status: 403 }]);
    mount(<EmailListsPanel />);
    await flush();
    expect(bodyText()).toContain("Admins only");
  });

  it("opens a list into the editor, and shows an error if it cannot be read", async () => {
    routes([{ match: "/lists?id=l2", respond: { error: "Gone" }, status: 404 }]);
    mount(<EmailListsPanel />);
    await flush();
    await clickAsync(button(/Coaches/));
    expect(field("List name").value).toBe("Coaches");
    expect(field("List addresses").value).toBe("a@x.com\nb@x.com");
    expect(bodyText()).toContain("Edit list");
    await clickAsync(button(/Judges/));
    expect(bodyText()).toContain("Gone");
    expect(field("List name").value).toBe("Coaches");
  });

  it("saves edits to an existing list with its id, refreshes the summaries and notifies the parent", async () => {
    const onChanged = vi.fn();
    const saved = { ...L1, count: 3, emails: ["a@x.com", "b@x.com", "c@x.com"] };
    let lists = [L1, L2];
    const { calls } = mockFetch([
      { match: "/lists", method: "POST", respond: () => ((lists = [saved, L2]), { list: saved, duplicates: 2 }) },
      { match: "/lists?id=l1", respond: { list: L1 } },
      { match: "/lists", method: "GET", respond: () => ({ lists }) },
    ]);
    mount(<EmailListsPanel onChanged={onChanged} />);
    await flush();
    await clickAsync(button(/Coaches/));
    change(field("List addresses"), "a@x.com\nb@x.com\nc@x.com");
    await clickAsync(button("Save changes"));
    await flush();
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ id: "l1", name: "Coaches", emails: "a@x.com\nb@x.com\nc@x.com" });
    expect(bodyText()).toContain("Saved 3 addresses (2 duplicates removed).");
    expect(bodyText()).toContain("3 addresses");
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("singularises the saved and duplicate wording", async () => {
    const saved = { id: "n1", name: "Solo", count: 1, emails: ["a@x.com"] };
    routes([{ match: "/lists", method: "POST", respond: { list: saved, duplicates: 1 } }]);
    mount(<EmailListsPanel />);
    await flush();
    change(field("List name"), "Solo");
    change(field("List addresses"), "a@x.com");
    await clickAsync(button("Save list"));
    await flush();
    expect(bodyText()).toContain("Saved 1 address (1 duplicate removed).");
  });

  it("shows a save error and keeps the draft; flags too-long invalid lists", async () => {
    routes([{ match: "/lists", method: "POST", respond: { error: "Name taken" }, status: 409 }]);
    mount(<EmailListsPanel />);
    await flush();
    change(field("List name"), "Coaches");
    change(field("List addresses"), "a@x.com");
    await clickAsync(button("Save list"));
    expect(bodyText()).toContain("Name taken");
    expect(field("List addresses").value).toBe("a@x.com");
    expect(button("Save list").disabled).toBe(false);

    const many = Array.from({ length: 12 }, (_, i) => `bad${i}`).join("\n");
    change(field("List addresses"), many);
    expect(bodyText()).toContain("Not email addresses: bad0, bad1, bad2, bad3, bad4, bad5, bad6, bad7, bad8, bad9…");
    expect(button("Save list").disabled).toBe(true);
  });

  it("rejects a list over the recipient cap", async () => {
    routes();
    mount(<EmailListsPanel />);
    await flush();
    change(field("List name"), "Big");
    change(field("List addresses"), Array.from({ length: 20001 }, (_, i) => `u${i}@x.com`).join("\n"));
    expect(bodyText()).toContain("A list holds at most 20000 addresses.");
    expect(button("Save list").disabled).toBe(true);
  });

  it("deletes the open list after confirming, then returns to a blank form", async () => {
    const onChanged = vi.fn();
    let lists = [L1, L2];
    const { calls } = mockFetch([
      { match: "/lists?id=l1", method: "DELETE", respond: () => ((lists = [L2]), { ok: true }) },
      { match: "/lists?id=l1", respond: { list: L1 } },
      { match: "/lists", method: "GET", respond: () => ({ lists }) },
    ]);
    mount(<EmailListsPanel onChanged={onChanged} />);
    await flush();
    await clickAsync(button(/Coaches/));
    await clickAsync(button("Delete"));
    await flush();
    expect(window.confirm).toHaveBeenCalledWith('Delete the list "Coaches"? This can\'t be undone.');
    expect(calls.some((c) => c.method === "DELETE")).toBe(true);
    expect(field("List name").value).toBe("");
    expect(bodyText()).toContain("New list");
    expect(bodyText()).not.toContain("Coaches");
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("keeps the list when deleting is declined or fails; no Delete for a new list", async () => {
    const { calls } = routes([{ match: "/lists?id=l1", method: "DELETE", respond: { error: "In use by a campaign" }, status: 409 }]);
    mount(<EmailListsPanel />);
    await flush();
    expect(bodyText()).not.toContain("Delete");
    await clickAsync(button(/Coaches/));
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    await clickAsync(button("Delete"));
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    await clickAsync(button("Delete"));
    await flush();
    expect(bodyText()).toContain("In use by a campaign");
    expect(field("List name").value).toBe("Coaches");
  });

  it("New list clears the editor and leaves import mode", async () => {
    routes([
      { match: "/lists/import", respond: { preview: { total: 1, excludedUnsubscribed: 0, invalid: 0, sources: [], existing: null, added: 1, removed: 0, maxRecipients: 20000 } } },
    ]);
    mount(<EmailListsPanel />);
    await flush();
    await clickAsync(button(/Coaches/));
    await clickAsync(button("New list"));
    expect(field("List name").value).toBe("");
    await clickAsync(button("Import existing emails"));
    await flush();
    expect(field("Import list name")).not.toBeNull();
    await clickAsync(button("New list"));
    expect(field("Import list name")).toBeNull();
    expect(field("List name")).not.toBeNull();
  });
});

describe("EmailListsPanel import errors", () => {
  const preview = { total: 3, excludedUnsubscribed: 0, invalid: 2, sources: [], existing: null, added: 3, removed: 0, maxRecipients: 2 };

  it("shows a preview load error, then cancels back to the editor", async () => {
    routes([{ match: "/lists/import", respond: { error: "Counting failed" }, status: 500 }]);
    mount(<EmailListsPanel />);
    await flush();
    await clickAsync(button("Import existing emails"));
    await flush();
    expect(bodyText()).toContain("Counting failed");
    expect(button("Save list").disabled).toBe(true);
    await clickAsync(button("Cancel"));
    expect(field("List name")).not.toBeNull();
  });

  it("flags invalid skipped addresses and a total over the cap", async () => {
    routes([{ match: "/lists/import", respond: { preview } }]);
    mount(<EmailListsPanel />);
    await flush();
    await clickAsync(button("Import existing emails"));
    await flush();
    expect(bodyText()).toContain("2 invalid skipped");
    expect(bodyText()).toContain("A list holds at most 2 addresses.");
    expect(button("Save list").disabled).toBe(true);
  });

  it("shows the save error and stays in import mode", async () => {
    routes([
      { match: "/lists/import", method: "POST", respond: { error: "Disk full" }, status: 500 },
      { match: "/lists/import", respond: { preview: { ...preview, total: 1, invalid: 0, maxRecipients: 20000 } } },
    ]);
    mount(<EmailListsPanel />);
    await flush();
    await clickAsync(button("Import existing emails"));
    await flush();
    await clickAsync(button("Save list"));
    await flush();
    expect(bodyText()).toContain("Disk full");
    expect(field("Import list name")).not.toBeNull();
    expect(button("Save list").disabled).toBe(false);
  });

  it("words a refresh with no exclusions plainly", async () => {
    routes([
      { match: "/lists/import", method: "POST", respond: { list: { id: "current-customers", name: "Everyone", count: 1 }, report: { excludedUnsubscribed: 0 } } },
      { match: "/lists?id=current-customers", respond: { list: { id: "current-customers", name: "Everyone", count: 1, emails: ["a@x.com"] } } },
      { match: "/lists/import", respond: { preview: { ...preview, total: 1, invalid: 0, maxRecipients: 20000, existing: { id: "current-customers", name: "Everyone", count: 1 } } } },
    ]);
    mount(<EmailListsPanel />);
    await flush();
    await clickAsync(button("Import existing emails"));
    await flush();
    await clickAsync(button("Refresh from current users"));
    await flush();
    expect(bodyText()).toContain('Refreshed "Everyone" with 1 address.');
  });
});
