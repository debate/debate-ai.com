// @vitest-environment jsdom
/**
 * @fileoverview Leaving a round and coming back, with the real screen and the
 * real room: the round has to pick up where it was, including the speech being
 * typed, and a finished round must not come back.
 */

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";

const client = vi.hoisted(() => ({
  sendDebateMessage: vi.fn(),
  judgeDebate: vi.fn(),
  concedeDebate: vi.fn(),
  saveRoundTranscript: vi.fn(),
}));
vi.mock("../src/client", () => client);
vi.mock("../src/ui/PracticeSetupWizard", () => ({
  PracticeSetupWizard: () => <div data-testid="wizard" />,
  CaseBriefView: () => null,
}));
vi.mock("../src/ui/DebateHistory", () => ({ DebateHistory: () => null }));

const { DebatePracticeVsAi } = await import("../src/ui/DebatePracticeVsAi");

const ACTIVE_KEY = "practiceVsAiActiveRound_ada";
const DRAFT_KEY = "debate_ada_Pineapple on pizza_debate-1";
const ROUND = {
  debateId: "debate-1",
  botName: "Rookie Rick",
  botLevel: "Easy",
  topic: "Pineapple on pizza",
  stance: "for",
  phaseTimings: [
    { name: "Opening Statements", time: 60 },
    { name: "Cross-Examination", time: 60 },
    { name: "Closing Statements", time: 60 },
  ],
};
const ONE_PHASE = { ...ROUND, phaseTimings: ROUND.phaseTimings.slice(0, 1) };

const cell = { user: { score: 8, reason: "ok" }, bot: { score: 7, reason: "ok" } };
const SCORECARD = JSON.stringify({
  opening_statement: cell,
  cross_examination: cell,
  answers: cell,
  closing: cell,
  total: { user: 32, bot: 28 },
  verdict: { winner: "User", reason: "r", congratulations: "Great round!", opponent_analysis: "a" },
});

let mounted: Mounted | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  Element.prototype.scrollIntoView = () => {};
  localStorage.clear();
  vi.clearAllMocks();
  let botTurns = 0;
  client.sendDebateMessage.mockImplementation(async () => ({ response: `Bot line ${++botTurns}` }));
  client.judgeDebate.mockResolvedValue({ result: SCORECARD });
  client.concedeDebate.mockResolvedValue({});
  client.saveRoundTranscript.mockResolvedValue({ saved: true });
});

afterEach(async () => {
  await leave();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Open the page, as a visit or a return to it. */
async function open(): Promise<HTMLElement> {
  mounted = await mount(<DebatePracticeVsAi userId="ada" />);
  await flush(async () => {});
  return mounted.container;
}

/** Follow an in-app link away from the page. */
async function leave() {
  await mounted?.unmount();
  mounted = null;
}

const start = (round: object = ROUND) => localStorage.setItem(ACTIVE_KEY, JSON.stringify(round));
const textarea = (container: HTMLElement) => container.querySelector("textarea")!;
const button = (container: HTMLElement, label: string) =>
  [...container.querySelectorAll("button")].find((node) => node.textContent?.trim() === label)!;
const wizard = (container: HTMLElement) => container.querySelector('[data-testid="wizard"]');

async function say(container: HTMLElement, text: string) {
  await type(textarea(container), text);
  await click(button(container, "Send"));
  await flush(async () => {});
}

async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
  await flush(async () => {});
}

describe("coming back to an unfinished round", () => {
  it("picks up where it was, though every speech is already in the account", async () => {
    start();
    let container = await open();
    await say(container, "My opening.");
    await advance(4000);
    expect(container.textContent).toContain("You to ask a question");
    await leave();

    container = await open();
    expect(container.textContent).toContain("My opening.");
    expect(container.textContent).toContain("Bot line 1");
    expect(container.textContent).toContain("You to ask a question");
    expect(client.sendDebateMessage).toHaveBeenCalledTimes(1);
  });

  it("puts back the speech that was being typed, once", async () => {
    start();
    let container = await open();
    await type(textarea(container), "Half a speech");
    await leave();

    container = await open();
    expect(textarea(container).value).toBe("Half a speech");
    await click(button(container, "Send"));
    await advance(4000);
    expect(container.textContent).toContain("Half a speech");
    await leave();

    container = await open();
    expect(textarea(container).value).toBe("");
  });

  it("has the typed speech stored before the page goes, as a closing tab runs no cleanup", async () => {
    start();
    const container = await open();
    await type(textarea(container), "Half a speech");
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY)!).typedSpeech).toBe("Half a speech");
  });

  it("goes on to the next phase when left on the message between two phases", async () => {
    start();
    let container = await open();
    await say(container, "My opening.");
    expect(container.textContent).toContain("Next: Cross-Examination");
    await leave();

    container = await open();
    expect(container.textContent).toContain("Phase: Cross-Examination");
    expect(container.textContent).toContain("You to ask a question");
    // The opponent already gave its opening; it mustn't give another.
    expect(client.sendDebateMessage).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["null", "null"],
    ["no transcript", "{}"],
    ["a phase the round doesn't have", JSON.stringify({ messages: [], currentPhase: 7, phaseStep: 0 })],
  ])("starts the round over when the stored copy is unusable: %s", async (_label, stored) => {
    start();
    localStorage.setItem(DRAFT_KEY, stored);
    const container = await open();
    expect(container.textContent).toContain("Phase: Opening Statements");
    expect(textarea(container).value).toBe("");
  });

  it("ignores typed text that isn't text", async () => {
    start();
    await open();
    await leave();
    const stored = JSON.parse(localStorage.getItem(DRAFT_KEY)!);
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...stored, typedSpeech: { a: 1 } }));
    expect(textarea(await open()).value).toBe("");
  });
});

describe("coming back after a round has ended", () => {
  it("shows the setup again once the verdict was given", async () => {
    start(ONE_PHASE);
    const container = await open();
    await say(container, "Only speech.");
    expect(container.textContent).toContain("Reveal Decision");
    // Still on screen, but a reload has nothing left to resume.
    expect(localStorage.getItem(ACTIVE_KEY)).toBeNull();
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    await leave();

    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(wizard(await open())).not.toBeNull();
  });

  it("shows the setup again after a concede, even when left before the room closes itself", async () => {
    vi.stubGlobal("confirm", () => true);
    start();
    const container = await open();
    await say(container, "My opening.");
    await click(button(container, "Concede"));
    await flush(async () => {});
    await leave();

    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(wizard(await open())).not.toBeNull();
  });

  it("asks for the verdict again when left while judging", async () => {
    start(ONE_PHASE);
    client.judgeDebate.mockReturnValueOnce(new Promise(() => {}));
    let container = await open();
    await say(container, "Only speech.");
    expect(container.textContent).toContain("Calculating scores");
    await leave();

    container = await open();
    expect(client.judgeDebate).toHaveBeenCalledTimes(2);
    expect(client.judgeDebate.mock.calls[1]![0]).toMatchObject({
      debateId: "debate-1",
      history: [{ text: "Only speech." }, { text: "Bot line 1" }],
    });
    expect(container.textContent).toContain("Reveal Decision");
    expect(localStorage.getItem(ACTIVE_KEY)).toBeNull();
  });

  it("keeps a round whose judging failed until its scorecard is closed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    start(ONE_PHASE);
    client.judgeDebate.mockResolvedValue({ result: "no verdict" });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const container = await open();
    await say(container, "Only speech.");
    expect(localStorage.getItem(ACTIVE_KEY)).not.toBeNull();
    expect(localStorage.getItem(DRAFT_KEY)).not.toBeNull();

    const reveal = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Reveal Decision"));
    if (reveal) await click(reveal);
    await click(button(container, "Close"));
    expect(wizard(container)).not.toBeNull();
    expect(localStorage.getItem(ACTIVE_KEY)).toBeNull();
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("a late verdict doesn't drop a newer round", async () => {
    let answer: (value: { result: string }) => void = () => {};
    client.judgeDebate.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    start(ONE_PHASE);
    const container = await open();
    await say(container, "Only speech.");
    await leave();
    start({ ...ROUND, debateId: "debate-2" });
    await flush(async () => answer({ result: SCORECARD }));
    expect(JSON.parse(localStorage.getItem(ACTIVE_KEY)!).debateId).toBe("debate-2");
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });
});
