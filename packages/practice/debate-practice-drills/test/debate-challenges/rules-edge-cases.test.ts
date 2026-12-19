import { describe, expect, it } from "vite-plus/test";

import {
  applyAiSpeech,
  applyChallengeMove,
  applyJudgeDecision,
  availableMoves,
  createChallengeRound,
  isVsAi,
  nextSpeech,
  playerFor,
  settleOverdue,
  sideOf,
  turnOf,
  CHALLENGE_MOVES,
  type ChallengeRoundState,
} from "../../src/debate-challenges/rules";
import {
  AI_OPPONENT_ID,
  MAX_SPEECH_LENGTH,
  MIN_SPEECH_LENGTH,
  RESPONSE_WINDOW_SECONDS,
  aiPerson,
  challengeOptionLabel,
  CHALLENGE_FORMATS,
  otherSide,
} from "../../src/debate-challenges/types";

const NOW = 1_800_000_000;
const SPEECH = "x".repeat(MIN_SPEECH_LENGTH);

function state(side: "aff" | "neg", opponentId = "bob", speechCount = 0): ChallengeRoundState {
  const speeches = Array.from({ length: speechCount }, (_, i) => ({
    side: (i % 2 === 0 ? "aff" : "neg") as "aff" | "neg",
    authorId: i % 2 === (side === "aff" ? 0 : 1) ? "alice" : opponentId === AI_OPPONENT_ID ? null : opponentId,
    text: SPEECH,
    submittedAt: NOW + i,
  }));
  return {
    status: speechCount === 0 ? "pending" : speechCount >= 4 ? "judging" : speechCount === 1 && side === "aff" ? "pending" : "active",
    challengerId: "alice",
    opponentId,
    challengerSide: side,
    speeches,
    deadlineAt: speechCount >= 4 ? null : NOW + RESPONSE_WINDOW_SECONDS,
    winnerSide: null,
    decisionMethod: null,
    completedAt: null,
  };
}

describe("seats and turns", () => {
  it("knows who is on which side, whichever side the challenger took", () => {
    const aff = state("aff");
    expect(sideOf(aff, "alice")).toBe("aff");
    expect(sideOf(aff, "bob")).toBe("neg");
    expect(sideOf(aff, "carol")).toBeNull();
    const neg = state("neg");
    expect(sideOf(neg, "alice")).toBe("neg");
    expect(sideOf(neg, "bob")).toBe("aff");
    expect(playerFor(neg, "neg")).toBe("alice");
    expect(playerFor(neg, "aff")).toBe("bob");
    expect(isVsAi(state("aff", AI_OPPONENT_ID))).toBe(true);
    expect(isVsAi(aff)).toBe(false);
  });

  it("walks the four speeches and then has none left", () => {
    expect([0, 1, 2, 3, 4].map((count) => nextSpeech({ speeches: new Array(count) })?.label ?? null)).toEqual([
      "Affirmative constructive",
      "Negative constructive",
      "Affirmative rebuttal",
      "Negative rebuttal",
      null,
    ]);
  });

  it("is nobody's turn when the round is judging or closed", () => {
    expect(turnOf(state("aff", "bob", 4))).toBeNull();
    expect(turnOf({ ...state("aff", "bob", 2), status: "complete" })).toBeNull();
    expect(turnOf({ ...state("aff", "bob", 2), status: "declined" })).toBeNull();
    expect(turnOf({ ...state("aff", "bob", 4), status: "active" })).toBeNull();
  });
});

describe("createChallengeRound", () => {
  it("explains why an Aff opening speech was refused", () => {
    const short = createChallengeRound({ challengerId: "a", opponentId: "b", challengerSide: "aff", openingSpeech: "too short" }, NOW);
    expect(short).toEqual({ ok: false, error: `Your opening speech: a speech needs at least ${MIN_SPEECH_LENGTH} characters.` });
    const long = createChallengeRound({ challengerId: "a", opponentId: "b", challengerSide: "aff", openingSpeech: "x".repeat(MAX_SPEECH_LENGTH + 1) }, NOW);
    expect(long.ok).toBe(false);
    expect(long.ok === false && long.error).toContain("at most 9,000 characters");
  });

  it("trims the opening speech, and a Neg challenger needs none", () => {
    const aff = createChallengeRound({ challengerId: "a", opponentId: "b", challengerSide: "aff", openingSpeech: `  ${SPEECH}  ` }, NOW);
    expect(aff.ok && aff.state.speeches[0]).toEqual({ side: "aff", authorId: "a", text: SPEECH, submittedAt: NOW });
    const neg = createChallengeRound({ challengerId: "a", opponentId: "b", challengerSide: "neg", openingSpeech: "ignored" }, NOW);
    expect(neg.ok && neg.state.speeches).toEqual([]);
    expect(neg.ok && neg.state).toMatchObject({ status: "pending", winnerSide: null, completedAt: null, deadlineAt: NOW + RESPONSE_WINDOW_SECONDS });
  });
});

describe("applyChallengeMove", () => {
  it("refuses outsiders for every move", () => {
    for (const move of CHALLENGE_MOVES) {
      expect(applyChallengeMove(state("aff", "bob", 1), "mallory", move, NOW, SPEECH)).toEqual({
        ok: false,
        status: 403,
        error: "You are not debating in this challenge.",
      });
    }
  });

  it("refuses speaking once the round is over", () => {
    const judging = state("aff", "bob", 4);
    expect(applyChallengeMove(judging, "bob", "speak", NOW, SPEECH)).toEqual({ ok: false, status: 409, error: "This round is over." });
    expect(applyChallengeMove({ ...judging, status: "complete" }, "alice", "speak", NOW, SPEECH)).toMatchObject({ ok: false, status: 409 });
  });

  it("refuses a speech out of turn with a reason, and a speech of the wrong length", () => {
    const active = state("aff", "bob", 2); // aff rebuttal: alice's turn
    expect(applyChallengeMove(active, "bob", "speak", NOW, SPEECH)).toEqual({ ok: false, status: 409, error: "It isn't your turn to speak." });
    expect(applyChallengeMove(active, "alice", "speak", NOW)).toMatchObject({ ok: false, status: 400 });
    expect(applyChallengeMove(active, "alice", "speak", NOW, "x".repeat(MAX_SPEECH_LENGTH + 1))).toMatchObject({ ok: false, status: 400 });
  });

  it("stores the trimmed speech under the right side and notifies the opponent only", () => {
    const result = applyChallengeMove(state("aff", "bob", 1), "bob", "speak", NOW + 5, `  ${SPEECH}  `);
    expect(result.ok && result.notify).toEqual(["alice"]);
    const next = (result as { next: ChallengeRoundState }).next;
    expect(next.speeches[1]).toEqual({ side: "neg", authorId: "bob", text: SPEECH, submittedAt: NOW + 5 });
    expect(next).toMatchObject({ status: "active", deadlineAt: NOW + 5 + RESPONSE_WINDOW_SECONDS });
  });

  it("sends the fourth speech to the judge and clears the clock", () => {
    const result = applyChallengeMove(state("aff", "bob", 3), "bob", "speak", NOW + 5, SPEECH);
    expect((result as { next: ChallengeRoundState }).next).toMatchObject({ status: "judging", deadlineAt: null });
  });

  it("declines only a pending challenge and stamps it", () => {
    expect(applyChallengeMove(state("aff", "bob", 2), "bob", "decline", NOW)).toEqual({
      ok: false,
      status: 409,
      error: "This challenge has already been answered.",
    });
    const declined = applyChallengeMove(state("neg"), "bob", "decline", NOW + 3);
    expect(declined).toMatchObject({ ok: true, notify: ["alice"], next: { status: "declined", deadlineAt: null, completedAt: NOW + 3 } });
  });

  it("cancels only a pending challenge, and notifies a human opponent", () => {
    expect(applyChallengeMove(state("aff", "bob", 2), "alice", "cancel", NOW)).toEqual({
      ok: false,
      status: 409,
      error: "Once answered, a round can only be conceded.",
    });
    expect(applyChallengeMove(state("neg"), "alice", "cancel", NOW + 3)).toMatchObject({
      ok: true,
      notify: ["bob"],
      next: { status: "cancelled", completedAt: NOW + 3 },
    });
  });

  it("concedes only an active round, to whichever side didn't concede", () => {
    expect(applyChallengeMove(state("neg"), "alice", "concede", NOW)).toEqual({
      ok: false,
      status: 409,
      error: "Only a round in progress can be conceded.",
    });
    expect(applyChallengeMove(state("aff", "bob", 4), "alice", "concede", NOW)).toMatchObject({ ok: false, status: 409 });
    const byOpponent = applyChallengeMove(state("aff", "bob", 2), "bob", "concede", NOW + 1);
    expect(byOpponent).toMatchObject({ ok: true, notify: ["alice"], next: { status: "complete", winnerSide: "aff", decisionMethod: "concession", deadlineAt: null, completedAt: NOW + 1 } });
    const byChallenger = applyChallengeMove(state("neg", "bob", 2), "alice", "concede", NOW);
    expect(byChallenger).toMatchObject({ ok: true, next: { winnerSide: "aff" } });
  });
});

describe("availableMoves", () => {
  it("offers whatever is legal for each person at each stage", () => {
    expect(availableMoves(state("aff", "bob", 2), "alice", NOW)).toEqual(["speak", "concede"]);
    expect(availableMoves(state("aff", "bob", 2), "bob", NOW)).toEqual(["concede"]);
    expect(availableMoves(state("neg"), "bob", NOW)).toEqual(["speak", "decline"]);
    expect(availableMoves(state("aff", "bob", 4), "alice", NOW)).toEqual([]);
    expect(availableMoves(state("aff", "bob", 2), "mallory", NOW)).toEqual([]);
  });
});

describe("the AI and the judge", () => {
  it("won't let the AI speak with blank text, out of turn, or when it isn't the opponent", () => {
    const aiTurn = state("aff", AI_OPPONENT_ID, 1);
    expect(applyAiSpeech(aiTurn, "   ", NOW)).toBeNull();
    expect(applyAiSpeech(state("aff", AI_OPPONENT_ID, 2), "My turn?", NOW)).toBeNull();
    expect(applyAiSpeech(state("aff", "bob", 1), "Hello", NOW)).toBeNull();
  });

  it("records the AI's speech with a null author and sends the round to the judge on the last one", () => {
    const next = applyAiSpeech(state("aff", AI_OPPONENT_ID, 3), "  Final rebuttal  ", NOW + 9);
    expect(next?.speeches[3]).toEqual({ side: "neg", authorId: null, text: "Final rebuttal", submittedAt: NOW + 9 });
    expect(next).toMatchObject({ status: "judging", deadlineAt: null });
    expect(applyAiSpeech(state("neg", AI_OPPONENT_ID), "AI aff constructive", NOW)?.speeches[0]).toMatchObject({ side: "aff", authorId: null });
  });

  it("doesn't notify the AI about a human's move", () => {
    const result = applyChallengeMove(state("aff", AI_OPPONENT_ID, 2), "alice", "concede", NOW);
    expect(result.ok && result.notify).toEqual([]);
  });

  it("only takes a judge decision while judging", () => {
    expect(applyJudgeDecision(state("aff", "bob", 2), "aff", NOW)).toBeNull();
    expect(applyJudgeDecision({ ...state("aff", "bob", 4), status: "complete" }, "aff", NOW)).toBeNull();
    expect(applyJudgeDecision(state("aff", "bob", 4), "neg", NOW)).toMatchObject({ winnerSide: "neg", decisionMethod: "judge" });
  });
});

describe("settleOverdue", () => {
  it("does nothing without a clock, or before the deadline, or when no one is on turn", () => {
    expect(settleOverdue({ ...state("aff", "bob", 2), deadlineAt: null }, NOW + 1e9)).toBeNull();
    expect(settleOverdue(state("aff", "bob", 2), NOW + RESPONSE_WINDOW_SECONDS - 1)).toBeNull();
    expect(settleOverdue({ ...state("aff", "bob", 4), deadlineAt: NOW }, NOW + 10)).toBeNull();
  });

  it("forfeits to the other side whichever debater was late", () => {
    const aliceLate = settleOverdue(state("aff", "bob", 2), NOW + RESPONSE_WINDOW_SECONDS);
    expect(aliceLate).toMatchObject({ status: "complete", winnerSide: "neg", decisionMethod: "forfeit", deadlineAt: null, completedAt: NOW + RESPONSE_WINDOW_SECONDS });
    const bobLate = settleOverdue(state("aff", "bob", 3), NOW + RESPONSE_WINDOW_SECONDS);
    expect(bobLate).toMatchObject({ winnerSide: "aff", decisionMethod: "forfeit" });
  });

  it("expires an unanswered challenge on either side without declaring a winner", () => {
    const expired = settleOverdue(state("neg"), NOW + RESPONSE_WINDOW_SECONDS + 5);
    expect(expired).toMatchObject({ status: "expired", winnerSide: null, decisionMethod: null, completedAt: NOW + RESPONSE_WINDOW_SECONDS + 5 });
  });
});

describe("shared types helpers", () => {
  it("labels the AI by level, defaulting to Varsity", () => {
    expect(aiPerson("novice")).toEqual({ id: AI_OPPONENT_ID, name: "AI opponent (Novice)", imageUrl: null });
    expect(aiPerson("champion").name).toBe("AI opponent (Champion)");
    expect(aiPerson("legend" as never).name).toBe("AI opponent (Varsity)");
  });

  it("labels options and falls back to the id", () => {
    expect(challengeOptionLabel(CHALLENGE_FORMATS, "ld")).toBe("Lincoln-Douglas");
    expect(challengeOptionLabel(CHALLENGE_FORMATS, "chess")).toBe("chess");
  });

  it("flips sides", () => {
    expect(otherSide("aff")).toBe("neg");
    expect(otherSide("neg")).toBe("aff");
  });
});
