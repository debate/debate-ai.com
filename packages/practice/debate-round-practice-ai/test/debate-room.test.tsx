// @vitest-environment jsdom
/**
 * @fileoverview The live round: who speaks when across the three phases,
 * the phase-transition pause, the countdown handing a silent user's turn
 * over, judging (and its fallback scorecard), conceding, resuming from the
 * saved draft, and dictation.
 */

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { DebateRoomProps } from "../src/ui/DebateRoom";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";

const client = vi.hoisted(() => ({
  sendDebateMessage: vi.fn(),
  judgeDebate: vi.fn(),
  concedeDebate: vi.fn(),
  saveRoundTranscript: vi.fn(),
}));
const judgeOverride = vi.hoisted(() => ({ current: null as null | (() => Promise<unknown>) }));
vi.mock("../src/client", () => ({
  ...client,
  // A plain rejecting function rather than a rejecting `vi.fn` result,
  // which Vitest reports as a test error even once the room has caught it.
  judgeDebate: (...args: unknown[]) => (judgeOverride.current ? judgeOverride.current() : client.judgeDebate(...args)),
}));

const { DebateRoom } = await import("../src/ui/DebateRoom");

const PHASES = [
  { name: "Opening Statements", time: 60 },
  { name: "Cross-Examination", time: 60 },
  { name: "Closing Statements", time: 60 },
];

const BASE: DebateRoomProps = {
  debateId: "debate-1",
  botName: "Rookie Rick",
  botLevel: "Easy",
  topic: "Pineapple on pizza",
  stance: "for",
  phaseTimings: PHASES,
  userId: "ada",
};

const SCORECARD = {
  opening_statement: { user: { score: 8, reason: "ok" }, bot: { score: 7, reason: "ok" } },
  cross_examination: { user: { score: 8, reason: "ok" }, bot: { score: 7, reason: "ok" } },
  answers: { user: { score: 8, reason: "ok" }, bot: { score: 7, reason: "ok" } },
  closing: { user: { score: 8, reason: "ok" }, bot: { score: 7, reason: "ok" } },
  total: { user: 32, bot: 28 },
  verdict: { winner: "User", reason: "r", congratulations: "Great round!", opponent_analysis: "a" },
};

let mounted: Mounted | null = null;
let activity: string[] = [];
const onActivity = (event: Event) => activity.push((event as CustomEvent<{ kind: string }>).detail.kind);

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom has no layout, so no scrollIntoView for the transcript's auto-scroll.
  Element.prototype.scrollIntoView = () => {};
  localStorage.clear();
  vi.clearAllMocks();
  judgeOverride.current = null;
  activity = [];
  window.addEventListener("debate-ai:debater-activity", onActivity);
  let botTurns = 0;
  client.sendDebateMessage.mockImplementation(async () => ({ response: `Bot line ${++botTurns}` }));
  client.judgeDebate.mockResolvedValue({ result: `\`\`\`json\n${JSON.stringify(SCORECARD)}\n\`\`\`` });
  client.concedeDebate.mockResolvedValue({ gamification: { points: 5 } });
  client.saveRoundTranscript.mockResolvedValue({ saved: true });
});

afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  window.removeEventListener("debate-ai:debater-activity", onActivity);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function render(props: Partial<DebateRoomProps> = {}) {
  mounted = await mount(<DebateRoom {...BASE} {...props} />);
  await flush(async () => {});
  return mounted.container;
}

const textarea = (container: HTMLElement) => container.querySelector("textarea")!;
  const button = (container: HTMLElement, label: string) =>
    [...container.querySelectorAll("button")].find((node) => node.textContent?.trim() === label);

  async function revealDecision(container: HTMLElement) {
    const reveal = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Reveal Decision"));
    if (reveal) await click(reveal);
  }

async function say(container: HTMLElement, text: string) {
  await type(textarea(container), text);
  await click(button(container, "Send")!);
  await flush(async () => {});
}

async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
  await flush(async () => {});
}

describe("DebateRoom turn order", () => {
  it("runs all three phases, then judges and shows the scorecard", async () => {
    const container = await render();
    expect(container.textContent).toContain("You to make a statement");

    await say(container, "My opening.");
    // The bot answers the opening at once, then the phase pauses.
    expect(client.sendDebateMessage).toHaveBeenCalledTimes(1);
    expect(client.sendDebateMessage.mock.calls[0]![0]).toMatchObject({ context: "Make your statement", stance: "Against" });
    expect(container.textContent).toContain("Opening Statements completed. Next: Cross-Examination");

    await advance(4000);
    expect(container.textContent).toContain("You to ask a question");
    await say(container, "Why pineapple?");
    // The bot answers, then asks its own question.
    expect(client.sendDebateMessage.mock.calls[1]![0].context).toBe("Answer this question: Why pineapple?");
    expect(client.sendDebateMessage.mock.calls[2]![0].context).toMatch(/^Ask a clear and concise question/);
    expect(container.textContent).toContain("You to answer");

    await say(container, "Because it is sweet.");
    await advance(4000);
    expect(container.textContent).toContain("Phase: Closing Statements");

    await say(container, "My closing.");
    await flush(async () => {});
    expect(client.judgeDebate).toHaveBeenCalledTimes(1);
    const history = client.judgeDebate.mock.calls[0]![0].history as { sender: string }[];
    expect(history.map((message) => message.sender)).toEqual(["User", "Bot", "User", "Bot", "Bot", "User", "User", "Bot"]);

    expect(container.textContent).not.toContain("User Wins!");
    await revealDecision(container);
    expect(container.textContent).toContain("User Wins!");
    expect(activity).toEqual(["speech_delivered", "speech_delivered", "speech_delivered", "speech_delivered", "practice_round", "practice_win"]);
  });

  it("lets the bot open when the user argues against", async () => {
    const container = await render({ stance: "AGAINST" });
    expect(client.sendDebateMessage).toHaveBeenCalledTimes(1);
    expect(client.sendDebateMessage.mock.calls[0]![0].stance).toBe("For");
    expect(container.textContent).toContain("Bot line 1");
    expect(container.textContent).toContain("You to make a statement");
  });

  it("ignores an empty message", async () => {
    const container = await render();
    await click(button(container, "Send")!);
    expect(client.sendDebateMessage).not.toHaveBeenCalled();
  });

  it("keeps the bot's turn going with a fallback line when the bot errors", async () => {
    client.sendDebateMessage.mockImplementation(() => {
      const failure = Promise.reject(new Error("model down"));
      failure.catch(() => {});
      return failure;
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const container = await render({ stance: "against" });
    expect(container.textContent).toContain("I encountered an error. Please continue.");
  });
});

describe("DebateRoom saving speeches as they are given", () => {
  const savedTexts = () =>
    client.saveRoundTranscript.mock.calls.map(([, history]) => (history as { text: string }[]).map((line) => line.text));

  it("saves a speech before the bot has answered it", async () => {
    client.sendDebateMessage.mockImplementation(() => new Promise(() => {}));
    const container = await render({ apiBaseUrl: "/host" });
    await say(container, "My opening.");
    expect(client.saveRoundTranscript).toHaveBeenCalledExactlyOnceWith(
      "debate-1",
      [{ sender: "User", text: "My opening.", phase: "Opening Statements" }],
      { baseUrl: "/host" },
    );
  });

  it("saves a speech no bot turn follows: the last cross-examination answer", async () => {
    const container = await render();
    await say(container, "My opening.");
    await advance(4000);
    await say(container, "Why pineapple?");
    await say(container, "Because it is sweet.");
    // The phase ends here and the user speaks next, so no bot request carries it.
    expect(client.sendDebateMessage).toHaveBeenCalledTimes(3);
    expect(savedTexts().at(-1)).toEqual([
      "My opening.", "Bot line 1", "Why pineapple?", "Bot line 2", "Bot line 3", "Because it is sweet.",
    ]);
  });

  it("plays on when the save fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    client.saveRoundTranscript.mockImplementation(() => {
      const failure = Promise.reject(new Error("offline"));
      failure.catch(() => {});
      return failure;
    });
    const container = await render();
    await say(container, "My opening.");
    expect(container.textContent).toContain("Bot line 1");
    await advance(4000);
    await say(container, "Why pineapple?");
    expect(savedTexts()).toContainEqual(["My opening.", "Bot line 1", "Why pineapple?"]);
  });

  it("sends nothing for a turn the user let run out", async () => {
    await render({ phaseTimings: [{ name: "Opening Statements", time: 1 }, ...PHASES.slice(1)] });
    await advance(1000);
    expect(client.sendDebateMessage).toHaveBeenCalledTimes(1);
    expect(client.saveRoundTranscript).not.toHaveBeenCalled();
  });
});

describe("DebateRoom when a speech can't be saved", () => {
  const DRAFT_KEY = "debate_ada_Pineapple on pizza_debate-1";
  const NOTICE = "isn't saved to your account yet";
  let online = true;

  beforeEach(() => {
    online = false;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    client.saveRoundTranscript.mockImplementation(() => {
      if (online) return Promise.resolve({ saved: true });
      const failure = Promise.reject(new Error("offline"));
      failure.catch(() => {});
      return failure;
    });
  });

  const saves = () => client.saveRoundTranscript.mock.calls.length;
  const lastSaved = () =>
    (client.saveRoundTranscript.mock.calls.at(-1)![1] as { text: string }[]).map((line) => line.text);
  /** A round whose opponent never answers, so only the speech itself is sent. */
  const silentBot = () => client.sendDebateMessage.mockImplementation(() => new Promise(() => {}));

  it("says so, and Try again saves it", async () => {
    silentBot();
    const container = await render();
    expect(container.textContent).not.toContain(NOTICE);
    await say(container, "My opening.");
    expect(container.querySelector('[role="status"]')?.textContent).toContain(NOTICE);

    await click(button(container, "Try again")!);
    await flush(async () => {});
    expect(saves()).toBe(2);
    expect(container.textContent).toContain(NOTICE);

    online = true;
    await click(button(container, "Try again")!);
    await flush(async () => {});
    expect(lastSaved()).toEqual(["My opening."]);
    expect(container.textContent).not.toContain(NOTICE);
  });

  it("can't be asked twice while a save is running", async () => {
    silentBot();
    const container = await render();
    await say(container, "My opening.");
    client.saveRoundTranscript.mockImplementation(() => new Promise(() => {}));
    await click(button(container, "Try again")!);
    expect(button(container, "Saving…")!.disabled).toBe(true);
  });

  it("sends the whole transcript again once the opponent has spoken", async () => {
    let answer: (value: { response: string }) => void = () => {};
    client.sendDebateMessage.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const container = await render();
    await say(container, "My opening.");
    online = true;
    await flush(async () => answer({ response: "Bot opening" }));
    await flush(async () => {});
    expect(lastSaved()).toEqual(["My opening.", "Bot opening"]);
    expect(container.textContent).not.toContain(NOTICE);
  });

  it("sends it again when the browser is back online, but only if something is unsaved", async () => {
    silentBot();
    const container = await render();
    await say(container, "My opening.");
    online = true;
    await flush(async () => void window.dispatchEvent(new Event("online")));
    expect(saves()).toBe(2);
    expect(container.textContent).not.toContain(NOTICE);
    await flush(async () => void window.dispatchEvent(new Event("online")));
    expect(saves()).toBe(2);
  });

  it("ignores an earlier save's failure once a later one worked", async () => {
    silentBot();
    let failFirst: (error: Error) => void = () => {};
    client.saveRoundTranscript.mockImplementationOnce(() => new Promise((_, reject) => (failFirst = reject)));
    let answer: (value: { response: string }) => void = () => {};
    client.sendDebateMessage.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const container = await render();
    await say(container, "My opening.");
    await flush(async () => answer({ response: "Bot opening" }));
    await advance(4000);
    online = true;
    await say(container, "Why pineapple?");
    await flush(async () => failFirst(new Error("timed out")));
    expect(container.textContent).not.toContain(NOTICE);
  });

  it("tries once more on leaving, and keeps the draft so the round can be resumed and saved", async () => {
    silentBot();
    const container = await render();
    await say(container, "My opening.");
    await mounted!.unmount();
    expect(saves()).toBe(2);
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY)!).messages).toHaveLength(1);

    online = true;
    const resumed = await render();
    expect(resumed.textContent).toContain("My opening.");
    expect(saves()).toBe(3);
    expect(lastSaved()).toEqual(["My opening."]);
    await mounted!.unmount();
    mounted = null;
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("stops warning once conceding has stored the transcript, and leaves no draft", async () => {
    silentBot();
    vi.stubGlobal("confirm", () => true);
    const container = await render();
    await say(container, "My opening.");
    await click(button(container, "Concede")!);
    await flush(async () => {});
    expect(container.textContent).not.toContain(NOTICE);
    await mounted!.unmount();
    mounted = null;
    expect(saves()).toBe(1);
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it.each([
    ["the verdict stored it", false, 0],
    ["the verdict wasn't stored either", true, 1],
  ])("on leaving a judged round, sends it again only if needed: %s", async (_label, unsaved, resent) => {
    client.judgeDebate.mockResolvedValue({ result: JSON.stringify(SCORECARD), unsaved });
    const container = await render({ phaseTimings: [PHASES[0]!] });
    await say(container, "Only speech.");
    expect(container.textContent).toContain("Reveal Decision");
    const before = saves();
    await mounted!.unmount();
    mounted = null;
    expect(saves() - before).toBe(resent);
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("doesn't warn a signed-out player, whose rounds are never stored", async () => {
    silentBot();
    const container = await render({ userId: undefined });
    await say(container, "My opening.");
    expect(container.textContent).not.toContain(NOTICE);
  });
});

describe("DebateRoom countdown", () => {
  it("moves on when the user's clock runs out", async () => {
    const container = await render({ phaseTimings: [{ name: "Opening Statements", time: 2 }, ...PHASES.slice(1)] });
    // One tick at a time: each tick re-arms the countdown from a re-render.
    await advance(1000);
    expect(container.textContent).toContain("0:01");
    await advance(1000);
    // The silent turn passes to the bot, whose reply then closes the phase.
    expect(client.sendDebateMessage).toHaveBeenCalledTimes(1);
    expect(client.sendDebateMessage.mock.calls[0]![0].history).toEqual([]);
    expect(container.textContent).toContain("Opening Statements completed");
  });

  it("offers Next Turn when the bot's clock runs out mid-reply", async () => {
    let finishReply: (value: { response: string }) => void = () => {};
    client.sendDebateMessage.mockImplementation(() => new Promise((resolve) => (finishReply = resolve)));
    const container = await render({ stance: "against", phaseTimings: [{ name: "Opening Statements", time: 1 }, ...PHASES.slice(1)] });
    await advance(1000);
    expect(button(container, "Next Turn")).toBeDefined();

    await click(button(container, "Next Turn")!);
    expect(container.textContent).toContain("You to make a statement");
    await flush(async () => finishReply({ response: "Late reply" }));
  });
});

describe("DebateRoom judging", () => {
  it("shows a zeroed scorecard when the judge reply can't be parsed", async () => {
    client.judgeDebate.mockResolvedValue({ result: "no json here" });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const container = await render({ phaseTimings: [PHASES[0]!] });
    await say(container, "Only speech.");
    expect(container.textContent).not.toContain("None Wins!");
    await revealDecision(container);
    expect(container.textContent).toContain("None Wins!");
    expect(container.textContent).toContain("Error occurred during judgment");
  });

  it("shows the zeroed scorecard when judging fails outright", async () => {
    judgeOverride.current = () => Promise.reject(new Error("judge offline"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const container = await render({ phaseTimings: [PHASES[0]!] });
    await say(container, "Only speech.");
    expect(container.textContent).not.toContain("None Wins!");
    await revealDecision(container);
    expect(container.textContent).toContain("None Wins!");
    expect(activity).not.toContain("practice_round");
  });

  it("exits from the scorecard's Close button", async () => {
    const onExit = vi.fn();
    const container = await render({ phaseTimings: [PHASES[0]!], onExit });
    await say(container, "Only speech.");
    await click(button(container, "Close")!);
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});

describe("DebateRoom judge feedback style", () => {
  const STYLE_KEY = "coachPersonaPreferences";
  const pressed = (container: HTMLElement) =>
    [...container.querySelectorAll('[aria-labelledby="practice-judge-style-label"] button')]
      .filter((node) => node.getAttribute("aria-pressed") === "true")
      .map((node) => node.textContent);

  it("starts on Standard and judges without a style", async () => {
    const container = await render({ phaseTimings: [PHASES[0]!] });
    expect(container.textContent).toContain("Judge feedback style");
    expect(pressed(container)).toEqual(["Standard"]);
    await say(container, "Only speech.");
    expect(client.judgeDebate.mock.calls[0]![0]).not.toHaveProperty("feedbackStyle");
    expect(container.textContent).not.toContain("Feedback in the");
  });

  it("saves the picked style for the account and sends it to the judge", async () => {
    const container = await render({ phaseTimings: [PHASES[0]!] });
    await click(button(container, "Socratic")!);
    expect(pressed(container)).toEqual(["Socratic"]);
    expect(container.textContent).toContain("Leads with questions");
    const saved = JSON.parse(localStorage.getItem(STYLE_KEY)!) as { id: string; personaId: string }[];
    expect(saved).toEqual([expect.objectContaining({ id: "practice-vs-ai-judge", personaId: "socratic" })]);

    await say(container, "Only speech.");
    expect(client.judgeDebate.mock.calls[0]![0]).toMatchObject({ debateId: "debate-1", feedbackStyle: "socratic" });
    // The picker is gone once the round ends; the scorecard names the style.
    expect(container.textContent).not.toContain("Judge feedback style");
    expect(container.textContent).toContain("Feedback in the Socratic style");
  });

  it("starts on the saved style without touching the other coaches' choices", async () => {
    localStorage.setItem(
      STYLE_KEY,
      JSON.stringify([
        { id: "ai-coach-feedback", personaId: "socratic", updatedAt: 1 },
        { id: "practice-vs-ai-judge", personaId: "fact-checker", updatedAt: 2 },
      ]),
    );
    const container = await render();
    expect(pressed(container)).toEqual(["Fact-Checker"]);
    await click(button(container, "Devil's Advocate")!);
    const saved = JSON.parse(localStorage.getItem(STYLE_KEY)!) as { id: string; personaId: string }[];
    expect(saved.find((record) => record.id === "ai-coach-feedback")?.personaId).toBe("socratic");
    expect(saved.find((record) => record.id === "practice-vs-ai-judge")?.personaId).toBe("devils-advocate");
  });

  it("falls back to Standard on a corrupt store and follows a storage event", async () => {
    localStorage.setItem(STYLE_KEY, "{not json");
    const container = await render();
    expect(pressed(container)).toEqual(["Standard"]);

    localStorage.setItem(
      STYLE_KEY,
      JSON.stringify([{ id: "practice-vs-ai-judge", personaId: "devils-advocate", updatedAt: 3 }]),
    );
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: STYLE_KEY }));
    });
    expect(pressed(container)).toEqual(["Devil's Advocate"]);
  });
});

describe("DebateRoom concede", () => {
  it("concedes after confirmation, reports points, then exits", async () => {
    vi.stubGlobal("confirm", () => true);
    const onExit = vi.fn();
    const container = await render({ onExit });
    await click(button(container, "Concede")!);
    await flush(async () => {});
    expect(client.concedeDebate).toHaveBeenCalledWith("debate-1", [], { baseUrl: undefined });
    expect(container.textContent).toContain("You have conceded the debate. (+5 points)");
    expect(button(container, "Concede")).toBeUndefined();

    await advance(2000);
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the user backs out of the confirmation", async () => {
    vi.stubGlobal("confirm", () => false);
    const container = await render();
    await click(button(container, "Concede")!);
    expect(client.concedeDebate).not.toHaveBeenCalled();
  });
});

describe("DebateRoom persistence", () => {
  it("resumes a saved round and clears the draft on unmount", async () => {
    const key = "debate_ada_Pineapple on pizza_debate-1";
    localStorage.setItem(
      key,
      JSON.stringify({
        messages: [{ sender: "User", text: "Saved opening", phase: "Opening Statements" }],
        currentPhase: 2,
        phaseStep: 0,
        isBotTurn: false,
        userStance: "For",
        botStance: "Against",
        timer: 30,
        isDebateEnded: false,
      }),
    );
    const container = await render();
    expect(container.textContent).toContain("Saved opening");
    expect(container.textContent).toContain("Phase: Closing Statements");

    await mounted!.unmount();
    mounted = null;
    expect(localStorage.getItem(key)).toBeNull();
  });

  it("starts fresh when the saved draft is corrupt", async () => {
    localStorage.setItem("debate_ada_Pineapple on pizza_debate-1", "{not json");
    const container = await render();
    expect(container.textContent).toContain("Phase: Opening Statements");
  });
});

describe("DebateRoom dictation", () => {
  it("appends final transcripts to the draft and stops on send", async () => {
    const instances: FakeRecognition[] = [];
    class FakeRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      start = vi.fn();
      stop = vi.fn();
      constructor() {
        instances.push(this);
      }
    }
    vi.stubGlobal("SpeechRecognition", FakeRecognition);
    const container = await render();
    const recognition = instances[0]!;

    await click(container.querySelector('[aria-label="Start dictation"]')!);
    expect(recognition.start).toHaveBeenCalled();

    const result = (transcript: string, isFinal: boolean) => Object.assign([{ transcript }], { isFinal });
    await flush(() => recognition.onresult?.({ resultIndex: 0, results: [result("pineapple is", false)] }));
    expect(textarea(container).value).toBe(" pineapple is");
    await flush(() => recognition.onresult?.({ resultIndex: 0, results: [result("pineapple is great", true)] }));
    expect(textarea(container).value).toBe("pineapple is great");

    await click(button(container, "Send")!);
    expect(recognition.stop).toHaveBeenCalled();
    expect(client.sendDebateMessage).toHaveBeenCalledTimes(1);
  });
});

describe("DebateRoom fallacy hints", () => {
  it("flags fallacy-like phrasing in the draft, then clears it once sent", async () => {
    const container = await render();
    expect(container.querySelector('[data-testid="fallacy-hints"]')).toBeNull();

    await type(textarea(container), "Either we ban it or we lose everything.");
    expect(container.querySelector('[data-testid="fallacy-hints"]')?.textContent).toContain("False dichotomy");

    await click(button(container, "Send")!);
    await flush(async () => {});
    expect(container.querySelector('[data-testid="fallacy-hints"]')).toBeNull();
  });

  it("stays out of the way for a clean draft", async () => {
    const container = await render();
    await type(textarea(container), "The plan saves lives.");
    expect(container.querySelector('[data-testid="fallacy-hints"]')).toBeNull();
  });
});
