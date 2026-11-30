// @vitest-environment jsdom
/**
 * @fileoverview The rest of the Rebuttal Playlists page: loading and failure
 * states, the rank ladder, level filters, opening a playlist and starting
 * drills (partner found or not, failures), every drill card state (writing,
 * coaching, waiting, judged), Debater Level XP for wins, and the progress chart.
 */

import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { drillStatusLine, RebuttalPlaylistsPanel, type RebuttalPlaylistsPanelProps } from "../../src/rebuttal-playlists/ui/RebuttalPlaylistsPanel";
import { PlaylistProgressChart } from "../../src/rebuttal-playlists/ui/PlaylistProgressChart";
import { REBUTTAL_PLAYLISTS } from "../../src/rebuttal-playlists/playlists";
import type { RebuttalBoardResponse, RebuttalDrill } from "../../src/rebuttal-playlists/types";
import { MAX_REBUTTAL_LENGTH } from "../../src/rebuttal-playlists/types";
import { button, buttons } from "../helpers/dom";
import { click, flush, mount, type, type Mounted } from "../helpers/mount";

const community = vi.hoisted(() => ({ recordDebaterActivity: vi.fn() }));
vi.mock("@debate-ai/community", () => community);

const viewer = { id: "alice", name: "Alice", imageUrl: null };
const bob = { id: "bob", name: "Bob", imageUrl: null };
const AI = { id: "ai", name: "AI partner", imageUrl: null };
const PLAYLIST = REBUTTAL_PLAYLISTS.find((p) => p.id === "policy-finals")!;
const VIDEO = PLAYLIST.videos[0]!;

type SeatOverrides = Partial<RebuttalDrill["aff"]>;
const seat = (side: "aff" | "neg", extra: SeatOverrides = {}) => ({ side, person: null, submitted: false, recorded: false, text: null, coachLeft: 3, ...extra });

function drill(extra: Partial<RebuttalDrill> = {}): RebuttalDrill {
  return {
    id: "d1",
    playlistId: PLAYLIST.id,
    videoId: VIDEO.videoId,
    format: "policy",
    topic: VIDEO.title,
    speech: "2AR",
    status: "writing",
    vsAi: true,
    viewerSide: "aff",
    aff: seat("aff", { person: viewer }),
    neg: seat("neg", { person: AI }),
    winnerSide: null,
    decision: "",
    moves: ["submit", "coach"],
    createdAt: 1,
    updatedAt: 1,
    completedAt: null,
    ...extra,
  };
}

const board = (drills: RebuttalDrill[] = [], openSeats: RebuttalBoardResponse["openSeats"] = []): RebuttalBoardResponse => ({ viewer, drills, openSeats });
const REBUTTAL = "Extend the link turn they dropped, then weigh it on probability against their four-step impact story.";

let mounted: Mounted | null = null;
async function open(props: RebuttalPlaylistsPanelProps) {
  mounted = await mount(createElement(RebuttalPlaylistsPanel, { recordActivity: vi.fn(), ...props }));
  await flush(async () => {});
  return mounted;
}
const text = () => mounted?.container.textContent ?? "";
const alerts = () => Array.from(mounted?.container.querySelectorAll('[role="alert"]') ?? []).map((el) => el.textContent);
const card = () => mounted!.container.querySelector('[data-testid="rebuttal-drill"]') as HTMLElement;
const textarea = () => card().querySelector("textarea") as HTMLTextAreaElement;

beforeEach(() => {
  localStorage.clear();
  community.recordDebaterActivity.mockClear();
});

afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  vi.restoreAllMocks();
});

describe("drillStatusLine", () => {
  it("says where a drill stands from the viewer's side", () => {
    const waiting = drill({ status: "waiting", vsAi: false, neg: seat("neg") });
    expect(drillStatusLine(waiting)).toBe("Waiting for a partner to take Neg — write yours meanwhile.");
    expect(drillStatusLine({ ...waiting, aff: seat("aff", { person: viewer, submitted: true }) })).toBe("Your rebuttal is in — waiting for a partner on the other side.");
    expect(drillStatusLine({ ...waiting, viewerSide: "neg", aff: seat("aff"), neg: seat("neg", { person: viewer }) })).toContain("take Aff");

    const writing = drill({ status: "writing", neg: seat("neg", { person: bob }) });
    expect(drillStatusLine(writing)).toBe("Bob is writing — your turn.");
    expect(drillStatusLine({ ...writing, neg: seat("neg", { person: bob, submitted: true }) })).toBe("Bob has turned theirs in — your turn.");
    expect(drillStatusLine({ ...writing, neg: seat("neg") })).toBe("Your partner is writing — your turn.");
    const mine = { ...writing, aff: seat("aff", { person: viewer, submitted: true }) };
    expect(drillStatusLine(mine)).toBe("Waiting on Bob's rebuttal.");
    expect(drillStatusLine({ ...mine, neg: seat("neg") })).toBe("Waiting on your partner's rebuttal.");

    expect(drillStatusLine(drill({ status: "judging" }))).toBe("Both rebuttals are in — the AI judge is deciding.");
    expect(drillStatusLine(drill({ status: "complete", winnerSide: "aff" }))).toBe("You won this drill.");
    expect(drillStatusLine(drill({ status: "complete", winnerSide: "neg" }))).toBe("The judge gave this one to the other side.");
    expect(drillStatusLine(drill({ status: "cancelled" }))).toBe("Cancelled.");
  });
});

describe("loading", () => {
  it("shows a loading line, then the sign-in link when signed out", async () => {
    mounted = await mount(createElement(RebuttalPlaylistsPanel, { loadBoard: () => new Promise<never>(() => {}) }));
    expect(text()).toContain("Loading your progress…");
    expect(mounted.container.querySelector('[data-testid="rebuttal-rank"]')).toBeNull();
    await mounted.unmount();
    await open({ loadBoard: async () => null });
    expect(mounted!.container.querySelector('a[href="/login"]')?.textContent).toBe("Sign in");
    expect(text()).not.toContain("Loading your progress");
    expect(text()).toContain("Sign in to start");
    expect(mounted!.container.querySelector('[data-testid="rebuttal-rank"]')).toBeNull();
  });

  it("shows the server's message when the board fails, or a generic one", async () => {
    await open({
      loadBoard: async () => {
        throw new Error("Board is down.");
      },
    });
    expect(alerts()).toEqual(["Board is down."]);
    await mounted!.unmount();
    await open({
      loadBoard: async () => {
        throw "nope";
      },
    });
    expect(alerts()).toEqual(["Could not load your drills."]);
  });

  it("uses the real board client and XP recorder by default", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(board([drill({ status: "complete", winnerSide: "aff" })])), { status: 200 })));
    try {
      mounted = await mount(createElement(RebuttalPlaylistsPanel, { className: "extra" }));
      await flush(async () => {});
      expect(fetch).toHaveBeenCalledWith("/api/rebuttal-drills");
      expect(community.recordDebaterActivity).toHaveBeenCalledWith("practice_win", 1);
      expect(mounted.container.firstElementChild?.className).toContain("extra");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("rank and progress", () => {
  const submittedDrills = (count: number): RebuttalDrill[] =>
    REBUTTAL_PLAYLISTS.flatMap((playlist) =>
      playlist.videos.flatMap((video) =>
        (["aff", "neg"] as const).map((side) =>
          drill({
            id: `${video.videoId}-${side}`,
            playlistId: playlist.id,
            videoId: video.videoId,
            viewerSide: side,
            status: "judging",
            aff: seat("aff", { submitted: side === "aff" }),
            neg: seat("neg", { submitted: side === "neg" }),
          }),
        ),
      ),
    ).slice(0, count);

  it("counts the rebuttals still needed for the next rank, singular and plural", async () => {
    await open({ loadBoard: async () => board(submittedDrills(4)) });
    expect(text()).toContain("1 more rebuttal to JV");
    expect(text()).not.toContain("1 more rebuttals");
    await mounted!.unmount();
    await open({ loadBoard: async () => board(submittedDrills(2)) });
    expect(text()).toContain("3 more rebuttals to JV");
  });

  it("shows the top of the ladder with every playlist complete", async () => {
    await open({ loadBoard: async () => board(submittedDrills(200)) });
    expect(mounted!.container.querySelector('[data-testid="rebuttal-rank"]')?.textContent).toBe("GOAT");
    expect(text()).toContain("Top of the ladder");
    expect(text()).toContain("10/10");
    expect(mounted!.container.querySelector("dl")?.textContent).toContain("200");
  });

  it("shows rebuttals, wins and finished playlists for a few drills", async () => {
    const won = drill({ status: "complete", winnerSide: "aff", aff: seat("aff", { person: viewer, submitted: true, text: "mine" }), neg: seat("neg", { person: AI, submitted: true, text: "theirs" }) });
    await open({ loadBoard: async () => board([won]) });
    const stats = Array.from(mounted!.container.querySelectorAll("dl > div")).map((el) => el.textContent);
    expect(stats).toEqual(["Rebuttals1", "Wins1", "Playlists0/10"]);
  });
});

describe("browsing playlists", () => {
  it("filters the cards by level and says which filter is pressed", async () => {
    await open({ loadBoard: async () => board() });
    const cards = () => Array.from(mounted!.container.querySelectorAll("ul.grid > li"));
    const total = cards().length;
    expect(total).toBe(REBUTTAL_PLAYLISTS.length);
    await click(button(mounted!.container, "College"));
    expect(button(mounted!.container, "College").getAttribute("aria-pressed")).toBe("true");
    expect(button(mounted!.container, "All levels").getAttribute("aria-pressed")).toBe("false");
    expect(cards()).toHaveLength(REBUTTAL_PLAYLISTS.filter((p) => p.level === "college").length);
    expect(cards().length).toBeLessThan(total);
    await click(button(mounted!.container, "All levels"));
    expect(cards()).toHaveLength(total);
  });

  it("shows each card's tags and progress", async () => {
    const done = drill({ aff: seat("aff", { person: viewer, submitted: true }) });
    await open({ loadBoard: async () => board([done]) });
    const first = mounted!.container.querySelector("ul.grid > li")!;
    expect(first.textContent).toContain(PLAYLIST.title);
    expect(first.textContent).toContain("Varsity");
    expect(first.textContent).toContain("Finals");
    expect(first.textContent).toContain("1/10");
  });

  it("opens a playlist from the chart, lists its rounds, and goes back", async () => {
    await open({ loadBoard: async () => board() });
    await click(mounted!.container.querySelector(`[aria-label^="${PLAYLIST.title}: 0 of 10"]`)!);
    expect(text()).toContain(PLAYLIST.description);
    expect(mounted!.container.querySelectorAll("ol > li")).toHaveLength(10);
    expect(text()).toContain("0/10 redone · 0 on both sides · 0 wins");
    expect(mounted!.container.querySelector(`a[href="/videos/${VIDEO.videoId}"]`)).toBeTruthy();
    expect(mounted!.container.querySelector('ul.grid')).toBeNull();
    await click(button(mounted!.container, "All playlists"));
    expect(mounted!.container.querySelector("ol")).toBeNull();
    expect(mounted!.container.querySelector("ul.grid")).toBeTruthy();
  });

  it("marks sides already redone, shows the season and library note, and the waiting students", async () => {
    const done = drill({ aff: seat("aff", { person: viewer, submitted: true }) });
    await open({ loadBoard: async () => board([done], [{ videoId: VIDEO.videoId, side: "neg", count: 3 }]) });
    await click(buttons(mounted!.container, PLAYLIST.title).length ? buttons(mounted!.container, PLAYLIST.title)[0]! : Array.from(mounted!.container.querySelectorAll("ul.grid button"))[0]!);
    const row = mounted!.container.querySelector("ol > li")!;
    expect(row.textContent).toContain("#1 · Barkley Forum Finals · 2018");
    const pills = Array.from(row.querySelectorAll("span.rounded-full"));
    expect(pills[0]?.className).toContain("bg-primary/10");
    expect(pills[1]?.className).not.toContain("bg-primary/10");
    expect(row.querySelector('[title="3 waiting for a Neg partner"]')).toBeTruthy();
    expect(row.querySelector('[title$="partner"]:not([title^="3"])')).toBeNull();
    expect(text()).toContain("1/10 redone · 0 on both sides · 0 wins");
  });

  it("notes the round the library says the negative went for, and hides season 0", async () => {
    await open({ loadBoard: async () => board() });
    const withNote = REBUTTAL_PLAYLISTS.find((p) => p.videos.some((v) => v.lastRebuttal));
    const legacy = REBUTTAL_PLAYLISTS.find((p) => p.videos.some((v) => v.season === 0));
    const openPlaylist = async (title: string) => {
      await click(button(mounted!.container, "All levels"));
      const target = Array.from(mounted!.container.querySelectorAll("ul.grid button")).find((b) => b.textContent?.includes(title))!;
      await click(target);
    };
    if (withNote) {
      await openPlaylist(withNote.title);
      expect(text()).toContain(`went for ${withNote.videos.find((v) => v.lastRebuttal)!.lastRebuttal}`);
      await click(button(mounted!.container, "All playlists"));
    }
    if (legacy) {
      await openPlaylist(legacy.title);
      const index = legacy.videos.findIndex((v) => v.season === 0);
      const row = mounted!.container.querySelectorAll("ol > li")[index]!;
      expect(row.querySelector("p")?.textContent).not.toMatch(/ · 0$/);
    }
  });
});

describe("starting a drill", () => {
  async function openFirstPlaylist(props: RebuttalPlaylistsPanelProps) {
    await open(props);
    await click(mounted!.container.querySelector("ul.grid button")!);
  }
  const redo = (side: "Aff" | "Neg") => click(button(mounted!.container.querySelector("ol > li") as HTMLElement, `Redo ${side}`));
  const row = () => mounted!.container.querySelector("ol > li") as HTMLElement;

  it("pairs with a waiting student and says so", async () => {
    const startDrill = vi.fn(async () => ({ drill: drill({ vsAi: false, neg: seat("neg", { person: bob }) }), joined: true }));
    const loadBoard = vi.fn(async () => board([], [{ videoId: VIDEO.videoId, side: "aff", count: 1 }]));
    await openFirstPlaylist({ loadBoard, startDrill });
    await redo("Neg");
    expect(button(row(), "Find a student partner")).toBeTruthy();
    await click(button(row(), "Find a student partner"));
    await flush(async () => {});
    expect(startDrill).toHaveBeenCalledWith({ playlistId: PLAYLIST.id, videoId: VIDEO.videoId, side: "neg", partner: "partner" });
    expect(text()).toContain("You're paired!");
    expect(loadBoard).toHaveBeenCalledTimes(2);
    expect(button(row(), "Redo Aff")).toBeTruthy();
  });

  it("offers to join a student who is already waiting on the other side", async () => {
    const startDrill = vi.fn(async () => ({ drill: drill(), joined: false }));
    await openFirstPlaylist({ loadBoard: async () => board([], [{ videoId: VIDEO.videoId, side: "aff", count: 2 }]), startDrill });
    await redo("Aff");
    expect(button(row(), "Join a waiting student")).toBeTruthy();
    await click(button(row(), "Join a waiting student"));
    await flush(async () => {});
    expect(text()).toContain("No one is waiting on the other side yet. Your drill is open for 7 days");
  });

  it("starts against the AI", async () => {
    const started = drill();
    const startDrill = vi.fn(async () => ({ drill: started, joined: false }));
    const loadBoard = vi.fn().mockResolvedValueOnce(board()).mockResolvedValue(board([started]));
    await openFirstPlaylist({ loadBoard, startDrill });
    await redo("Aff");
    await click(button(row(), "Vs AI"));
    await flush(async () => {});
    expect(startDrill).toHaveBeenCalledWith({ playlistId: PLAYLIST.id, videoId: VIDEO.videoId, side: "aff", partner: "ai" });
    expect(text()).toContain("Drill started against the AI — write your rebuttal below.");
    expect(mounted!.container.querySelector('[data-testid="rebuttal-drill"]')).toBeTruthy();
  });

  it("lets the student back out of choosing a partner", async () => {
    const startDrill = vi.fn();
    await openFirstPlaylist({ loadBoard: async () => board(), startDrill });
    await redo("Neg");
    await click(mounted!.container.querySelector('[aria-label="Back"]')!);
    expect(button(row(), "Redo Neg")).toBeTruthy();
    expect(startDrill).not.toHaveBeenCalled();
  });

  it("shows why a drill couldn't start, and lets them try again", async () => {
    const startDrill = vi.fn().mockRejectedValueOnce(new Error("You have too many open drills.")).mockRejectedValueOnce("nope");
    await openFirstPlaylist({ loadBoard: async () => board(), startDrill });
    await redo("Aff");
    await click(button(row(), "Vs AI"));
    await flush(async () => {});
    expect(alerts()).toEqual(["You have too many open drills."]);
    expect(button(row(), "Vs AI").disabled).toBe(false);
    await click(button(row(), "Vs AI"));
    await flush(async () => {});
    expect(alerts()).toEqual(["Could not start the drill."]);
  });

  it("signed out, the rounds show but starting is disabled", async () => {
    await openFirstPlaylist({ loadBoard: async () => null });
    expect(text()).toContain("Sign in to start");
    expect(button(row(), "Redo Aff").disabled).toBe(true);
    expect(button(row(), "Redo Neg").disabled).toBe(true);
  });
});

describe("a drill card", () => {
  it("embeds the round on request and hides it again", async () => {
    await open({ loadBoard: async () => board([drill({ vsAi: true })]) });
    expect(text()).toContain(`${PLAYLIST.emoji} ${PLAYLIST.title} · You redo the Aff 2AR · vs AI`);
    expect(card().querySelector("iframe")).toBeNull();
    await click(button(card(), "Watch round"));
    const frame = card().querySelector("iframe")!;
    expect(frame.getAttribute("src")).toBe(`https://www.youtube-nocookie.com/embed/${VIDEO.videoId}`);
    expect(frame.getAttribute("title")).toBe(VIDEO.title);
    await click(button(card(), "Hide round"));
    expect(card().querySelector("iframe")).toBeNull();
  });

  it("falls back to the drill's topic for a video that isn't on any playlist", async () => {
    await open({ loadBoard: async () => board([drill({ playlistId: "gone", videoId: "ZZZZZZZZZZZ", topic: "Some old round", vsAi: false })]) });
    expect(card().textContent).toContain("You redo the Aff 2AR");
    expect(card().textContent).not.toContain("vs AI");
    expect(card().textContent).not.toContain(PLAYLIST.title);
    await click(button(card(), "Watch round"));
    expect(card().querySelector("iframe")?.getAttribute("title")).toBe("Some old round");
  });

  it("keeps Turn in and the coach disabled until there is a draft, and the coach when none are left", async () => {
    await open({ loadBoard: async () => board([drill({ moves: ["submit"] })]) });
    expect(button(card(), "Turn in rebuttal").disabled).toBe(true);
    expect(button(card(), "Ask the AI coach (3 left)").disabled).toBe(true);
    await type(textarea(), "   ");
    expect(button(card(), "Turn in rebuttal").disabled).toBe(true);
    await type(textarea(), REBUTTAL);
    expect(button(card(), "Turn in rebuttal").disabled).toBe(false);
    expect(button(card(), "Ask the AI coach (3 left)").disabled).toBe(true);
    expect(textarea().getAttribute("maxlength")).toBe(String(MAX_REBUTTAL_LENGTH));
  });

  it("asks the coach for help on the draft and shows the answer", async () => {
    const updateDrill = vi.fn(async () => ({ drill: drill({ aff: seat("aff", { person: viewer, coachLeft: 2 }) }), coach: { feedback: "1. Collapse to the link turn." } }));
    const recordActivity = vi.fn();
    await open({ loadBoard: async () => board([drill()]), updateDrill, recordActivity });
    await type(textarea(), REBUTTAL);
    await click(button(card(), "Ask the AI coach (3 left)"));
    await flush(async () => {});
    expect(updateDrill).toHaveBeenCalledWith("d1", { action: "coach", text: REBUTTAL });
    expect(card().querySelector('[role="status"]')?.textContent).toContain("1. Collapse to the link turn.");
    expect(textarea().value).toBe(REBUTTAL);
    expect(button(card(), "Ask the AI coach (2 left)")).toBeTruthy();
    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("clears the coach note when the answer comes back empty", async () => {
    const updateDrill = vi
      .fn()
      .mockResolvedValueOnce({ drill: drill(), coach: { feedback: "First tip" } })
      .mockResolvedValueOnce({ drill: drill() });
    await open({ loadBoard: async () => board([drill()]), updateDrill });
    await type(textarea(), REBUTTAL);
    await click(button(card(), "Ask the AI coach (3 left)"));
    await flush(async () => {});
    expect(card().textContent).toContain("First tip");
    await click(button(card(), "Ask the AI coach (3 left)"));
    await flush(async () => {});
    expect(card().textContent).not.toContain("First tip");
  });

  it("turns in the rebuttal, shows it folded away, and records XP", async () => {
    const turnedIn = drill({ aff: seat("aff", { person: viewer, submitted: true, text: REBUTTAL }), moves: [] });
    const updateDrill = vi.fn(async () => ({ drill: turnedIn }));
    const recordActivity = vi.fn();
    await open({ loadBoard: async () => board([drill()]), updateDrill, recordActivity });
    await type(textarea(), REBUTTAL);
    await click(button(card(), "Turn in rebuttal"));
    await flush(async () => {});
    expect(updateDrill).toHaveBeenCalledWith("d1", { action: "submit", text: REBUTTAL });
    expect(recordActivity).toHaveBeenCalledWith("rebuttal_redo", 1);
    expect(card().querySelector("textarea")).toBeNull();
    const details = card().querySelector("details")!;
    expect(details.textContent).toContain(REBUTTAL);
    expect(details.open).toBe(false);
    expect(card().textContent).toContain("Waiting on AI partner's rebuttal.");
  });

  it("shows a failed update and keeps the draft", async () => {
    const updateDrill = vi.fn().mockRejectedValueOnce(new Error("A rebuttal needs at least 80 characters.")).mockRejectedValueOnce("x");
    const recordActivity = vi.fn();
    await open({ loadBoard: async () => board([drill()]), updateDrill, recordActivity });
    await type(textarea(), REBUTTAL);
    await click(button(card(), "Turn in rebuttal"));
    await flush(async () => {});
    expect(alerts()).toEqual(["A rebuttal needs at least 80 characters."]);
    expect(textarea().value).toBe(REBUTTAL);
    expect(recordActivity).not.toHaveBeenCalled();
    await click(button(card(), "Turn in rebuttal"));
    await flush(async () => {});
    expect(alerts()).toEqual(["Something went wrong."]);
  });

  it("lets a waiting starter switch to the AI or cancel", async () => {
    const waiting = drill({ status: "waiting", vsAi: false, neg: seat("neg"), moves: ["submit", "coach", "use_ai", "cancel"] });
    const updateDrill = vi
      .fn()
      .mockResolvedValueOnce({ drill: { ...waiting, status: "writing", vsAi: true, neg: seat("neg", { person: AI }), moves: ["submit", "coach"] } })
      .mockResolvedValueOnce({ drill: { ...waiting, status: "cancelled", moves: [] } });
    await open({ loadBoard: async () => board([waiting]), updateDrill });
    expect(card().textContent).toContain("Waiting for a partner to take Neg");
    await click(button(card(), "Don't wait — debate the AI"));
    await flush(async () => {});
    expect(updateDrill).toHaveBeenLastCalledWith("d1", { action: "use_ai" });
    expect(card().textContent).toContain("vs AI");
    expect(card().textContent).not.toContain("Don't wait");
  });

  it("cancels a waiting drill, which drops out of the lists", async () => {
    const waiting = drill({ status: "waiting", vsAi: false, neg: seat("neg"), moves: ["use_ai", "cancel"] });
    const updateDrill = vi.fn(async () => ({ drill: { ...waiting, status: "cancelled" as const, moves: [] } }));
    await open({ loadBoard: async () => board([waiting]), updateDrill });
    await click(button(card(), "Cancel"));
    await flush(async () => {});
    expect(updateDrill).toHaveBeenCalledWith("d1", { action: "cancel" });
    expect(mounted!.container.querySelector('[data-testid="rebuttal-drill"]')).toBeNull();
  });

  it("shows only the buttons for moves the viewer has", async () => {
    await open({ loadBoard: async () => board([drill({ status: "waiting", vsAi: false, neg: seat("neg"), moves: ["submit", "cancel"] })]) });
    expect(buttons(card(), "Cancel")).toHaveLength(1);
    expect(card().textContent).not.toContain("debate the AI");
  });

  it("shows the verdict, the reason and both rebuttals on a judged drill", async () => {
    const judged = drill({
      status: "complete",
      winnerSide: "aff",
      decision: "Aff collapsed better.\nAff: weigh more.\nNeg: answer the DA.",
      aff: seat("aff", { person: viewer, submitted: true, text: "My rebuttal" }),
      neg: seat("neg", { person: null, submitted: true, text: "Their rebuttal" }),
      moves: [],
    });
    await open({ loadBoard: async () => board([judged]), recordActivity: vi.fn() });
    expect(card().textContent).toContain("Aff wins — that's you");
    expect(card().textContent).toContain("You won this drill.");
    expect(card().textContent).toContain("Aff collapsed better.");
    const summaries = Array.from(card().querySelectorAll("summary")).map((el) => el.textContent);
    expect(summaries).toEqual(["Aff — Alice", "Neg — Debater"]);
    expect(card().textContent).toContain("Their rebuttal");
    expect(card().querySelector("textarea")).toBeNull();
  });

  it("shows a loss without the 'that's you', skips an empty decision and hidden texts", async () => {
    const lost = drill({
      status: "complete",
      winnerSide: "neg",
      decision: "",
      aff: seat("aff", { person: viewer, submitted: true, text: "Mine" }),
      neg: seat("neg", { person: AI, submitted: true, text: null }),
      moves: [],
    });
    await open({ loadBoard: async () => board([lost]), recordActivity: vi.fn() });
    expect(card().textContent).toContain("Neg wins");
    expect(card().textContent).not.toContain("that's you");
    expect(Array.from(card().querySelectorAll("summary")).map((el) => el.textContent)).toEqual(["Aff — Alice"]);
    expect(card().querySelectorAll("p.whitespace-pre-wrap.text-muted-foreground")).toHaveLength(0);
  });

  it("defaults the verdict side when a judged drill has no winner recorded", async () => {
    await open({ loadBoard: async () => board([drill({ status: "complete", winnerSide: null, moves: [], aff: seat("aff", { person: viewer, submitted: true }) })]) });
    expect(card().textContent).toContain("Aff wins");
  });

  it("lists open drills before judged ones, and shows at most fifteen judged", async () => {
    const judged = Array.from({ length: 17 }, (_, i) => drill({ id: `j${i}`, status: "complete", winnerSide: "neg", moves: [], aff: seat("aff", { person: viewer, submitted: true }) }));
    const openOne = drill({ id: "open", status: "judging", moves: [] });
    const cancelled = drill({ id: "gone", status: "cancelled", moves: [] });
    await open({ loadBoard: async () => board([...judged, cancelled, openOne]), recordActivity: vi.fn() });
    const cards = Array.from(mounted!.container.querySelectorAll('[data-testid="rebuttal-drill"]'));
    expect(cards).toHaveLength(16);
    expect(cards[0]?.textContent).toContain("the AI judge is deciding");
    expect(text()).not.toContain("Cancelled.");
  });

  it("puts a drill's update at the top of the list", async () => {
    const a = drill({ id: "a" });
    const b = drill({ id: "b", videoId: PLAYLIST.videos[1]!.videoId, topic: "Second" });
    const updateDrill = vi.fn(async () => ({ drill: { ...b, status: "judging" as const, moves: [] } }));
    await open({ loadBoard: async () => board([a, b]), updateDrill, recordActivity: vi.fn() });
    const second = Array.from(mounted!.container.querySelectorAll('[data-testid="rebuttal-drill"]'))[1] as HTMLElement;
    await type(second.querySelector("textarea") as HTMLTextAreaElement, REBUTTAL);
    await click(button(second, "Turn in rebuttal"));
    await flush(async () => {});
    const order = Array.from(mounted!.container.querySelectorAll('[data-testid="rebuttal-drill"] p.truncate')).map((el) => el.textContent);
    expect(order).toEqual(["Second", VIDEO.title]);
  });
});

describe("Debater Level XP for wins", () => {
  const won = (id: string) => drill({ id, status: "complete", winnerSide: "aff", moves: [], aff: seat("aff", { person: viewer, submitted: true }) });

  it("pays once for each new win and remembers them", async () => {
    const recordActivity = vi.fn();
    await open({ loadBoard: async () => board([won("w1"), won("w2"), drill({ id: "l", status: "complete", winnerSide: "neg", moves: [] })]), recordActivity });
    expect(recordActivity).toHaveBeenCalledTimes(1);
    expect(recordActivity).toHaveBeenCalledWith("practice_win", 2);
    expect(JSON.parse(localStorage.getItem("rebuttalDrillPaidWins")!)).toEqual(["w1", "w2"]);

    await mounted!.unmount();
    const again = vi.fn();
    await open({ loadBoard: async () => board([won("w1"), won("w2"), won("w3")]), recordActivity: again });
    expect(again).toHaveBeenCalledTimes(1);
    expect(again).toHaveBeenCalledWith("practice_win", 1);
  });

  it("pays nothing when every win was already paid, or there are none", async () => {
    localStorage.setItem("rebuttalDrillPaidWins", JSON.stringify(["w1", 5]));
    const recordActivity = vi.fn();
    await open({ loadBoard: async () => board([won("w1")]), recordActivity });
    expect(recordActivity).not.toHaveBeenCalled();
    await mounted!.unmount();
    await open({ loadBoard: async () => board([drill()]), recordActivity });
    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("starts fresh from unreadable or malformed storage", async () => {
    for (const stored of ["{broken", JSON.stringify({ not: "a list" })]) {
      localStorage.setItem("rebuttalDrillPaidWins", stored);
      const recordActivity = vi.fn();
      await open({ loadBoard: async () => board([won("w1")]), recordActivity });
      expect(recordActivity).toHaveBeenCalledWith("practice_win", 1);
      await mounted!.unmount();
    }
  });

  it("still pays when storage can't be written", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const recordActivity = vi.fn();
    await open({ loadBoard: async () => board([won("w1")]), recordActivity });
    expect(recordActivity).toHaveBeenCalledWith("practice_win", 1);
  });
});

describe("PlaylistProgressChart", () => {
  const [first, second] = REBUTTAL_PLAYLISTS;

  it("draws one row per playlist with bar widths from the progress", async () => {
    const onOpen = vi.fn();
    const progress = [{ playlistId: first!.id, total: 10, done: 4, bothSides: 1, affDone: 3, negDone: 2, wins: 0, percent: 40, doneBySide: { aff: new Set<string>(), neg: new Set<string>() } }];
    mounted = await mount(createElement(PlaylistProgressChart, { playlists: [first!, second!], progress, onOpen, className: "chart" }));
    const rows = Array.from(mounted.container.querySelectorAll("li button"));
    expect(rows).toHaveLength(2);
    expect(rows[0]?.getAttribute("aria-label")).toBe(`${first!.title}: 4 of 10 videos redone, 1 on both sides`);
    expect(rows[0]?.textContent).toContain("4/10");
    const bars = rows[0]!.querySelectorAll("span[style]");
    expect((bars[0] as HTMLElement).style.width).toBe("40%");
    expect((bars[1] as HTMLElement).style.width).toBe("10%");
    expect(mounted.container.querySelector("figure")?.className).toContain("chart");
    await click(rows[1]!);
    expect(onOpen).toHaveBeenCalledWith(second!.id);
  });

  it("falls back to the playlist's own video count when there's no progress entry, and tolerates no handler", async () => {
    mounted = await mount(createElement(PlaylistProgressChart, { playlists: [first!], progress: [] }));
    const row = mounted.container.querySelector("li button")!;
    expect(row.getAttribute("aria-label")).toBe(`${first!.title}: 0 of 10 videos redone, 0 on both sides`);
    await click(row);
    expect(mounted.container.textContent).toContain("0/10");
  });

  it("never divides by zero for an empty playlist", async () => {
    mounted = await mount(createElement(PlaylistProgressChart, { playlists: [{ ...first!, videos: [] }], progress: [] }));
    const row = mounted.container.querySelector("li button")!;
    expect(row.textContent).toContain("0/1");
    expect(((row.querySelector("span[style]") as HTMLElement).style.width)).toBe("0%");
  });
});
