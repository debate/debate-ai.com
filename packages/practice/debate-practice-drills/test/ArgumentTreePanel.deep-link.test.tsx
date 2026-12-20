// @vitest-environment jsdom
/**
 * @fileoverview `?outlineRound=` deep links on the Argument Tree Outline page —
 * the link Settings → Saved data → Argument Tree Outline → Manage puts on
 * each saved outline. The named round's card is outlined, marked
 * `aria-current` and scrolled into view once. The store is synced by the
 * shared tool-record sync, so an outline not here yet is looked for until
 * that pull reaches `argumentTrees`, and only then reported missing.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { ArgumentTreeNode } from "@debate-ai/round/src/flow/argument-tree";
import type { ArgumentTreeRecord } from "@debate-ai/round/src/state/argumentTrees";
import {
  ARGUMENT_TREE_LINK_ID_MAX,
  ARGUMENT_TREE_LINK_PARAM,
  ARGUMENT_TREE_PAGE_HREF,
  buildArgumentTreeOpenHref,
  parseArgumentTreeLinkId,
} from "../src/state/argumentTreeLinks";
import { flush, mount, type Mounted } from "./helpers/mount";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));
// Signed out: no account presets to merge, and saves go nowhere.
vi.mock("@debate-ai/round/src/round/user-settings-client", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchUserSettings: async () => null,
  saveOutlineFilterPresetOp: async () => {},
}));

type PullState = typeof import("@debate-ai/research-evidence/src/account-sync/tool-record-pull-state");

let view: Mounted | null = null;
let pull: PullState;
const scrolled: Element[] = [];

function outline(roundId: string): ArgumentTreeRecord {
  const node: ArgumentTreeNode = {
    id: `${roundId}-0`,
    rowIndex: 0,
    isHeading: false,
    content: `Argument from ${roundId}`,
    originSpeech: "1AC",
    lastSpeech: "1AC",
    sideKey: "primary",
    isUnanswered: true,
    entries: [],
    children: [],
  };
  return { roundId, tree: [node] };
}

const panel = async () =>
  createElement((await import("../src/panels/ArgumentTreePanel")).ArgumentTreePanel);

/** Seeds outlines into storage, then mounts the panel with `search` as the URL query. */
async function open(search: string, roundIds: string[], before?: (state: PullState) => void) {
  localStorage.setItem("argumentTrees", JSON.stringify(roundIds.map(outline)));
  nav.params = new URLSearchParams(search);
  before?.(pull);
  view = await mount(await panel());
  await flush(async () => {});
  return view.container;
}

/** Writes outlines into the store the way the account merge does (it fires the `storage` event). */
async function mergeFromAccount(roundIds: string[]) {
  const { findToolRecordCollection } = await import(
    "@debate-ai/research-evidence/src/account-sync/toolRecordCollections"
  );
  const { writeLocalToolRecords } = await import("@debate-ai/research-evidence/src/account-sync/tool-record-mirror");
  await flush(async () => {
    writeLocalToolRecords(findToolRecordCollection("argumentTrees")!, roundIds.map(outline));
  });
}

async function step(change: (state: PullState) => void) {
  await flush(async () => {
    change(pull);
  });
}

const note = () =>
  Array.from(view!.container.querySelectorAll('[role="status"]')).find((el) => /outline of round/i.test(el.textContent ?? ""))
    ?.textContent ?? null;
const linkedCards = () => view!.container.querySelectorAll('[data-linked="true"]');

beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem("argumentTreeViewMode", "outline");
  vi.resetModules();
  pull = await import("@debate-ai/research-evidence/src/account-sync/tool-record-pull-state");
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  pull.resetToolRecordPull();
});

describe("argument tree links", () => {
  it("link to the outline page with the round id encoded", () => {
    expect(ARGUMENT_TREE_PAGE_HREF).toBe("/outline");
    expect(ARGUMENT_TREE_LINK_PARAM).toBe("outlineRound");
    expect(buildArgumentTreeOpenHref("42")).toBe("/outline?outlineRound=42");
    expect(buildArgumentTreeOpenHref("Semis & #2")).toBe("/outline?outlineRound=Semis%20%26%20%232");
  });

  it("accept only a trimmed, non-blank, short id without control characters", () => {
    expect(parseArgumentTreeLinkId("  42 ")).toBe("42");
    expect(parseArgumentTreeLinkId("x".repeat(ARGUMENT_TREE_LINK_ID_MAX))).toHaveLength(ARGUMENT_TREE_LINK_ID_MAX);
    for (const bad of [undefined, null, 42, {}, "", "   ", "x".repeat(ARGUMENT_TREE_LINK_ID_MAX + 1), "a\u0000b", "a\u007fb"]) {
      expect(parseArgumentTreeLinkId(bad)).toBeNull();
    }
  });
});

describe("ArgumentTreePanel ?outlineRound=", () => {
  it("outlines and scrolls to the linked round only", async () => {
    const container = await open("outlineRound=2", ["1", "2", "3"]);
    const linked = linkedCards();
    expect(linked).toHaveLength(1);
    expect(linked[0].textContent).toContain("Round 2");
    expect(linked[0].textContent).toContain("Argument from 2");
    expect(linked[0].getAttribute("aria-current")).toBe("true");
    expect(container.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
    expect(scrolled).toEqual([linked[0]]);
    expect(note()).toBeNull();
  });

  it("trims the id from the URL", async () => {
    await open("outlineRound=%201%20", ["1"]);
    expect(linkedCards()[0]?.textContent).toContain("Round 1");
  });

  it("looks in the account while the pull runs, then outlines a round that arrives with it", async () => {
    await open("outlineRound=9", ["1"], (s) => s.beginToolRecordPull());
    expect(note()).toBe("Looking for the outline of Round 9 in your account…");

    await mergeFromAccount(["1", "9"]);
    await step((s) => s.markToolRecordCollectionPulled("argumentTrees", true));

    expect(note()).toBeNull();
    const linked = linkedCards();
    expect(linked).toHaveLength(1);
    expect(linked[0].textContent).toContain("Round 9");
    expect(scrolled).toEqual([linked[0]]);
  });

  it("waits on its own collection, not another one", async () => {
    await open("outlineRound=9", [], (s) => s.beginToolRecordPull());
    await step((s) => s.markToolRecordCollectionPulled("argumentTreeFilters", true));
    expect(note()).toBe("Looking for the outline of Round 9 in your account…");
  });

  it("says the account was checked once the pull finds nothing, even with no saved outlines", async () => {
    await open("outlineRound=gone", [], (s) => s.beginToolRecordPull());
    await step((s) => s.markToolRecordCollectionPulled("argumentTrees", true));
    expect(note()).toContain("The outline of Round gone isn't on this device or in your account");
    expect(view!.container.textContent).toContain("No argument outlines yet.");
    expect(scrolled).toEqual([]);
  });

  it("says the account couldn't be checked outside the app shell or when signed out", async () => {
    await open("outlineRound=gone", ["1"]);
    expect(note()).toContain("The outline of Round gone isn't on this device, and your account couldn't be checked");
    expect(linkedCards()).toHaveLength(0);
  });

  it("changes nothing without the param or with a blank one", async () => {
    for (const search of ["", "outlineRound=%20%20"]) {
      const container = await open(search, ["1"]);
      expect(container.textContent).toContain("Round 1");
      expect(container.querySelector('[data-linked="true"]')).toBeNull();
      expect(note()).toBeNull();
      expect(scrolled).toEqual([]);
      await view!.unmount();
      view = null;
      vi.resetModules();
    }
  });
});
