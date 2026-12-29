// @vitest-environment jsdom
/**
 * @fileoverview Editing and deleting "My persona library" entries in
 * `PracticeRoundSimulatorPanel`: what changes in this browser, what is sent
 * to the account, and what cancelling or a rejected save leaves alone.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { bodyText, button, change, cleanup, click, flush, installDomShims, mount } from "./helpers/panel-dom";
import type { SavedCustomOpponentPersona } from "../src/state/customOpponentPersonaLibrary";

const account = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), remove: vi.fn() }));
vi.mock("../src/round/custom-opponent-persona-library-client", () => ({
  loadMyCustomOpponentPersonas: account.load,
  listSharedCustomOpponentPersonas: async () => [],
  saveCustomOpponentPersonaToAccount: account.save,
  deleteCustomOpponentPersonaFromAccount: account.remove,
}));

installDomShims();

const STORAGE_KEY = "customOpponentPersonaLibrary";
const AMY: SavedCustomOpponentPersona = {
  id: "p1",
  name: "Amy bot",
  notes: "Spreads the kritik.",
  shared: true,
  createdAt: 1,
  updatedAt: 1,
};
const BEN: SavedCustomOpponentPersona = { ...AMY, id: "p2", name: "Ben bot", notes: "Slow and lay.", shared: false };

const stored = (): SavedCustomOpponentPersona[] => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
const action = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const editForm = () => document.querySelector<HTMLFormElement>('form[aria-label^="Edit "]');

/** Mounts the panel from a fresh module graph: the hook merges the account once per page load. */
async function render() {
  vi.resetModules();
  const { PracticeRoundSimulatorPanel } = await import("../src/panels/PracticeRoundSimulatorPanel");
  mount(createElement(PracticeRoundSimulatorPanel));
  await flush();
}

const signIn = () => account.load.mockResolvedValue({ records: [AMY, BEN], accountId: "me" });

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(STORAGE_KEY, JSON.stringify([AMY, BEN]));
  account.load.mockReset().mockResolvedValue(null);
  account.save.mockReset().mockResolvedValue(undefined);
  account.remove.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("a delete the account didn't take", () => {
  const alertText = () => document.querySelector('[role="alert"]')?.textContent ?? null;

  it("is reported, also once the library is empty, until a retry gets through", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([AMY]));
    account.load.mockResolvedValue({ records: [AMY], accountId: "me" });
    account.remove.mockRejectedValue(new Error("503"));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await render();
    click(action("Delete Amy bot"));
    await flush();
    expect(stored()).toEqual([]);
    expect(alertText()).toContain("1 persona couldn't be removed from your account.");

    account.remove.mockResolvedValue(undefined);
    click(button("Try again"));
    await flush();
    expect(alertText()).toBeNull();
    expect(account.remove.mock.calls).toEqual([["p1"], ["p1"]]);
  });

  it("loads the account again on Try again when that is what failed, and shows what it holds", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([AMY]));
    localStorage.setItem("toolRecordSyncedIds", JSON.stringify({ accountId: "me", collections: {} }));
    account.load.mockRejectedValue(new Error("offline"));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await render();
    click(action("Delete Amy bot"));
    await flush();
    expect(alertText()).toContain("1 persona couldn't be removed from your account.");
    expect(account.remove).not.toHaveBeenCalled();

    signIn();
    click(button("Try again"));
    await flush();
    expect(alertText()).toBeNull();
    expect(account.load).toHaveBeenCalledTimes(2);
    expect(account.remove.mock.calls).toEqual([["p1"]]);
    expect(stored().map((entry) => entry.id)).toEqual(["p2"]);
    expect(bodyText()).toContain("Ben bot");
    expect(bodyText()).toContain("Synced to your account.");
  });
});

describe("editing a saved persona", () => {
  it("saves the new name, style and sharing under the same id, here and in the account", async () => {
    signIn();
    await render();
    click(action("Edit Amy bot"));
    const form = editForm()!;
    const name = form.querySelector<HTMLInputElement>('input:not([type="checkbox"])')!;
    expect(document.activeElement).toBe(name);
    expect(name.value).toBe("Amy bot");
    change(name, "Amy 2.0");
    change(form.querySelector("textarea")!, "Extends drops.");
    click(form.querySelector('input[type="checkbox"]')!);
    click(button("Save changes", form));
    await flush();

    expect(editForm()).toBeNull();
    expect(document.activeElement).toBe(action("Edit Amy 2.0"));
    const changed = expect.objectContaining({
      id: "p1",
      name: "Amy 2.0",
      notes: "Extends drops.",
      shared: false,
      createdAt: 1,
    });
    expect(stored()).toEqual([changed, BEN]);
    expect(stored()[0].updatedAt).toBeGreaterThan(1);
    expect(account.save).toHaveBeenCalledTimes(1);
    expect(account.save).toHaveBeenCalledWith(changed);
    expect(bodyText()).not.toContain("Shared with team");
  });

  it("keeps the form open and saves nothing when the style is blank", async () => {
    await render();
    click(action("Edit Amy bot"));
    change(editForm()!.querySelector("textarea")!, "   ");
    click(button("Save changes", editForm()!));
    expect(editForm()!.querySelector('[role="alert"]')?.textContent).toContain("needs a name and a debating style");
    expect(stored()).toEqual([AMY, BEN]);
  });

  it("says so when the browser can't store the edit", async () => {
    await render();
    click(action("Edit Amy bot"));
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    click(button("Save changes", editForm()!));
    expect(editForm()!.querySelector('[role="alert"]')?.textContent).toContain("Could not save this persona");
  });

  it("drops the draft on Cancel", async () => {
    await render();
    click(action("Edit Amy bot"));
    change(editForm()!.querySelector("textarea")!, "Changed.");
    click(button("Cancel", editForm()!));
    expect(stored()).toEqual([AMY, BEN]);
    click(action("Edit Amy bot"));
    expect(editForm()!.querySelector("textarea")!.value).toBe("Spreads the kritik.");
  });
});

describe("deleting a saved persona", () => {
  it("asks first, then removes it here and from the account", async () => {
    signIn();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    await render();
    click(action("Delete Amy bot"));
    await flush();
    expect(confirm).toHaveBeenCalledWith(
      `Delete "Amy bot"? It is removed from this browser and from your account. Your team won't see it any more.`,
    );
    expect(stored()).toEqual([BEN]);
    expect(account.remove.mock.calls.map(([id]) => id)).toEqual(["p1"]);
    expect(action("Delete Amy bot")).toBeNull();
    expect(action("Delete Ben bot")).not.toBeNull();
  });

  it("keeps it when the prompt is dismissed", async () => {
    signIn();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    await render();
    click(action("Delete Amy bot"));
    await flush();
    expect(stored()).toEqual([AMY, BEN]);
    expect(account.remove).not.toHaveBeenCalled();
  });

  it("only mentions this browser when signed out", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    await render();
    click(action("Delete Amy bot"));
    await flush();
    expect(confirm).toHaveBeenCalledWith(`Delete "Amy bot" from this browser?`);
    expect(stored()).toEqual([BEN]);
    expect(account.remove).not.toHaveBeenCalled();
  });
});
