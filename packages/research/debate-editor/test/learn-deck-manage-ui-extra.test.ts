import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const prompt = vi.hoisted(() => ({ answer: null as string | null | undefined, calls: [] as unknown[] }));

vi.mock("../src/editor/text-prompt", () => ({
  promptForText: vi.fn(async (opts: unknown) => {
    prompt.calls.push(opts);
    return prompt.answer;
  }),
}));

import { buildDeckManageSection, openDeckManage } from "../src/editor/learn-deck-manage-ui";
import { LearnStore } from "../src/editor/learn-store";
import type { LearnDecksSync } from "../src/editor/learn-decks-sync";
import { pushOverlay, popOverlay } from "../src/editor/overlay-stack";

const TODAY = "2026-03-14";
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

type Status = "synced" | "pending" | "unknown";

function fakeSync(status: Status = "unknown", synced = false) {
  const listeners = new Set<() => void>();
  const sync = {
    isSynced: () => synced,
    getDeckSyncStatus: () => status,
    onStatusChange: (fn: () => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    init: async () => {},
  };
  return { sync: sync as unknown as LearnDecksSync, listeners };
}

function action(root: ParentNode, label: string): HTMLButtonElement {
  const btn = [...root.querySelectorAll<HTMLButtonElement>(".pmd-deck-manage-action")].find((b) => b.textContent === label);
  if (!btn) throw new Error(`no ${label}`);
  return btn;
}

describe("deck manage section interactions", () => {
  beforeEach(() => {
    prompt.answer = null;
    prompt.calls.length = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("creates a deck from the prompt and ignores a cancelled or blank name", async () => {
    const store = new LearnStore();
    const { sync } = fakeSync();
    const { element, destroy } = buildDeckManageSection({ store, sync });
    const newBtn = element.querySelector<HTMLButtonElement>(".pmd-deck-manage-new")!;

    prompt.answer = null;
    newBtn.click();
    await tick();
    prompt.answer = "   ";
    newBtn.click();
    await tick();
    expect(store.listDecks()).toHaveLength(0);

    prompt.answer = "  Topicality ";
    newBtn.click();
    await tick();
    expect(store.listDecks().map((d) => d.name)).toEqual(["Topicality"]);
    expect(element.querySelector(".pmd-deck-manage-name")!.textContent).toBe("Topicality");
    destroy();
  });

  it("renames a deck only when the name is new and non-empty", async () => {
    const store = new LearnStore();
    store.createDeck("Impacts", "d1", TODAY);
    const { sync } = fakeSync();
    const { element, destroy } = buildDeckManageSection({ store, sync });

    for (const answer of [undefined, "", "Impacts"]) {
      prompt.answer = answer;
      action(element, "Rename").click();
      await tick();
      expect(store.listDecks()[0]!.name).toBe("Impacts");
    }
    prompt.answer = "Framing";
    action(element, "Rename").click();
    await tick();
    expect(store.listDecks()[0]!.name).toBe("Framing");
    destroy();
  });

  it("arms delete on the first click, disarms after a delay and deletes on the second click", () => {
    vi.useFakeTimers();
    const store = new LearnStore();
    store.createDeck("Impacts", "d1", TODAY);
    const { sync } = fakeSync();
    const { element, destroy } = buildDeckManageSection({ store, sync });

    const del = () => element.querySelector<HTMLButtonElement>(".pmd-deck-manage-delete")!;
    del().click();
    expect(del().textContent).toBe("Delete?");
    expect(del().classList.contains("is-armed")).toBe(true);
    vi.advanceTimersByTime(3500);
    expect(del().textContent).toBe("Delete");
    expect(del().classList.contains("is-armed")).toBe(false);

    del().click();
    del().click();
    expect(store.listDecks()).toHaveLength(0);
    destroy();
  });

  it("shows sync badges per deck and refreshes them when the sync status changes", () => {
    const store = new LearnStore();
    store.createDeck("Impacts", "d1", TODAY);
    const synced = fakeSync("synced", true);
    const a = buildDeckManageSection({ store, sync: synced.sync });
    const badge = a.element.querySelector(".pmd-deck-manage-sync-badge")!;
    expect(badge.textContent).toBe("Synced");
    expect(badge.getAttribute("title")).toBe("This deck has reached your account");
    expect(a.element.querySelector(".pmd-deck-manage-sync-status")!.textContent).toBe("Synced to your account");
    synced.listeners.forEach((fn) => fn());
    a.destroy();
    expect(synced.listeners.size).toBe(0);

    const pending = fakeSync("pending");
    const b = buildDeckManageSection({ store, sync: pending.sync });
    expect(b.element.querySelector(".pmd-deck-manage-sync-badge")!.textContent).toBe("Not yet synced");
    expect(b.element.querySelector(".pmd-deck-manage-sync-status")!.textContent).toContain("Not synced");
    b.destroy();

    const unknown = fakeSync("unknown");
    const c = buildDeckManageSection({ store, sync: unknown.sync });
    expect(c.element.querySelector(".pmd-deck-manage-sync-badge")).toBeNull();
    c.destroy();
  });

  it("uses singular card counts, long and missing card labels, and add/remove controls", () => {
    const store = new LearnStore();
    const long = "x".repeat(80);
    store.upsertCard({ id: "c1", type: "qa", front: long, back: "b" }, TODAY);
    store.upsertCard({ id: "c2", type: "qa", front: "Short front", back: "b" }, TODAY);
    store.createDeck("Impacts", "d1", TODAY);
    store.setDeckMembership("d1", "c1", true);
    store.upsertDeck({ deckId: "d1", name: "Impacts", cardIds: ["c1", "ghost"], createdAt: TODAY });
    const { sync } = fakeSync();
    const { element, destroy } = buildDeckManageSection({ store, sync });

    expect(element.querySelector(".pmd-deck-manage-count")!.textContent).toBe("2 cards");
    action(element, "Cards").click();
    expect(action(element, "Hide cards")).toBeDefined();
    const labels = [...element.querySelectorAll(".pmd-deck-manage-card-label")].map((l) => l.textContent);
    expect(labels).toEqual([`${"x".repeat(60)}…`, "(deleted card)"]);

    const select = element.querySelector<HTMLSelectElement>(".pmd-deck-manage-add-select")!;
    select.value = "";
    select.dispatchEvent(new Event("change"));
    expect(store.listDecks()[0]!.cardIds).toEqual(["c1", "ghost"]);
    select.value = "c2";
    select.dispatchEvent(new Event("change"));
    expect(store.listDecks()[0]!.cardIds).toContain("c2");

    action(element, "Remove").click();
    expect(store.listDecks()[0]!.cardIds).not.toContain("c1");
    action(element, "Hide cards").click();
    expect(element.querySelector(".pmd-deck-manage-cards")).toBeNull();
    destroy();
  });

  it("shows an empty card picker without an add control when there are no cards at all", () => {
    const store = new LearnStore();
    store.createDeck("Solo", "d1", TODAY);
    store.createDeck("Single", "d2", TODAY);
    store.upsertCard({ id: "c1", type: "qa", front: "F", back: "b" }, TODAY);
    store.setDeckMembership("d2", "c1", true);
    const { sync } = fakeSync();
    const { element, destroy } = buildDeckManageSection({ store, sync });
    expect(element.querySelectorAll(".pmd-deck-manage-count")[0]!.textContent).toBe("1 card");
    action(element.querySelectorAll<HTMLElement>(".pmd-deck-manage-row")[1]!, "Cards").click();
    expect(element.querySelector(".pmd-deck-manage-cards-empty")!.textContent).toBe("No cards in this deck yet.");
    store.deleteDeck("d2");
    expect(element.querySelector(".pmd-deck-manage-cards")).not.toBeNull();
    store.deleteDeck("d1");
    expect(element.querySelector(".pmd-deck-manage-empty")).not.toBeNull();
    destroy();
  });

  it("collapses the picker when the expanded deck is deleted", () => {
    const store = new LearnStore();
    store.createDeck("A", "d1", TODAY);
    store.createDeck("B", "d2", TODAY);
    const { sync } = fakeSync();
    const { element, destroy } = buildDeckManageSection({ store, sync });
    const rows = element.querySelectorAll<HTMLElement>(".pmd-deck-manage-row");
    action(rows[0]!, "Cards").click();
    store.deleteDeck("d1");
    expect(element.querySelector(".pmd-deck-manage-cards")).toBeNull();
    expect(element.querySelectorAll(".pmd-deck-manage-row")).toHaveLength(1);
    destroy();
  });

  it("does not re-render after destroy when the sync init resolves late", async () => {
    const store = new LearnStore();
    let release: () => void = () => {};
    const { sync } = fakeSync();
    (sync as unknown as { init: () => Promise<void> }).init = () => new Promise<void>((r) => (release = r));
    const { element, destroy } = buildDeckManageSection({ store, sync });
    destroy();
    store.createDeck("Late", "d1", TODAY);
    release();
    await tick();
    expect(element.querySelector(".pmd-deck-manage-name")).toBeNull();
  });
});

describe("openDeckManage", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 401 })) as unknown as typeof fetch);
  });
  afterEach(() => {
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  it("opens once, closes with the button, a backdrop click and Escape", () => {
    openDeckManage();
    openDeckManage();
    expect(document.querySelectorAll(".pmd-deck-manage-overlay")).toHaveLength(1);

    document.querySelector<HTMLButtonElement>(".pmd-deck-manage-close")!.click();
    expect(document.querySelector(".pmd-deck-manage-overlay")).toBeNull();

    openDeckManage();
    document.querySelector(".pmd-deck-manage-dialog")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(document.querySelector(".pmd-deck-manage-overlay")).not.toBeNull();
    document.querySelector(".pmd-deck-manage-overlay")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(document.querySelector(".pmd-deck-manage-overlay")).toBeNull();

    openDeckManage();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    expect(document.querySelector(".pmd-deck-manage-overlay")).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector(".pmd-deck-manage-overlay")).toBeNull();
  });

  it("ignores Escape while another overlay is on top", () => {
    openDeckManage();
    const token = pushOverlay();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector(".pmd-deck-manage-overlay")).not.toBeNull();
    popOverlay(token);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector(".pmd-deck-manage-overlay")).toBeNull();
  });
});
