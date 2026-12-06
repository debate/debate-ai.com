// @vitest-environment jsdom
/**
 * @fileoverview `?rebuttalDrill=` deep links on the Rebuttal Playlists board —
 * the link Settings → More saved work → Rebuttal drills → Manage puts on each
 * drill. The named drill is outlined, marked `aria-current` and scrolled into
 * view, and shown even when the board would leave it out (cancelled, or an
 * older judged drill); an id that isn't on the board shows a note instead.
 */

import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  REBUTTAL_DRILL_LINK_PARAM,
  REBUTTAL_DRILLS_PAGE_HREF,
  buildRebuttalDrillOpenHref,
} from "../../src/rebuttal-playlists/links";
import type { RebuttalBoardResponse, RebuttalDrill } from "../../src/rebuttal-playlists/types";
import { flush, mount, type Mounted } from "../helpers/mount";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));
vi.mock("@debate-ai/community", () => ({ recordDebaterActivity: vi.fn() }));

const viewer = { id: "alice", name: "Alice", imageUrl: null };

function drill(id: string, extra: Partial<RebuttalDrill> = {}): RebuttalDrill {
  const seat = (side: "aff" | "neg") => ({ side, person: null, submitted: false, recorded: false, text: null, coachLeft: 3 });
  return {
    id,
    playlistId: "policy-finals",
    videoId: "HXGNNhOxrBw",
    format: "policy",
    topic: `Round ${id}`,
    speech: "2AR",
    status: "writing",
    vsAi: true,
    viewerSide: "aff",
    aff: { ...seat("aff"), person: viewer },
    neg: { ...seat("neg"), person: { id: "ai", name: "AI partner", imageUrl: null } },
    winnerSide: null,
    decision: "",
    moves: ["submit", "coach"],
    createdAt: 1,
    updatedAt: 1,
    completedAt: null,
    ...extra,
  };
}

const board = (drills: RebuttalDrill[]): RebuttalBoardResponse => ({ viewer, drills, openSeats: [] });

let view: Mounted | null = null;
const scrolled: Element[] = [];

async function open(search: string, loadBoard: () => Promise<RebuttalBoardResponse | null>) {
  nav.params = new URLSearchParams(search);
  const { RebuttalPlaylistsPanel } = await import("../../src/rebuttal-playlists/ui/RebuttalPlaylistsPanel");
  view = await mount(createElement(RebuttalPlaylistsPanel, { loadBoard, recordActivity: vi.fn() }));
  await flush(async () => {});
  return view.container;
}

const cards = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLElement>('[data-testid="rebuttal-drill"]'));
const linkedCards = (container: HTMLElement) => cards(container).filter((card) => card.getAttribute("aria-current") === "true");
const MISSING_NOTE = "The linked rebuttal drill isn't on your board.";

beforeEach(() => {
  localStorage.clear();
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("buildRebuttalDrillOpenHref", () => {
  it("links to the Drills tab with the drill id encoded", () => {
    expect(REBUTTAL_DRILLS_PAGE_HREF).toBe("/practice/debates?section=drills");
    expect(REBUTTAL_DRILL_LINK_PARAM).toBe("rebuttalDrill");
    expect(buildRebuttalDrillOpenHref("d1")).toBe("/practice/debates?section=drills&rebuttalDrill=d1");
    expect(buildRebuttalDrillOpenHref("a&b c")).toBe("/practice/debates?section=drills&rebuttalDrill=a%26b%20c");
  });

  it("round-trips through URLSearchParams to the same id", () => {
    const href = buildRebuttalDrillOpenHref("x/y?z=1&w");
    expect(new URL(href, "https://example.test").searchParams.get(REBUTTAL_DRILL_LINK_PARAM)).toBe("x/y?z=1&w");
  });
});

describe("RebuttalPlaylistsPanel ?rebuttalDrill= links", () => {
  it("outlines and scrolls to the linked drill only", async () => {
    const container = await open("section=drills&rebuttalDrill=d2", async () => board([drill("d1"), drill("d2")]));
    const linked = linkedCards(container);
    expect(linked).toHaveLength(1);
    expect(linked[0].textContent).toContain("Round d2");
    expect(linked[0].getAttribute("data-linked")).toBe("true");
    expect(scrolled).toEqual([linked[0]]);
    expect(container.textContent).not.toContain(MISSING_NOTE);
  });

  it("marks nothing without a link", async () => {
    const container = await open("section=drills", async () => board([drill("d1")]));
    expect(cards(container)).toHaveLength(1);
    expect(linkedCards(container)).toHaveLength(0);
    expect(scrolled).toHaveLength(0);
    expect(container.textContent).not.toContain(MISSING_NOTE);
  });

  it("trims the linked id", async () => {
    const container = await open("rebuttalDrill=%20d1%20", async () => board([drill("d1")]));
    expect(linkedCards(container)).toHaveLength(1);
  });

  it("shows a linked cancelled drill, which the list otherwise leaves out", async () => {
    const drills = [drill("open"), drill("gone", { status: "cancelled" })];
    const unlinked = await open("", async () => board(drills));
    expect(cards(unlinked).map((card) => card.textContent)).not.toContainEqual(expect.stringContaining("Round gone"));
    await view?.unmount();

    const container = await open("rebuttalDrill=gone", async () => board(drills));
    const all = cards(container);
    expect(all).toHaveLength(2);
    expect(all[1].textContent).toContain("Cancelled.");
    expect(linkedCards(container)).toEqual([all[1]]);
  });

  it("shows a linked judged drill older than the newest fifteen", async () => {
    const judged = Array.from({ length: 17 }, (_, i) => drill(`j${i}`, { status: "complete", winnerSide: "aff" }));
    const container = await open("rebuttalDrill=j16", async () => board(judged));
    const all = cards(container);
    expect(all).toHaveLength(16);
    expect(linkedCards(container)[0].textContent).toContain("Round j16");
    expect(scrolled).toHaveLength(1);
  });

  it("doesn't list a linked drill twice when it is already shown", async () => {
    const container = await open("rebuttalDrill=d1", async () => board([drill("d1"), drill("d2", { status: "complete" })]));
    expect(cards(container)).toHaveLength(2);
  });

  it("shows a note when the linked drill isn't on the board", async () => {
    const container = await open("rebuttalDrill=someone-else", async () => board([drill("d1")]));
    expect(container.textContent).toContain(MISSING_NOTE);
    expect(linkedCards(container)).toHaveLength(0);
    expect(scrolled).toHaveLength(0);
  });

  it("shows the note on an empty board too", async () => {
    const container = await open("rebuttalDrill=d9", async () => board([]));
    expect(container.textContent).toContain(MISSING_NOTE);
    expect(cards(container)).toHaveLength(0);
  });

  it("asks a signed-out reader to sign in, without the missing note", async () => {
    const container = await open("rebuttalDrill=d1", async () => null);
    expect(container.textContent).toContain("Sign in");
    expect(container.textContent).not.toContain(MISSING_NOTE);
  });

  it("shows no missing note when the board fails to load", async () => {
    const container = await open("rebuttalDrill=d1", async () => {
      throw new Error("Board down");
    });
    expect(container.textContent).toContain("Board down");
    expect(container.textContent).not.toContain(MISSING_NOTE);
  });
});
