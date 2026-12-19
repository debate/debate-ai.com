// @vitest-environment jsdom
/**
 * @fileoverview The rest of the Online Challenges board: status lines and
 * clocks, load failures and retry, every row state (expanded by default on the
 * viewer's turn, notes, decisions, rewards), each move button and its failure,
 * XP claiming that fails or is skipped, and the lists' ordering.
 */

import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ChallengesPanel, challengeStatusLine, timeLeft, type ChallengesPanelProps } from "../../src/debate-challenges/ui/ChallengesPanel";
import { summarizeChallenges } from "../../src/debate-challenges/rewards";
import type { ChallengeBoardResponse, DebateChallenge } from "../../src/debate-challenges/types";
import { button } from "../helpers/dom";
import { click, flush, mount, type, type Mounted } from "../helpers/mount";

const community = vi.hoisted(() => ({ recordDebaterActivity: vi.fn() }));
vi.mock("@debate-ai/community", () => community);

const viewer = { id: "alice", name: "Alice", imageUrl: null };
const bob = { id: "bob", name: "Bob", imageUrl: null };
const NOW = Math.floor(Date.now() / 1000);
const SPEECH = "Extend my contention: it has the strongest warrant and the biggest impact.";

function challenge(extra: Partial<DebateChallenge> = {}): DebateChallenge {
  return {
    id: "c1",
    status: "active",
    format: "pf",
    topic: "Resolved: data centers.",
    note: "",
    challenger: viewer,
    opponent: bob,
    vsAi: false,
    aiLevel: null,
    challengerSide: "aff",
    viewerSide: "aff",
    speeches: [{ side: "aff", authorId: "alice", text: "Aff case.", submittedAt: 1 }],
    turnId: "bob",
    deadlineAt: null,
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

function board(challenges: DebateChallenge[]): ChallengeBoardResponse {
  const { stats, trophies } = summarizeChallenges([]);
  return { viewer, challenges, stats, trophies };
}

let mounted: Mounted | null = null;
async function open(props: ChallengesPanelProps) {
  mounted = await mount(createElement(ChallengesPanel, { recordActivity: vi.fn(), ...props }));
  await flush(async () => {});
  return mounted;
}
const text = () => mounted?.container.textContent ?? "";
const rows = () => Array.from(mounted!.container.querySelectorAll("section li > button[aria-expanded]")) as HTMLButtonElement[];
const row = (index = 0) => rows()[index]!.closest("li") as HTMLElement;
const alerts = () => Array.from(mounted?.container.querySelectorAll('[role="alert"]') ?? []).map((el) => el.textContent?.trim());

beforeEach(() => community.recordDebaterActivity.mockClear());
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  vi.restoreAllMocks();
});

describe("timeLeft", () => {
  it("rounds the clock to days and hours, singular and plural", () => {
    const h = 3600;
    expect(timeLeft(100, 100)).toBe("time's up");
    expect(timeLeft(50, 100)).toBe("time's up");
    expect(timeLeft(1000 + 59, 1000)).toBe("less than an hour left");
    expect(timeLeft(h, 0)).toBe("1 hour left");
    expect(timeLeft(5 * h + 30, 0)).toBe("5 hours left");
    expect(timeLeft(86400, 0)).toBe("1 day left");
    expect(timeLeft(86400 + h, 0)).toBe("1 day 1 hour left");
    expect(timeLeft(2 * 86400 + 4 * h, 0)).toBe("2 days 4 hours left");
    expect(timeLeft(2 * 86400 + 600, 0)).toBe("2 days left");
  });
});

describe("challengeStatusLine", () => {
  const line = (extra: Partial<DebateChallenge>, viewerId = "alice") => challengeStatusLine(challenge(extra), viewerId, NOW);

  it("says whose move it is, with the clock when there is one", () => {
    const deadlineAt = NOW + 5 * 3600 + 60;
    expect(line({ status: "pending", turnId: "alice" }, "alice")).toBe("Bob challenged you");
    expect(line({ status: "pending", turnId: "alice", challenger: bob, opponent: viewer, deadlineAt })).toBe("Bob challenged you · 5 hours left");
    expect(line({ status: "pending", turnId: "bob", deadlineAt })).toBe("Waiting for Bob to answer · 5 hours left");
    expect(line({ status: "active", turnId: "alice", deadlineAt })).toBe("Your speech · 5 hours left");
    expect(line({ status: "active", turnId: "bob" })).toBe("Waiting on Bob");
    expect(line({ status: "judging", turnId: null })).toBe("All speeches in — the AI judge is deciding");
  });

  it("names the other debater when the viewer is the opponent", () => {
    expect(challengeStatusLine(challenge({ status: "active", turnId: "bob", challenger: bob, opponent: viewer }), "alice", NOW)).toBe("Waiting on Bob");
  });

  it("describes how a finished round ended, from each side", () => {
    const done = (winnerSide: "aff" | "neg", decisionMethod: DebateChallenge["decisionMethod"]) => line({ status: "complete", viewerSide: "aff", winnerSide, decisionMethod });
    expect(done("aff", "judge")).toBe("You won");
    expect(done("neg", "judge")).toBe("You lost");
    expect(done("aff", "forfeit")).toBe("You won on a forfeit");
    expect(done("neg", "forfeit")).toBe("You lost (ran out of time)");
    expect(done("aff", "concession")).toBe("You won — they conceded");
    expect(done("neg", "concession")).toBe("You lost — you conceded");
  });

  it("describes rounds that closed with no result", () => {
    expect(line({ status: "declined" })).toBe("Declined");
    expect(line({ status: "cancelled" })).toBe("Withdrawn");
    expect(line({ status: "expired" })).toBe("No answer within 3 days");
  });
});

describe("loading", () => {
  it("shows a loading line until the board arrives", async () => {
    mounted = await mount(createElement(ChallengesPanel, { loadBoard: () => new Promise<never>(() => {}) }));
    expect(text()).toContain("Loading your challenges…");
  });

  it("links to sign-in when signed out", async () => {
    await open({ loadBoard: async () => null });
    expect(mounted!.container.querySelector('a[href="/login"]')?.textContent).toBe("Sign in");
    expect(text()).not.toContain("Your record");
  });

  it("offers a retry after a failed load, and recovers", async () => {
    const loadBoard = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue(board([]));
    await open({ loadBoard });
    expect(alerts()[0]).toContain("Could not load your challenges.");
    await click(button(mounted!.container, "Try again"));
    await flush(async () => {});
    expect(text()).toContain("Your record");
    expect(alerts()).toEqual([]);
    expect(loadBoard).toHaveBeenCalledTimes(2);
  });

  it("uses the real client and XP recorder when nothing is injected", async () => {
    const done = challenge({ status: "complete", turnId: null, winnerSide: "aff", reward: { xp: 60, won: true, boost: 1, claimed: false }, moves: ["claim"] });
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "PATCH" ? new Response(JSON.stringify({ challenge: done }), { status: 200 }) : new Response(JSON.stringify(board([done])), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      mounted = await mount(createElement(ChallengesPanel, {}));
      await flush(async () => {});
      expect(fetchMock).toHaveBeenCalledWith("/api/debate-challenges");
      expect(fetchMock.mock.calls.some(([url, init]) => url === "/api/debate-challenges/c1" && init?.method === "PATCH")).toBe(true);
      expect(community.recordDebaterActivity.mock.calls).toEqual([
        ["challenge_played", 1],
        ["challenge_won", 1],
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("the board", () => {
  it("shows the record, with the boost and XP", async () => {
    const data = board([]);
    data.stats = { played: 6, wins: 4, losses: 2, currentStreak: 2, bestStreak: 3, nextBoost: 2, totalXp: 480 };
    await open({ loadBoard: async () => data });
    const stats = Array.from(mounted!.container.querySelectorAll("dl > div")).map((el) => el.textContent);
    expect(stats).toEqual(["Wins4", "Losses2", "Win streak2", "Next win boost2×", "Challenge XP480"]);
  });

  it("lights earned trophies and dims the rest", async () => {
    const data = board([]);
    data.trophies = data.trophies.map((trophy, i) => ({ ...trophy, earned: i === 0 }));
    await open({ loadBoard: async () => data });
    const items = Array.from(mounted!.container.querySelectorAll("section ul.grid > li"));
    expect(items).toHaveLength(data.trophies.length);
    expect(items[0]?.className).toContain("border-amber-500/50");
    expect(items[0]?.textContent).toContain("Earned");
    expect(items[1]?.className).toContain("grayscale");
    expect(items[1]?.textContent).toContain("Not earned yet");
  });

  it("shows empty messages for lists with nothing in them", async () => {
    await open({ loadBoard: async () => board([]) });
    expect(text()).toContain("Nothing waiting on you.");
    expect(text()).toContain("No rounds in progress.");
    expect(text()).toContain("No finished rounds yet.");
  });

  it("sorts rounds into your turn, waiting, and finished, and caps finished at twenty", async () => {
    const finished = Array.from({ length: 23 }, (_, i) => challenge({ id: `f${i}`, status: "declined", turnId: null }));
    await open({
      loadBoard: async () =>
        board([
          challenge({ id: "mine", turnId: "alice", moves: ["speak"] }),
          challenge({ id: "theirs", status: "pending", turnId: "bob" }),
          challenge({ id: "judging", status: "judging", turnId: null }),
          ...finished,
        ]),
    });
    const sections = Array.from(mounted!.container.querySelectorAll("section")).map((s) => ({
      title: s.querySelector("h2")?.textContent,
      rows: s.querySelectorAll("li > button[aria-expanded]").length,
    }));
    expect(sections.filter((s) => s.title === "Your turn" || s.title === "Waiting on your opponent" || s.title === "Finished")).toEqual([
      { title: "Your turn", rows: 1 },
      { title: "Waiting on your opponent", rows: 2 },
      { title: "Finished", rows: 20 },
    ]);
  });
});

describe("a challenge row", () => {
  it("is open when it's the viewer's turn, closed otherwise, and toggles", async () => {
    await open({ loadBoard: async () => board([challenge({ id: "a", turnId: "alice", moves: ["speak"] }), challenge({ id: "b", turnId: "bob" })]) });
    expect(rows()[0]?.getAttribute("aria-expanded")).toBe("true");
    expect(rows()[1]?.getAttribute("aria-expanded")).toBe("false");
    expect(row(1).textContent).not.toContain("Aff case.");
    await click(rows()[1]!);
    expect(row(1).textContent).toContain("Aff case.");
    await click(rows()[1]!);
    expect(row(1).textContent).not.toContain("Aff case.");
  });

  it("summarises the round: opponent, format, side and topic; the AI gets its own icon", async () => {
    await open({ loadBoard: async () => board([challenge({ vsAi: true, opponent: { id: "ai", name: "AI opponent (Varsity)", imageUrl: null }, viewerSide: "neg", format: "ld" })]) });
    expect(rows()[0]?.textContent).toContain("vs AI opponent (Varsity)");
    expect(rows()[0]?.textContent).toContain("Lincoln-Douglas · Neg · Resolved: data centers.");
  });

  it("shows the opponent's name when the viewer was challenged, and the note and speeches", async () => {
    await open({
      loadBoard: async () =>
        board([
          challenge({
            challenger: bob,
            opponent: viewer,
            viewerSide: "neg",
            note: "Good luck!",
            status: "pending",
            turnId: "alice",
            moves: ["speak", "decline"],
            deadlineAt: NOW + 2 * 86400 + 1800,
            speeches: [
              { side: "aff", authorId: "bob", text: "Bob's opening", submittedAt: 1 },
              { side: "neg", authorId: "alice", text: "My reply", submittedAt: 2 },
            ],
          }),
        ]),
    });
    expect(rows()[0]?.textContent).toContain("vs Bob");
    expect(rows()[0]?.textContent).toContain("Bob challenged you · 2 days left");
    expect(text()).toContain("“Good luck!”");
    const headings = Array.from(row().querySelectorAll("ol li span.uppercase")).map((el) => el.textContent);
    expect(headings).toEqual(["Affirmative constructive", "Negative constructive · you"]);
    expect(text()).toContain("Bob's opening");
    expect(button(row(), "Accept and send speech")).toBeTruthy();
    expect(row().textContent).toContain("Your affirmative rebuttal");
  });

  it("keeps Send disabled for blank text, caps the speech length, and sends then clears", async () => {
    const updateChallenge = vi.fn(async () => challenge());
    const loadBoard = vi.fn().mockResolvedValueOnce(board([challenge({ turnId: "alice", moves: ["speak"] })])).mockResolvedValue(board([challenge({ turnId: "alice", moves: ["speak"] })]));
    await open({ loadBoard, updateChallenge });
    const box = row().querySelector("textarea") as HTMLTextAreaElement;
    expect(box.getAttribute("maxlength")).toBe("9000");
    expect(button(row(), "Send speech").disabled).toBe(true);
    await type(box, "   ");
    expect(button(row(), "Send speech").disabled).toBe(true);
    await type(box, SPEECH);
    await click(button(row(), "Send speech"));
    await flush(async () => {});
    expect(updateChallenge).toHaveBeenCalledWith("c1", { action: "speak", text: SPEECH });
    expect((row().querySelector("textarea") as HTMLTextAreaElement).value).toBe("");
  });

  it("labels the speech box 'Your speech' when no speech is next", async () => {
    await open({ loadBoard: async () => board([challenge({ turnId: "alice", moves: ["speak"], speeches: new Array(4).fill({ side: "aff", authorId: "a", text: "t", submittedAt: 1 }) })]) });
    expect(row().textContent).toContain("Your speech");
  });

  it("shows a failed speech and keeps the text", async () => {
    const updateChallenge = vi.fn().mockRejectedValueOnce(new Error("It isn't your turn to speak.")).mockRejectedValueOnce("odd");
    await open({ loadBoard: async () => board([challenge({ turnId: "alice", moves: ["speak"] })]), updateChallenge });
    await type(row().querySelector("textarea") as HTMLTextAreaElement, SPEECH);
    await click(button(row(), "Send speech"));
    await flush(async () => {});
    expect(alerts()).toEqual(["It isn't your turn to speak."]);
    expect((row().querySelector("textarea") as HTMLTextAreaElement).value).toBe(SPEECH);
    await click(button(row(), "Send speech"));
    await flush(async () => {});
    expect(alerts()).toEqual(["Something went wrong."]);
  });

  it.each([
    ["Decline", "decline"],
    ["Withdraw", "cancel"],
    ["Concede", "concede"],
  ] as const)("%s sends the %s action and reloads", async (label, action) => {
    const updateChallenge = vi.fn(async () => challenge());
    const loadBoard = vi.fn(async () => board([challenge({ turnId: "alice", moves: [action] })]));
    await open({ loadBoard, updateChallenge });
    await click(button(row(), label));
    await flush(async () => {});
    expect(updateChallenge).toHaveBeenCalledWith("c1", { action });
    expect(loadBoard).toHaveBeenCalledTimes(2);
  });

  it("offers only the moves the viewer has", async () => {
    await open({ loadBoard: async () => board([challenge({ turnId: "alice", moves: ["concede"] })]) });
    expect(Array.from(row().querySelectorAll("button")).map((b) => b.textContent?.trim()).filter((t) => ["Decline", "Withdraw", "Concede", "Send speech"].includes(t ?? ""))).toEqual(["Concede"]);
    expect(row().querySelector("textarea")).toBeNull();
  });

  it("shows a failed move on the row", async () => {
    const updateChallenge = vi.fn(async () => {
      throw new Error("Only a round in progress can be conceded.");
    });
    await open({ loadBoard: async () => board([challenge({ turnId: "alice", moves: ["concede"] })]), updateChallenge });
    await click(button(row(), "Concede"));
    await flush(async () => {});
    expect(alerts()).toEqual(["Only a round in progress can be conceded."]);
  });

  it("shows the verdict, decision and reward on a finished round, with the boost only when there is one", async () => {
    const won = challenge({
      id: "won",
      status: "complete",
      turnId: null,
      winnerSide: "aff",
      decisionMethod: "judge",
      decision: "Aff weighed better.",
      reward: { xp: 100, won: true, boost: 2, claimed: true },
    });
    const lost = challenge({
      id: "lost",
      status: "complete",
      turnId: null,
      winnerSide: "neg",
      decisionMethod: "judge",
      decision: "Neg collapsed well.",
      reward: { xp: 20, won: false, boost: 1, claimed: true },
    });
    await open({ loadBoard: async () => board([won, lost]) });
    expect(rows()[0]?.textContent).toContain("Win");
    expect(rows()[1]?.textContent).toContain("Loss");
    await click(rows()[0]!);
    await click(rows()[1]!);
    expect(row(0).textContent).toContain("Judge’s decision: Affirmative. Aff weighed better.");
    expect(row(0).textContent).toContain("+100 XP (win-streak boost 2×)");
    expect(row(1).textContent).toContain("Judge’s decision: Negative. Neg collapsed well.");
    expect(row(1).textContent).toContain("+20 XP");
    expect(row(1).textContent).not.toContain("boost");
  });

  it("omits the decision and reward blocks when there is nothing to show", async () => {
    await open({ loadBoard: async () => board([challenge({ status: "complete", turnId: null, winnerSide: "neg", decision: "", reward: { xp: 0, won: false, boost: 1, claimed: true } })]) });
    await click(rows()[0]!);
    expect(row().textContent).not.toContain("Judge’s decision");
    expect(row().textContent).not.toContain("XP");
  });
});

describe("collecting XP", () => {
  const done = (id: string, reward: DebateChallenge["reward"], moves: DebateChallenge["moves"] = ["claim"]) =>
    challenge({ id, status: "complete", turnId: null, winnerSide: "aff", decisionMethod: "judge", reward, moves });

  it("claims each uncollected reward once, records the activity and totals the XP", async () => {
    const updateChallenge = vi.fn(async () => challenge());
    const recordActivity = vi.fn();
    await open({
      loadBoard: async () => board([done("a", { xp: 60, won: true, boost: 1, claimed: false }), done("b", { xp: 20, won: false, boost: 1, claimed: false })]),
      updateChallenge,
      recordActivity,
    });
    expect(updateChallenge.mock.calls).toEqual([
      ["a", { action: "claim" }],
      ["b", { action: "claim" }],
    ]);
    expect(recordActivity.mock.calls).toEqual([
      ["challenge_played", 1],
      ["challenge_won", 1],
      ["challenge_played", 1],
    ]);
    expect(text()).toContain("+80 XP added to your Debater Level");
  });

  it("skips a reward the server won't let this device claim, and carries on with the rest", async () => {
    const updateChallenge = vi.fn(async (id: string) => {
      if (id === "a") throw new Error("Already claimed.");
      return challenge();
    });
    const recordActivity = vi.fn();
    await open({
      loadBoard: async () => board([done("a", { xp: 60, won: true, boost: 1, claimed: false }), done("b", { xp: 20, won: false, boost: 1, claimed: false })]),
      updateChallenge,
      recordActivity,
    });
    expect(recordActivity.mock.calls).toEqual([["challenge_played", 1]]);
    expect(text()).toContain("+20 XP added");
  });

  it("leaves rounds alone that have no claim move or no reward, and shows no total", async () => {
    const updateChallenge = vi.fn(async () => challenge());
    const recordActivity = vi.fn();
    await open({
      loadBoard: async () => board([done("a", { xp: 60, won: true, boost: 1, claimed: true }, []), done("b", null, ["claim"])]),
      updateChallenge,
      recordActivity,
    });
    expect(updateChallenge).not.toHaveBeenCalled();
    expect(recordActivity).not.toHaveBeenCalled();
    expect(text()).not.toContain("added to your Debater Level");
  });

  it("shows no total when a claimed reward is worth nothing", async () => {
    const updateChallenge = vi.fn(async () => challenge());
    await open({ loadBoard: async () => board([done("a", { xp: 0, won: false, boost: 1, claimed: false })]), updateChallenge });
    expect(updateChallenge).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain("added to your Debater Level");
  });

  it("adds to the total when a later reload claims more", async () => {
    const updateChallenge = vi.fn(async () => challenge());
    const first = board([done("a", { xp: 60, won: true, boost: 1, claimed: false }), challenge({ id: "m", turnId: "alice", moves: ["concede"] })]);
    const second = board([done("b", { xp: 20, won: false, boost: 1, claimed: false }), challenge({ id: "m", turnId: "alice", moves: ["concede"] })]);
    const loadBoard = vi.fn().mockResolvedValueOnce(first).mockResolvedValue(second);
    await open({ loadBoard, updateChallenge, recordActivity: vi.fn() });
    expect(text()).toContain("+60 XP added");
    await click(button(mounted!.container, "Concede"));
    await flush(async () => {});
    expect(text()).toContain("+80 XP added");
  });
});

describe("sending a challenge through the board", () => {
  it("passes the challenge on and reloads the board", async () => {
    const sendChallenge = vi.fn(async () => challenge());
    const loadBoard = vi.fn(async () => board([]));
    await open({ loadBoard, sendChallenge });
    const form = mounted!.container.querySelector('form[aria-label="New challenge"]') as HTMLFormElement;
    await type(form.querySelector("textarea") as HTMLTextAreaElement, "Framework: utilitarianism. Contention one: grid strain raises prices for everyone.");
    await click(button(form, "Send challenge"));
    await flush(async () => {});
    expect(sendChallenge).toHaveBeenCalledTimes(1);
    expect(loadBoard).toHaveBeenCalledTimes(2);
  });

  it("uses the real client to send when no sender is injected", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "POST" ? new Response(JSON.stringify({ challenge: challenge() }), { status: 200 }) : new Response(JSON.stringify(board([])), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      mounted = await mount(createElement(ChallengesPanel, {}));
      await flush(async () => {});
      const form = mounted.container.querySelector('form[aria-label="New challenge"]') as HTMLFormElement;
      await type(form.querySelector("textarea") as HTMLTextAreaElement, "Framework: utilitarianism. Contention one: grid strain raises prices for everyone.");
      await click(button(form, "Send challenge"));
      await flush(async () => {});
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
