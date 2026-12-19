// @vitest-environment jsdom
/**
 * @fileoverview `?challenge=` deep links on the Online Challenges board — the
 * link every challenge notification carries. The named challenge is outlined,
 * marked `aria-current`, expanded and scrolled into view, and listed under
 * Finished even when it is older than the newest twenty. A challenge the
 * board's 200-challenge read leaves out is looked up once by id; an id that
 * isn't the viewer's shows a note instead.
 */

import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { CHALLENGES_BOARD_HREF, CHALLENGE_LINK_PARAM, buildChallengeOpenHref } from "../../src/debate-challenges/links";
import { summarizeChallenges } from "../../src/debate-challenges/rewards";
import type { ChallengeBoardResponse, DebateChallenge } from "../../src/debate-challenges/types";
import { flush, mount, type Mounted } from "../helpers/mount";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));
vi.mock("@debate-ai/community", () => ({ recordDebaterActivity: vi.fn() }));

const viewer = { id: "alice", name: "Alice", imageUrl: null };
const bob = { id: "bob", name: "Bob", imageUrl: null };

function challenge(id: string, extra: Partial<DebateChallenge> = {}): DebateChallenge {
  return {
    id,
    status: "active",
    format: "pf",
    topic: `Resolved: topic ${id}.`,
    note: "",
    challenger: viewer,
    opponent: bob,
    vsAi: false,
    aiLevel: null,
    challengerSide: "aff",
    viewerSide: "aff",
    speeches: [{ side: "aff", authorId: "alice", text: `Speech in ${id}.`, submittedAt: 1 }],
    turnId: "bob",
    deadlineAt: Math.floor(Date.now() / 1000) + 86400,
    winnerSide: null,
    decisionMethod: null,
    decision: "",
    reward: null,
    moves: [],
    createdAt: 1,
    updatedAt: 1,
    completedAt: null,
    ...extra,
  };
}

const finished = (id: string) =>
  challenge(id, { status: "complete", turnId: null, deadlineAt: null, winnerSide: "aff", decisionMethod: "judge", completedAt: 2 });

function board(challenges: DebateChallenge[]): ChallengeBoardResponse {
  const { stats, trophies } = summarizeChallenges([]);
  return { viewer, challenges, stats, trophies };
}

let view: Mounted | null = null;
const scrolled: Element[] = [];

async function open(
  search: string,
  loadBoard: () => Promise<ChallengeBoardResponse | null>,
  loadChallenge: (id: string) => Promise<DebateChallenge | null> = async () => null,
  updateChallenge = vi.fn(async (_id: string, _update: unknown) => challenge("x")),
) {
  nav.params = new URLSearchParams(search);
  const { ChallengesPanel } = await import("../../src/debate-challenges/ui/ChallengesPanel");
  view = await mount(createElement(ChallengesPanel, { loadBoard, loadChallenge, updateChallenge, recordActivity: vi.fn() }));
  await flush(async () => {});
  return view.container;
}

const status = (container: HTMLElement) => container.querySelector('[data-testid="challenge-link-status"]')?.textContent ?? null;

const rows = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLElement>('[data-testid="debate-challenge"]'));
const linkedRows = (container: HTMLElement) => rows(container).filter((row) => row.getAttribute("aria-current") === "true");
const MISSING_NOTE = "The linked challenge isn't on your board.";

beforeEach(() => {
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("buildChallengeOpenHref", () => {
  it("links to the Online Challenges tab with the challenge id encoded", () => {
    expect(CHALLENGES_BOARD_HREF).toBe("/practice/debates?section=challenges");
    expect(CHALLENGE_LINK_PARAM).toBe("challenge");
    expect(buildChallengeOpenHref("c1")).toBe("/practice/debates?section=challenges&challenge=c1");
    expect(buildChallengeOpenHref("a&b c")).toBe("/practice/debates?section=challenges&challenge=a%26b%20c");
  });

  it("round-trips through URLSearchParams to the same id", () => {
    const url = new URL(buildChallengeOpenHref("x/y?z=1&w"), "https://example.test");
    expect(url.searchParams.get(CHALLENGE_LINK_PARAM)).toBe("x/y?z=1&w");
    expect(url.searchParams.get("section")).toBe("challenges");
  });
});

describe("ChallengesPanel ?challenge= links", () => {
  it("outlines, expands and scrolls to the linked challenge only", async () => {
    const container = await open("section=challenges&challenge=c2", async () => board([challenge("c1"), challenge("c2")]));
    const linked = linkedRows(container);
    expect(linked).toHaveLength(1);
    expect(linked[0].getAttribute("data-linked")).toBe("true");
    expect(linked[0].textContent).toContain("topic c2");
    // Waiting on the opponent would normally start folded; the link opens it.
    expect(linked[0].querySelector("button")?.getAttribute("aria-expanded")).toBe("true");
    expect(linked[0].textContent).toContain("Speech in c2.");
    const other = rows(container).find((row) => row !== linked[0]);
    expect(other?.querySelector("button")?.getAttribute("aria-expanded")).toBe("false");
    expect(scrolled).toEqual([linked[0]]);
    expect(container.textContent).not.toContain(MISSING_NOTE);
  });

  it("marks nothing without a link", async () => {
    const container = await open("section=challenges", async () => board([challenge("c1")]));
    expect(rows(container)).toHaveLength(1);
    expect(linkedRows(container)).toHaveLength(0);
    expect(scrolled).toHaveLength(0);
    expect(container.textContent).not.toContain(MISSING_NOTE);
  });

  it("trims the linked id", async () => {
    const container = await open("challenge=%20c1%20", async () => board([challenge("c1")]));
    expect(linkedRows(container)).toHaveLength(1);
  });

  it("lists a linked finished round older than the newest twenty", async () => {
    const done = Array.from({ length: 22 }, (_, i) => finished(`f${i}`));
    const unlinked = await open("", async () => board(done));
    expect(rows(unlinked)).toHaveLength(20);
    await view?.unmount();

    const container = await open("challenge=f21", async () => board(done));
    const all = rows(container);
    expect(all).toHaveLength(21);
    expect(linkedRows(container)).toEqual([all[20]]);
    expect(all[20].textContent).toContain("topic f21");
    expect(scrolled).toHaveLength(1);
  });

  it("doesn't list a linked challenge twice when it is already shown", async () => {
    const container = await open("challenge=f0", async () => board([challenge("c1"), finished("f0")]));
    expect(rows(container)).toHaveLength(2);
    expect(linkedRows(container)).toHaveLength(1);
  });

  it("shows a note when the linked challenge isn't on the board", async () => {
    const container = await open("challenge=someone-else", async () => board([challenge("c1")]));
    expect(container.textContent).toContain(MISSING_NOTE);
    expect(linkedRows(container)).toHaveLength(0);
    expect(scrolled).toHaveLength(0);
  });

  it("shows the note on an empty board too", async () => {
    const container = await open("challenge=c9", async () => board([]));
    expect(container.textContent).toContain(MISSING_NOTE);
    expect(rows(container)).toHaveLength(0);
  });

  it("asks a signed-out reader to sign in, without the missing note", async () => {
    const container = await open("challenge=c1", async () => null);
    expect(container.textContent).toContain("Sign in");
    expect(container.textContent).not.toContain(MISSING_NOTE);
  });

  it("shows no missing note when the board fails to load", async () => {
    const container = await open("challenge=c1", async () => {
      throw new Error("Board down");
    });
    expect(container.textContent).toContain("Could not load your challenges.");
    expect(container.textContent).not.toContain(MISSING_NOTE);
  });
});

describe("ChallengesPanel ?challenge= links older than the board", () => {
  it("looks the challenge up once and lists it last under Finished, outlined and scrolled to", async () => {
    const loadChallenge = vi.fn(async (id: string) => finished(id));
    const container = await open("challenge=old1", async () => board([challenge("c1"), finished("f0")]), loadChallenge);
    expect(loadChallenge).toHaveBeenCalledTimes(1);
    expect(loadChallenge).toHaveBeenCalledWith("old1");
    const all = rows(container);
    expect(all).toHaveLength(3);
    expect(linkedRows(container)).toEqual([all[2]]);
    expect(all[2].textContent).toContain("topic old1");
    expect(scrolled).toEqual([all[2]]);
    expect(status(container)).toBeNull();
  });

  it("lists a looked-up open round in its own group and never claims for it", async () => {
    const reward = { xp: 40, won: true, boost: 1, claimed: false } as unknown as DebateChallenge["reward"];
    const loadChallenge = vi.fn(async (id: string) => challenge(id, { turnId: "alice", reward, moves: ["speak", "claim"] }));
    const updateChallenge = vi.fn(async (_id: string, _update: unknown) => challenge("x"));
    const container = await open("challenge=old2", async () => board([finished("f0")]), loadChallenge, updateChallenge);
    const linked = linkedRows(container);
    expect(linked).toHaveLength(1);
    expect(linked[0].textContent).toContain("topic old2");
    // Your turn comes before Finished, so the looked-up round is listed first.
    expect(rows(container)[0]).toBe(linked[0]);
    expect(updateChallenge).not.toHaveBeenCalled();
  });

  it("doesn't look anything up when the board holds the challenge, without a link, signed out or on a board error", async () => {
    const loadChallenge = vi.fn(async (id: string) => finished(id));
    await open("challenge=c1", async () => board([challenge("c1")]), loadChallenge);
    await view?.unmount();
    await open("", async () => board([challenge("c1")]), loadChallenge);
    await view?.unmount();
    await open("challenge=c1", async () => null, loadChallenge);
    await view?.unmount();
    await open("challenge=c1", async () => {
      throw new Error("Board down");
    }, loadChallenge);
    expect(loadChallenge).not.toHaveBeenCalled();
  });

  it("says it is looking while the lookup runs, without the missing note", async () => {
    let answer: (found: DebateChallenge | null) => void = () => {};
    const loadChallenge = vi.fn(() => new Promise<DebateChallenge | null>((resolve) => (answer = resolve)));
    const container = await open("challenge=old3", async () => board([challenge("c1")]), loadChallenge);
    expect(status(container)).toBe("Looking for the linked challenge in your account…");
    expect(container.textContent).not.toContain(MISSING_NOTE);
    await flush(async () => answer(finished("old3")));
    expect(status(container)).toBeNull();
    expect(linkedRows(container)).toHaveLength(1);
  });

  it("keeps the missing note when the challenge isn't the viewer's", async () => {
    const container = await open("challenge=theirs", async () => board([challenge("c1")]), async () => null);
    expect(status(container)).toContain(MISSING_NOTE);
    expect(linkedRows(container)).toHaveLength(0);
  });

  it("treats a lookup that answers a different id as missing", async () => {
    const container = await open("challenge=want", async () => board([]), async () => finished("other"));
    expect(status(container)).toContain(MISSING_NOTE);
    expect(rows(container)).toHaveLength(0);
  });

  it("says why when the lookup fails", async () => {
    const container = await open("challenge=old4", async () => board([]), async () => {
      throw new Error("Server busy");
    });
    expect(status(container)).toBe(
      "The linked challenge isn't among your newest challenges, and looking it up didn't work: Server busy",
    );
  });
});
