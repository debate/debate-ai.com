// @vitest-environment jsdom
/**
 * @fileoverview `?rebuttalDrill=` deep links on the Rebuttal Playlists board —
 * the link Settings → More saved work → Rebuttal drills → Manage puts on each
 * drill. The named drill is outlined, marked `aria-current` and scrolled into
 * view, and shown even when the board would leave it out (cancelled, or an
 * older judged drill). An id the board doesn't hold (it reads the newest 300)
 * is looked up once by id and listed last; an id that isn't the viewer's shows
 * a note instead.
 */

import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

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

type LoadDrill = (id: string) => Promise<RebuttalDrill | null>;

async function open(
  search: string,
  loadBoard: () => Promise<RebuttalBoardResponse | null>,
  loadDrill: LoadDrill = async () => null,
  recordActivity = vi.fn(),
) {
  nav.params = new URLSearchParams(search);
  const { RebuttalPlaylistsPanel } = await import("../../src/rebuttal-playlists/ui/RebuttalPlaylistsPanel");
  view = await mount(createElement(RebuttalPlaylistsPanel, { loadBoard, loadDrill, recordActivity }));
  await flush(async () => {});
  return view.container;
}

const cards = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLElement>('[data-testid="rebuttal-drill"]'));
const linkedCards = (container: HTMLElement) => cards(container).filter((card) => card.getAttribute("aria-current") === "true");
const MISSING_NOTE = "The linked rebuttal drill isn't on your board.";
const LOOKING_NOTE = "Looking for the linked rebuttal drill in your account…";
const linkStatus = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[data-testid="rebuttal-drill-link-status"]')?.textContent ?? null;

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

describe("RebuttalPlaylistsPanel links to drills older than the board", () => {
  it("looks up a drill the board doesn't hold and lists it last, outlined", async () => {
    const loadDrill = vi.fn<LoadDrill>(async (id) => drill(id, { status: "complete", winnerSide: "aff" }));
    const recordActivity = vi.fn();
    const container = await open("rebuttalDrill=old", async () => board([drill("d1")]), loadDrill, recordActivity);
    expect(loadDrill).toHaveBeenCalledTimes(1);
    expect(loadDrill).toHaveBeenCalledWith("old");
    const all = cards(container);
    expect(all).toHaveLength(2);
    expect(all[1].textContent).toContain("Round old");
    expect(linkedCards(container)).toEqual([all[1]]);
    expect(scrolled).toEqual([all[1]]);
    expect(linkStatus(container)).toBeNull();
    // An old drill found by id doesn't pay Debater Level XP for its win.
    expect(recordActivity).not.toHaveBeenCalledWith("practice_win", expect.anything());
  });

  it("doesn't look up a drill the board already holds", async () => {
    const loadDrill = vi.fn<LoadDrill>(async () => null);
    await open("rebuttalDrill=d1", async () => board([drill("d1")]), loadDrill);
    expect(loadDrill).not.toHaveBeenCalled();
  });

  it("doesn't look anything up without a link, signed out, or when the board fails", async () => {
    const loadDrill = vi.fn<LoadDrill>(async () => null);
    await open("", async () => board([drill("d1")]), loadDrill);
    await view?.unmount();
    await open("rebuttalDrill=d1", async () => null, loadDrill);
    await view?.unmount();
    await open("rebuttalDrill=d1", async () => {
      throw new Error("Board down");
    }, loadDrill);
    expect(loadDrill).not.toHaveBeenCalled();
  });

  it("says it is looking while the lookup runs, then shows the missing note when it isn't the viewer's", async () => {
    let answer: (drill: RebuttalDrill | null) => void = () => {};
    const loadDrill = vi.fn<LoadDrill>(() => new Promise((resolve) => (answer = resolve)));
    const container = await open("rebuttalDrill=someone-else", async () => board([drill("d1")]), loadDrill);
    expect(linkStatus(container)).toBe(LOOKING_NOTE);
    expect(container.textContent).not.toContain(MISSING_NOTE);
    await flush(async () => answer(null));
    expect(linkStatus(container)).toContain(MISSING_NOTE);
    expect(linkedCards(container)).toHaveLength(0);
    expect(loadDrill).toHaveBeenCalledTimes(1);
  });

  it("treats a lookup answering a different drill as not found", async () => {
    const container = await open("rebuttalDrill=old", async () => board([]), async () => drill("other"));
    expect(linkStatus(container)).toContain(MISSING_NOTE);
    expect(cards(container)).toHaveLength(0);
  });

  it("says looking it up failed, with the reason, when the lookup throws", async () => {
    const container = await open("rebuttalDrill=old", async () => board([drill("d1")]), async () => {
      throw new Error("Lookup down");
    });
    const status = linkStatus(container);
    expect(status).toContain("looking it up didn't work: Lookup down");
    expect(status).not.toContain(MISSING_NOTE);
    expect(linkedCards(container)).toHaveLength(0);
  });

  it("falls back to a generic reason for a lookup failure without a message", async () => {
    const container = await open("rebuttalDrill=old", async () => board([]), async () => {
      throw "nope";
    });
    expect(linkStatus(container)).toContain("Could not look up the drill.");
  });
});
