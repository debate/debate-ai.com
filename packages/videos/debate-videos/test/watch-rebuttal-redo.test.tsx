// @vitest-environment jsdom
/**
 * @fileoverview The rebuttal redo panel on the video page: hidden without
 * `?redo=`, the top 3 simulated redos, recording, and turning the recording in
 * so the drill counts as redone. The timer and recorder are stubbed — they
 * need a real mic.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("@debate-ai/timer", () => ({
  SpeechTimer: (props: { speeches: Array<{ name: string; time: number }> }) =>
    createElement("div", { "data-testid": "timer", "data-name": props.speeches[0]?.name, "data-minutes": props.speeches[0]?.time }),
  SpeechRecordingPlayer: (props: { speechName: string }) =>
    createElement("div", { "data-testid": "player", "data-name": props.speechName }),
  loadSpokenTranscript: () => ({ text: "We win on the disad." }),
}));

import { WatchRebuttalRedo, plainSpeech } from "../src/components/videos/watch/WatchRebuttalRedo";
import { redoRecordingName, type RedoDrill } from "../src/lib/rebuttal-redo-drill";
import type { RoundSpeech } from "../src/lib/round-speeches";
import type { SpeechOutcomeSimulation } from "../src/lib/speech-outcomes";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const speeches: RoundSpeech[] = [
  { key: "1NC#1", label: "1NC", heading: "1NC", side: "neg", isSpeech: true, startSeconds: 0, parts: { transcript: "Five off." } },
  { key: "2NR#1", label: "2NR", heading: "2NR", side: "neg", isSpeech: true, startSeconds: 60, parts: { transcript: "Go for the DA." } },
  { key: "2AR#1", label: "2AR", heading: "2AR", side: "aff", isSpeech: true, startSeconds: 120, parts: { transcript: "Case wins." } },
];

const ballot = (affWinProbability: number) => ({ winner: "aff" as const, affWinProbability, rfd: "" });
const alt = (title: string, aff: number) => ({ title, approach: "collapse", outline: [`${title} step`], tradeoff: "Gives up the case.", ballot: ballot(aff) });
const simulation: SpeechOutcomeSimulation = {
  actual: { assessment: "", ballot: ballot(60) },
  alternatives: [alt("Worse", 80), alt("Best", 30), alt("Third", 55), alt("Second", 40)],
  keyClash: [],
};

const drill = (extra: Partial<RedoDrill> = {}): RedoDrill => ({
  id: "d1",
  videoId: "vid",
  topic: "Finals",
  speech: "2NR",
  status: "writing",
  vsAi: true,
  viewerSide: "neg",
  aff: { submitted: true, recorded: false },
  neg: { submitted: false, recorded: false },
  ...extra,
});

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

describe("WatchRebuttalRedo", () => {
  let container: HTMLDivElement;
  let root: Root;
  const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const button = (text: string) =>
    Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.includes(text)) as HTMLButtonElement | undefined;

  const render = async (props: Partial<Parameters<typeof WatchRebuttalRedo>[0]> = {}) => {
    await act(async () =>
      root.render(
        createElement(WatchRebuttalRedo, {
          videoId: "vid",
          videoTitle: "Finals",
          speeches,
          round: { format: "Policy" },
          loadDrill: async () => drill(),
          ...props,
        }),
      ),
    );
    await flush();
  };

  const saveRecording = (durationSeconds: number) => {
    window.localStorage.setItem(`debate-recording-${redoRecordingName("d1")}`, JSON.stringify({ durationSeconds }));
    act(() => {
      window.dispatchEvent(new CustomEvent("debate-recording-saved"));
    });
  };

  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState({}, "", "/videos/x?redo=d1");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "none" }), { status: 404 })));
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    window.history.replaceState({}, "", "/");
  });

  it("renders nothing without a drill in the address", async () => {
    window.history.replaceState({}, "", "/videos/x");
    const loadDrill = vi.fn(async () => drill());
    await render({ loadDrill });
    expect(q("rebuttal-redo")).toBeNull();
    expect(loadDrill).not.toHaveBeenCalled();
  });

  it("asks a signed-out reader to sign in", async () => {
    await render({ loadDrill: async () => null });
    expect(q("rebuttal-redo")?.textContent).toContain("Sign in");
    expect(q("player")).toBeNull();
  });

  it("points a drill for another round at its own video page", async () => {
    await render({ loadDrill: async () => drill({ videoId: "other" }) });
    expect(q("rebuttal-redo")?.querySelector("a")?.getAttribute("href")).toBe("/videos/watch/other?redo=d1");
  });

  it("simulates the top 3 redos of the side's last rebuttal, best first, and writes one out in full", async () => {
    const simulate = vi.fn(async () => simulation);
    const writeSpeech = vi.fn(async () => "## Opening\n\n**Go** for the DA.");
    await render({ simulate, writeSpeech });
    expect(q("rebuttal-redo")?.textContent).toContain("Redo the Neg 2NR");
    expect(q("timer")?.dataset.minutes).toBe("5");
    expect(q("timer")?.dataset.name).toBe(redoRecordingName("d1"));

    await act(async () => button("Simulate the AI's top 3 redos")!.click());
    await flush();
    const [input] = simulate.mock.calls[0] as unknown as [{ index: number; speeches: RoundSpeech[] }];
    expect(input.speeches[input.index].key).toBe("2NR#1");
    const cards = Array.from(container.querySelectorAll('[data-testid="simulated-redo"]'));
    expect(cards.map((card) => card.querySelector("h4")?.textContent)).toEqual(["Best", "Second", "Third"]);
    expect(cards[0].textContent).toContain("+30 pts");

    await act(async () => (cards[0].querySelector("button") as HTMLButtonElement).click());
    await flush();
    expect(writeSpeech).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-testid="simulated-redo-speech"]')?.textContent).toBe("Opening\n\nGo for the DA.");
  });

  it("shows a run kept in this browser without asking the AI again", async () => {
    window.localStorage.setItem(
      "debate-videos:speech-outcomes",
      JSON.stringify([{ id: "vid::2NR#1::flow", videoId: "vid", speechKey: "2NR#1", lens: "flow", simulation, savedAt: 1 }]),
    );
    const simulate = vi.fn(async () => simulation);
    await render({ simulate });
    expect(container.querySelectorAll('[data-testid="simulated-redo"]')).toHaveLength(3);
    expect(simulate).not.toHaveBeenCalled();
  });

  it("only turns in a recording of a minute or more, and then shows the drill as redone", async () => {
    const submitRedo = vi.fn(async () => drill({ neg: { submitted: true, recorded: true } }));
    await render({ submitRedo });
    expect(button("Turn in my recording")!.disabled).toBe(true);
    expect(q("redo-recording-status")?.textContent).toContain("Nothing recorded yet");

    saveRecording(30);
    expect(button("Turn in my recording")!.disabled).toBe(true);
    expect(q("redo-recording-status")?.textContent).toContain("record at least 1:00");

    saveRecording(301);
    expect(q("redo-recording-status")?.textContent).toContain("Recorded 5:01");
    await act(async () => button("Turn in my recording")!.click());
    await flush();
    expect(submitRedo).toHaveBeenCalledWith("d1", { seconds: 301, transcript: "We win on the disad." });
    expect(q("rebuttal-redo-done")?.textContent).toContain("Your Neg 2NR is redone — your recording counts.");
    expect(container.querySelector('a[href="/practice/debates?section=drills"]')).not.toBeNull();
    expect(q("player")).toBeNull();
  });

  it("keeps the recording and says why when turning it in fails", async () => {
    await render({ submitRedo: async () => { throw new Error("Server said no."); } });
    saveRecording(120);
    await act(async () => button("Turn in my recording")!.click());
    await flush();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Server said no.");
    expect(button("Turn in my recording")!.disabled).toBe(false);
  });

  it("shows an already redone drill as done", async () => {
    await render({ loadDrill: async () => drill({ neg: { submitted: true, recorded: true } }) });
    expect(q("rebuttal-redo-done")?.textContent).toContain("redone");
    expect(q("timer")).toBeNull();
  });
});

describe("plainSpeech", () => {
  it("strips Markdown for the page and the voice", () => {
    expect(plainSpeech("## Title\n\n- **bold** and _soft_ [link](http://x)\n> quoted")).toBe("Title\n\nbold and soft link\nquoted");
  });
});
