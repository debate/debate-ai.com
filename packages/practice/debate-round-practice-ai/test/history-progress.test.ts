/** @fileoverview Debate History's "Your progress" stats: win rate per level, recent form and argument length. */
import { describe, expect, it } from "vite-plus/test";
import {
  debateHistoryProgress,
  formatWinRate,
  recentFormLabel,
  RECENT_FORM_WINDOW,
  countSpeechWords,
  speechLengthByPhase,
  UNLABELLED_PHASE,
} from "../src/ui/history-progress";

const verdict = (winner: string) => JSON.stringify({ verdict: { winner, reason: "" } });
const WIN = verdict("User");
const LOSS = verdict("Bot");
const DRAW = verdict("Draw");

const round = (outcome: string, botLevel: string, createdAt: number) => ({ outcome, botLevel, createdAt });

describe("debateHistoryProgress", () => {
  it("is empty when nothing has finished", () => {
    const stats = debateHistoryProgress([round("", "Easy", 1), round("", "Hard", 2)]);
    expect(stats).toEqual({ finished: 0, winRate: 0, byLevel: [], recentForm: null });
    expect(debateHistoryProgress([]).finished).toBe(0);
  });

  it("groups finished rounds by level in difficulty order, leaving in-progress rounds out", () => {
    const stats = debateHistoryProgress([
      round(LOSS, "Legends", 1),
      round(WIN, "Easy", 2),
      round(WIN, "Easy", 3),
      round(DRAW, "Hard", 4),
      round("User conceded", "Hard", 5),
      round("", "Hard", 6),
      round(WIN, "hard", 7),
    ]);
    expect(stats.finished).toBe(6);
    expect(stats.byLevel.map((row) => row.level)).toEqual(["Easy", "Hard", "Legends"]);
    const hard = stats.byLevel[1];
    // The concede counts as a loss; "hard" is folded into "Hard".
    expect(hard).toMatchObject({ won: 1, lost: 1, draw: 1, finished: 3 });
    expect(hard.winRate).toBeCloseTo(1 / 3);
    expect(stats.byLevel[0]).toMatchObject({ won: 2, lost: 0, finished: 2, winRate: 1 });
    expect(stats.winRate).toBeCloseTo(3 / 6);
  });

  it("puts rounds without a level under Unknown and custom levels after the known ones", () => {
    const stats = debateHistoryProgress([
      round(WIN, "", 1),
      round(LOSS, "Custom", 2),
      round(WIN, "Medium", 3),
    ]);
    expect(stats.byLevel.map((row) => row.level)).toEqual(["Medium", "Custom", "Unknown"]);
  });

  it("compares the latest finished rounds with the ones before them, newest by createdAt", () => {
    // Older five: 1 win of 5. Newer five: 4 wins of 5. Input order is shuffled.
    const older = [LOSS, LOSS, WIN, LOSS, LOSS].map((o, i) => round(o, "Easy", 100 + i));
    const newer = [WIN, WIN, LOSS, WIN, WIN].map((o, i) => round(o, "Easy", 200 + i));
    const stats = debateHistoryProgress([...newer.slice(2), ...older, ...newer.slice(0, 2), round("", "Easy", 999)]);
    expect(stats.recentForm).toEqual({
      recentWinRate: 0.8,
      recentCount: RECENT_FORM_WINDOW,
      previousWinRate: 0.2,
      previousCount: 5,
      trend: "up",
    });
    expect(recentFormLabel(stats.recentForm)).toBe("Last 5 rounds: 80% wins, up from 20% in the 5 before.");
  });

  it("reports a falling or steady form", () => {
    const falling = debateHistoryProgress([
      ...[WIN, WIN, WIN].map((o, i) => round(o, "Easy", i)),
      ...[LOSS, LOSS, LOSS, LOSS, LOSS].map((o, i) => round(o, "Easy", 10 + i)),
    ]);
    expect(falling.recentForm?.trend).toBe("down");
    expect(recentFormLabel(falling.recentForm)).toBe("Last 5 rounds: 0% wins, down from 100% in the 3 before.");

    // 60% now against 67% before: under the 10-point threshold.
    const steady = debateHistoryProgress([
      ...[WIN, WIN, LOSS].map((o, i) => round(o, "Easy", i)),
      ...[WIN, LOSS, WIN, LOSS, WIN].map((o, i) => round(o, "Easy", 10 + i)),
    ]);
    expect(steady.recentForm?.trend).toBe("flat");
    expect(recentFormLabel(steady.recentForm)).toBe("Last 5 rounds: 60% wins, steady with 67% in the 3 before.");
  });

  it("counts a change of exactly the threshold as a trend", () => {
    // Previous 50%, recent 40%: exactly ten points down.
    const down = debateHistoryProgress([
      ...[WIN, LOSS, WIN, LOSS].map((o, i) => round(o, "Easy", i)),
      ...[WIN, WIN, LOSS, LOSS, LOSS].map((o, i) => round(o, "Easy", 10 + i)),
    ]);
    expect(down.recentForm).toMatchObject({ recentWinRate: 0.4, previousWinRate: 0.5, trend: "down" });
    const up = debateHistoryProgress([
      ...[WIN, LOSS, WIN, LOSS].map((o, i) => round(o, "Easy", i)),
      ...[WIN, WIN, WIN, LOSS, LOSS].map((o, i) => round(o, "Easy", 10 + i)),
    ]);
    expect(up.recentForm).toMatchObject({ recentWinRate: 0.6, previousWinRate: 0.5, trend: "up" });
  });

  it("needs two finished rounds in each window before showing a form", () => {
    const six = [WIN, WIN, WIN, WIN, WIN, LOSS].map((o, i) => round(o, "Easy", i));
    expect(debateHistoryProgress(six).recentForm).toBeNull();
    expect(recentFormLabel(null)).toBeNull();
    expect(debateHistoryProgress([...six, round(LOSS, "Easy", -1)]).recentForm).not.toBeNull();
  });

  it("treats a missing createdAt as oldest and never mutates the input", () => {
    const input = [round(WIN, "Easy", Number.NaN), round(LOSS, "Easy", 5)];
    const copy = structuredClone(input);
    expect(debateHistoryProgress(input).finished).toBe(2);
    expect(input).toEqual(copy);
  });
});

describe("formatWinRate", () => {
  it("rounds to a whole percent", () => {
    expect(formatWinRate(2 / 3)).toBe("67%");
    expect(formatWinRate(0)).toBe("0%");
    expect(formatWinRate(1)).toBe("100%");
  });
});

describe("countSpeechWords", () => {
  it("counts tokens that hold a letter or digit", () => {
    expect(countSpeechWords("Tariffs raise prices — 3 studies agree.")).toBe(6);
    expect(countSpeechWords("  first\n\nsecond\tthird  ")).toBe(3);
    expect(countSpeechWords("— … !!")).toBe(0);
    expect(countSpeechWords("")).toBe(0);
    expect(countSpeechWords("Économie über alles")).toBe(3);
  });

  it("is 0 for a non-string", () => {
    expect(countSpeechWords(undefined as unknown as string)).toBe(0);
  });
});

describe("speechLengthByPhase", () => {
  const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
  const debate = (history: Array<{ sender: string; text: unknown; phase?: unknown }>) => ({ history }) as never;

  it("averages your speeches and the opponent's per phase, in first-seen phase order", () => {
    const rows = speechLengthByPhase([
      debate([
        { sender: "User", text: words(100), phase: "Opening Statements" },
        { sender: "Bot", text: words(80), phase: "Opening Statements" },
        { sender: "User", text: words(30), phase: "Closing Statements" },
        { sender: "Judge", text: words(500), phase: "Closing Statements" },
      ]),
      debate([
        { sender: "User", text: words(51), phase: "Opening Statements" },
        { sender: "Socrates", text: words(41), phase: "Opening Statements" },
      ]),
    ]);
    expect(rows).toEqual([
      { phase: "Opening Statements", yourSpeeches: 2, yourAverageWords: 76, opponentSpeeches: 2, opponentAverageWords: 61 },
      { phase: "Closing Statements", yourSpeeches: 1, yourAverageWords: 30, opponentSpeeches: 0, opponentAverageWords: 0 },
    ]);
  });

  it("files lines without a phase under one label and leaves out phases you never spoke in", () => {
    const rows = speechLengthByPhase([
      debate([
        { sender: "User", text: words(10) },
        { sender: "Bot", text: words(20), phase: "  " },
        { sender: "Bot", text: words(40), phase: "Cross-Examination" },
      ]),
    ]);
    expect(rows).toEqual([{ phase: UNLABELLED_PHASE, yourSpeeches: 1, yourAverageWords: 10, opponentSpeeches: 1, opponentAverageWords: 20 }]);
  });

  it("skips blank and malformed lines and transcripts", () => {
    const rows = speechLengthByPhase([
      debate([
        { sender: "User", text: "   ", phase: "Opening" },
        { sender: "User", text: 42, phase: "Opening" },
        null as never,
      ]),
      { history: "not an array" } as never,
      null as never,
    ]);
    expect(rows).toEqual([]);
    expect(speechLengthByPhase([])).toEqual([]);
  });
});
