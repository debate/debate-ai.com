/**
 * @fileoverview Coaching-session, session-history, judge-paradigm-selection
 * and comparison-filename edge cases: running with no `localStorage` global,
 * stored data that is not an array, long News Stream previews and filenames
 * whose ids sanitize to nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  coachingSessionComparisonFilename,
  coachingSessionNews,
  listCoachingSessions,
  saveCoachingSession,
  type CoachingSessionRecord,
} from "../src/state/coachingSessions";
import { appendCoachingSessionVersion, listVersionsForCoachingSession } from "../src/state/coachingSessionHistory";
import {
  getJudgeParadigmSelection,
  listJudgeParadigmSelections,
  saveJudgeParadigmSelection,
} from "../src/state/judgeParadigmSelections";
import { aiVersusTranscriptComparisonFilename } from "../src/round/ai-versus-transcript";
import type { AiVersusRoundRecord } from "@debate-ai/round/src/state/aiVersusRounds";
import { getJudgeParadigm } from "@debate-ai/speech-writer/src/judge/judge-paradigms";

class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  clear(): void {
    this.store.clear();
  }
}

const prompt = (text: string) => ({ kind: "extension" as const, rowIndex: 0, prompt: text });
const session = (roundId: string, sideKey: string, prompts = [prompt("Extend it.")], createdAt?: number): CoachingSessionRecord => ({
  id: `${roundId}::${sideKey}`,
  roundId,
  sideKey,
  prompts,
  createdAt,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("without a localStorage global", () => {
  it("reads as empty and ignores writes for every store", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(listCoachingSessions()).toEqual([]);
    expect(() => saveCoachingSession(session("r", "aff"))).not.toThrow();
    expect(listCoachingSessions()).toEqual([]);

    expect(listVersionsForCoachingSession("r", "aff")).toEqual([]);
    const entry = appendCoachingSessionVersion(session("r", "aff", [prompt("p")]), 5);
    expect(entry.id).toBe("r-aff-v5-0");
    expect(listVersionsForCoachingSession("r", "aff")).toEqual([]);

    expect(listJudgeParadigmSelections()).toEqual([]);
    expect(() => saveJudgeParadigmSelection({ roundId: "r", paradigm: getJudgeParadigm("flow")! })).not.toThrow();
    expect(getJudgeParadigmSelection("r")).toBeUndefined();
  });
});

describe("with browser storage", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", new MemoryStorage());
  });

  it("treats non-array and unparsable stored values as empty", () => {
    for (const key of ["coachingSessions", "coachingSessionHistory", "judgeParadigmSelections"]) {
      localStorage.setItem(key, JSON.stringify({ not: "an array" }));
    }
    expect(listCoachingSessions()).toEqual([]);
    expect(listVersionsForCoachingSession("r", "aff")).toEqual([]);
    expect(listJudgeParadigmSelections()).toEqual([]);

    for (const key of ["coachingSessions", "coachingSessionHistory", "judgeParadigmSelections"]) {
      localStorage.setItem(key, "{broken");
    }
    expect(listCoachingSessions()).toEqual([]);
    expect(listVersionsForCoachingSession("r", "aff")).toEqual([]);
    expect(listJudgeParadigmSelections()).toEqual([]);
  });

  it("keeps a stored paradigm whose id is no longer built in", () => {
    const retired = { ...getJudgeParadigm("flow")!, id: "retired-paradigm" };
    localStorage.setItem("judgeParadigmSelections", JSON.stringify([{ roundId: "r", paradigm: retired }]));
    expect(getJudgeParadigmSelection("r")?.paradigm.id).toBe("retired-paradigm");
  });

  it("refreshes a stored built-in paradigm to its current definition", () => {
    const stale = { ...getJudgeParadigm("flow")!, description: "Old description" };
    localStorage.setItem("judgeParadigmSelections", JSON.stringify([{ roundId: "r", paradigm: stale }]));
    expect(getJudgeParadigmSelection("r")?.paradigm.description).toBe(getJudgeParadigm("flow")!.description);
  });

  it("truncates a long coaching summary in the News Stream announcement but not a short one", () => {
    const long = "word ".repeat(80);
    saveCoachingSession(session("long", "aff", [prompt(long)], 10));
    saveCoachingSession(session("short", "neg", [prompt("Extend it.")], 20));
    const news = coachingSessionNews();
    const longBody = news.find((n) => n.id.includes("long"))!.body;
    const shortBody = news.find((n) => n.id.includes("short"))!.body;
    expect(longBody).toMatch(/^Round long \(aff\), 1 prompt: /);
    expect(longBody.endsWith("…")).toBe(true);
    expect(longBody.length).toBeLessThan(long.length);
    expect(shortBody).not.toContain("…");
  });

  it("pluralises the prompt count in the announcement", () => {
    saveCoachingSession(session("plural", "aff", [prompt("One."), prompt("Two.")], 30));
    expect(coachingSessionNews()[0].body).toContain("2 prompts:");
  });
});

describe("comparison filenames", () => {
  it("sanitizes ids into a filename", () => {
    expect(coachingSessionComparisonFilename(session("Round 1", "AFF"), session("Round 2", "NEG"))).toBe(
      "coaching-comparison-round-1-aff-vs-round-2-neg.txt",
    );
    expect(coachingSessionComparisonFilename(session("!", ""), session("?", ""))).toBe(
      "coaching-comparison-vs.txt",
    );
    const rounds = (a: string, b: string) =>
      [{ roundId: a }, { roundId: b }] as unknown as [AiVersusRoundRecord, AiVersusRoundRecord];
    expect(aiVersusTranscriptComparisonFilename(...rounds("Round 1", "Round 2"))).toBe(
      "ai-versus-comparison-round-1-vs-round-2.txt",
    );
    expect(aiVersusTranscriptComparisonFilename(...rounds("", ""))).toBe("ai-versus-comparison-vs.txt");
  });
});
