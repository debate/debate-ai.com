// @vitest-environment jsdom
/**
 * @fileoverview The video page half of a rebuttal drill: which speech is
 * redone, the top 3 simulated redos, the saved recording and the calls to
 * `/api/rebuttal-drills`.
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@debate-ai/timer", () => ({
  loadSpokenTranscript: (name: string) => {
    const raw = window.localStorage.getItem(`spoken:${name}`);
    return raw ? { text: raw } : null;
  },
}));

import type { RoundSpeech } from "../src/lib/round-speeches";
import type { SpeechOutcomeSimulation } from "../src/lib/speech-outcomes";
import {
  MIN_RECORDED_REDO_SECONDS,
  fetchRedoDrill,
  readSavedRedoRecording,
  recordingCounts,
  redoDrillIdFromSearch,
  redoOpen,
  redoRecordingName,
  redoSpeechIndex,
  submitRecordedRedo,
  topSimulatedRedos,
  withRedoSpeech,
  type RedoDrill,
} from "../src/lib/rebuttal-redo-drill";

const speech = (key: string, label: string, side: RoundSpeech["side"], isSpeech = true): RoundSpeech => ({
  key,
  label,
  heading: label,
  side,
  isSpeech,
  startSeconds: null,
  parts: {},
});

const policy = [
  speech("1AC#1", "1AC", "aff"),
  speech("CX#1", "CX", "neg", false),
  speech("1NC#1", "1NC", "neg"),
  speech("2NR#1", "2NR", "neg"),
  speech("2AR#1", "2AR", "aff"),
];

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

describe("which speech is redone", () => {
  it("is the side's last real speech", () => {
    expect(policy[redoSpeechIndex(policy, "neg")].key).toBe("2NR#1");
    expect(policy[redoSpeechIndex(policy, "aff")].key).toBe("2AR#1");
    expect(redoSpeechIndex([speech("1AC#1", "1AC", "aff")], "neg")).toBe(-1);
  });

  it("adds a stand-in for a round with no written-up speech of that side", () => {
    const only = [speech("1AC#1", "1AC", "aff")];
    const { speeches, index } = withRedoSpeech(only, "neg", "2NR");
    expect(only).toHaveLength(1);
    expect(speeches[index]).toMatchObject({ label: "2NR", side: "neg", isSpeech: true });
    expect(withRedoSpeech(policy, "neg", "2NR")).toMatchObject({ index: 3 });
  });
});

describe("the top 3 simulated redos", () => {
  const ballot = (affWinProbability: number) => ({ winner: "aff" as const, affWinProbability, rfd: "" });
  const alt = (title: string, aff: number) => ({ title, approach: "turn", outline: [], tradeoff: "", ballot: ballot(aff) });
  const simulation: SpeechOutcomeSimulation = {
    actual: { assessment: "", ballot: ballot(60) },
    alternatives: [alt("B", 70), alt("A", 30), alt("C", 50), alt("D", 40)],
    keyClash: [],
  };

  it("keeps the three that help the negative most, best first", () => {
    const top = topSimulatedRedos("neg", simulation);
    expect(top.map((redo) => redo.alternative.title)).toEqual(["A", "D", "C"]);
    expect(top.map((redo) => redo.swing)).toEqual([30, 20, 10]);
  });

  it("measures the affirmative the other way round", () => {
    expect(topSimulatedRedos("aff", simulation).map((redo) => redo.alternative.title)).toEqual(["B", "C", "D"]);
  });
});

describe("the redo address and drill state", () => {
  it("reads the drill id from the query", () => {
    expect(redoDrillIdFromSearch("?redo=abc-123")).toBe("abc-123");
    expect(redoDrillIdFromSearch("?t=5&redo=abc_1")).toBe("abc_1");
    expect(redoDrillIdFromSearch("?redo=")).toBeNull();
    expect(redoDrillIdFromSearch("?redo=a/../b")).toBeNull();
    expect(redoDrillIdFromSearch("")).toBeNull();
  });

  it("is open until the viewer has turned theirs in or the drill is over", () => {
    expect(redoOpen(drill())).toBe(true);
    expect(redoOpen(drill({ status: "waiting" }))).toBe(true);
    expect(redoOpen(drill({ neg: { submitted: true, recorded: true } }))).toBe(false);
    expect(redoOpen(drill({ status: "complete" }))).toBe(false);
    expect(redoOpen(drill({ status: "cancelled" }))).toBe(false);
  });
});

describe("the saved recording", () => {
  beforeEach(() => window.localStorage.clear());

  it("reads its length and transcript from the recorder's storage", () => {
    expect(readSavedRedoRecording("d1")).toBeNull();
    const name = redoRecordingName("d1");
    window.localStorage.setItem(`debate-recording-${name}`, JSON.stringify({ durationSeconds: 301.4 }));
    window.localStorage.setItem(`spoken:${name}`, "  We win on the DA.  ");
    expect(readSavedRedoRecording("d1")).toEqual({ seconds: 301.4, transcript: "We win on the DA." });
    expect(readSavedRedoRecording("other")).toBeNull();
  });

  it("only counts at a minute or more", () => {
    expect(recordingCounts(null)).toBe(false);
    expect(recordingCounts({ seconds: MIN_RECORDED_REDO_SECONDS - 1, transcript: "" })).toBe(false);
    expect(recordingCounts({ seconds: MIN_RECORDED_REDO_SECONDS, transcript: "" })).toBe(true);
  });
});

describe("the drill client", () => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it("loads a drill, and is null when signed out", async () => {
    const fetchImpl = vi.fn(async () => json({ drill: drill() }));
    expect(await fetchRedoDrill("d 1", { fetchImpl })).toMatchObject({ id: "d1" });
    expect(fetchImpl.mock.calls[0]).toEqual(["/api/rebuttal-drills/d%201", { cache: "no-store" }]);
    expect(await fetchRedoDrill("d1", { fetchImpl: async () => json({ error: "no" }, 401) })).toBeNull();
    await expect(fetchRedoDrill("d1", { fetchImpl: async () => json({ error: "Drill not found." }, 404) })).rejects.toThrow("Drill not found.");
  });

  it("turns the recording in as a recorded submit, with the transcript when there is one", async () => {
    const fetchImpl = vi.fn(async (_url: unknown, _init?: RequestInit) => json({ drill: drill({ neg: { submitted: true, recorded: true } }) }));
    const updated = await submitRecordedRedo("d1", { seconds: 299.6, transcript: " Words. " }, { fetchImpl });
    expect(updated.neg).toEqual({ submitted: true, recorded: true });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/rebuttal-drills/d1");
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(init?.body as string)).toEqual({ action: "submit", recorded: true, recordingSeconds: 300, text: "Words." });

    await submitRecordedRedo("d1", { seconds: 90, transcript: "" }, { fetchImpl });
    expect(JSON.parse(fetchImpl.mock.calls[1][1]?.body as string)).toEqual({ action: "submit", recorded: true, recordingSeconds: 90 });
  });

  it("surfaces the server's reason when it refuses", async () => {
    await expect(
      submitRecordedRedo("d1", { seconds: 10, transcript: "" }, { fetchImpl: async () => json({ error: "Record at least 60 seconds." }, 400) }),
    ).rejects.toThrow("Record at least 60 seconds.");
  });
});
