// @vitest-environment jsdom
/**
 * @fileoverview `?comment=` deep links on the Daily Best Card Challenge — the
 * link Settings → More saved work → Best-card comments → Manage puts on each
 * saved comment. The named comment is outlined, marked `aria-current` and
 * scrolled into view once; a comment that isn't on this device, or whose day
 * has no announced winner here, shows a note instead. The account-sync fetch
 * is stubbed to a signed-out `401` unless a test says otherwise.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement, type FC } from "react";

import type { DailyBestCardPanel as DailyBestCardPanelType } from "../src/panels/DailyBestCardPanel";
import { saveContribution } from "@debate-ai/research-evidence/src/state/contributions";
import type { AttributedContribution } from "@debate-ai/research-evidence/src/lib/contribution-leaderboard";
import { announceDailyBestCard } from "../src/state/dailyBestCardAnnouncements";
import {
  DAILY_BEST_CARD_COMMENT_LINK_PARAM,
  DAILY_BEST_CARD_PAGE_HREF,
  buildDailyBestCardCommentOpenHref,
  postDailyBestCardComment,
} from "../src/state/dailyBestCardComments";
import { flush, mount, type Mounted } from "./helpers/mount";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type PanelProps = NonNullable<Parameters<typeof DailyBestCardPanelType>[0]>;

const NOW = new Date("2026-04-08T12:00:00Z");
const MONDAY = new Date("2026-04-06T12:00:00Z").getTime();

function announceMonday(): void {
  saveContribution({
    id: "monday-card",
    contributorId: "bob",
    kind: "card",
    likes: 1,
    saves: 2,
    qualitySignals: [1],
    reviewerEndorsements: [],
    submittedAt: MONDAY,
  } as AttributedContribution & { submittedAt: number });
  announceDailyBestCard(MONDAY);
}

let view: Mounted | null = null;
const scrolled: Element[] = [];

/** Mounts a freshly imported panel, so the hook's once-per-page-load account merge starts over. */
async function open(linkedCommentId?: string | null) {
  vi.resetModules();
  const { DailyBestCardPanel } = await import("../src/panels/DailyBestCardPanel");
  view = await mount(createElement(DailyBestCardPanel as FC<PanelProps>, { linkedCommentId }));
  await flush(async () => {});
  return view.container;
}

const current = (root: ParentNode) => Array.from(root.querySelectorAll("[aria-current='true']"));
const note = (root: ParentNode) => root.querySelector("[role='status']");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  localStorage.clear();
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 401 })));
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("buildDailyBestCardCommentOpenHref", () => {
  it("links to the Daily Best Card page with the comment id encoded", () => {
    expect(DAILY_BEST_CARD_PAGE_HREF).toBe("/research/cards/best-card");
    expect(DAILY_BEST_CARD_COMMENT_LINK_PARAM).toBe("comment");
    expect(buildDailyBestCardCommentOpenHref("dbc-comment-1")).toBe("/research/cards/best-card?comment=dbc-comment-1");
    expect(buildDailyBestCardCommentOpenHref("a b&c?#")).toBe("/research/cards/best-card?comment=a%20b%26c%3F%23");
  });
});

describe("DailyBestCardPanel ?comment= deep link", () => {
  it("outlines, marks and scrolls to the linked comment once", async () => {
    announceMonday();
    postDailyBestCardComment({ dayKey: "2026-04-06", authorId: "dan", text: "First" });
    const linked = postDailyBestCardComment({ dayKey: "2026-04-06", authorId: "erin", text: "Second" });

    const root = await open(linked.id);
    const marked = current(root);
    expect(marked).toHaveLength(1);
    expect(marked[0].textContent).toContain("Second");
    expect(marked[0].className).toContain("ring-2");
    expect(scrolled).toEqual([marked[0]]);
    expect(note(root)).toBeNull();

    // Re-renders (another tab's write) don't scroll again.
    await flush(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(scrolled).toHaveLength(1);
  });

  it("trims the id", async () => {
    announceMonday();
    const linked = postDailyBestCardComment({ dayKey: "2026-04-06", authorId: "dan", text: "Hi" });
    const root = await open(`  ${linked.id} `);
    expect(current(root)).toHaveLength(1);
  });

  it("finds a comment that only arrives with the account merge", async () => {
    announceMonday();
    const remote = { id: "dbc-remote-1", dayKey: "2026-04-06", authorId: "gil", text: "From my laptop", postedAt: MONDAY + 1 };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) =>
        !init?.method || init.method === "GET"
          ? new Response(JSON.stringify([remote]), { status: 200, headers: { "Content-Type": "application/json" } })
          : new Response(null, { status: 200 }),
      ),
    );
    const root = await open("dbc-remote-1");
    await flush(async () => {});
    const marked = current(root);
    expect(marked).toHaveLength(1);
    expect(marked[0].textContent).toContain("From my laptop");
    expect(scrolled).toEqual([marked[0]]);
    expect(note(root)).toBeNull();
  });

  it("shows a note for a comment that isn't on this device", async () => {
    announceMonday();
    postDailyBestCardComment({ dayKey: "2026-04-06", authorId: "dan", text: "Hi" });
    const root = await open("dbc-gone");
    expect(note(root)?.textContent).toContain("That comment isn't on this device");
    expect(current(root)).toHaveLength(0);
    expect(scrolled).toHaveLength(0);
  });

  it("shows a note for a comment whose day has no announced winner here", async () => {
    const orphan = postDailyBestCardComment({ dayKey: "2026-04-01", authorId: "dan", text: "Orphan" });
    const root = await open(orphan.id);
    expect(note(root)?.textContent).toContain("its day has no announced winner here");
    expect(scrolled).toHaveLength(0);
  });

  it("changes nothing with no id or a blank one", async () => {
    announceMonday();
    postDailyBestCardComment({ dayKey: "2026-04-06", authorId: "dan", text: "Hi" });
    for (const id of [undefined, null, "", "   "]) {
      const root = await open(id);
      expect(current(root)).toHaveLength(0);
      expect(note(root)).toBeNull();
      await view?.unmount();
      view = null;
    }
    expect(scrolled).toHaveLength(0);
  });
});
