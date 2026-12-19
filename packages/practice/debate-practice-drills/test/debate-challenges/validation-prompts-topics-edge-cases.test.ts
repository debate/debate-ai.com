import { describe, expect, it } from "vite-plus/test";

import { AI_SPEECH_WORDS, aiSpeechPrompt, judgePrompt, parseJudgeReply } from "../../src/debate-challenges/prompts";
import { buildChallengeTopics, challengeTopicLabel, seasonLabel, topicsForYear } from "../../src/debate-challenges/topics";
import {
  isAiLevel,
  isChallengeFormat,
  isChallengeSide,
  parseChallengeUpdate,
  parseNewDebateChallenge,
  readStoredSpeeches,
} from "../../src/debate-challenges/validation";
import {
  MAX_CHALLENGE_NOTE_LENGTH,
  MAX_CHALLENGE_TOPIC_LENGTH,
  type ChallengeSpeech,
} from "../../src/debate-challenges/types";
import { boostForStreak, formatBoost, rewardActivities, summarizeChallenges, type FinishedChallenge } from "../../src/debate-challenges/rewards";

const base = { opponentId: "bob", format: "pf", topic: "Resolved: x.", side: "aff" };

describe("type guards", () => {
  it("accepts only listed formats, AI levels and sides", () => {
    expect(isChallengeFormat("worlds")).toBe(true);
    expect(isChallengeFormat("chess")).toBe(false);
    expect(isChallengeFormat(3)).toBe(false);
    expect(isAiLevel("champion")).toBe(true);
    expect(isAiLevel("legend")).toBe(false);
    expect(isAiLevel(undefined)).toBe(false);
    expect(isChallengeSide("neg")).toBe(true);
    expect(isChallengeSide("both")).toBe(false);
  });
});

describe("parseNewDebateChallenge errors", () => {
  it("names the first thing wrong", () => {
    expect(parseNewDebateChallenge(undefined)).toEqual({ ok: false, error: "Invalid challenge." });
    expect(parseNewDebateChallenge("x")).toEqual({ ok: false, error: "Invalid challenge." });
    expect(parseNewDebateChallenge({ ...base, opponentId: 5 })).toEqual({ ok: false, error: "Pick who to challenge." });
    expect(parseNewDebateChallenge({ ...base, opponentId: "   " })).toEqual({ ok: false, error: "Pick who to challenge." });
    expect(parseNewDebateChallenge({ ...base, format: "x" })).toEqual({ ok: false, error: "Pick a format." });
    expect(parseNewDebateChallenge({ ...base, side: "x" })).toEqual({ ok: false, error: "Pick a side." });
    expect(parseNewDebateChallenge({ ...base, topic: 4 })).toEqual({ ok: false, error: "Pick or write a resolution." });
    expect(parseNewDebateChallenge({ ...base, topic: "  " })).toEqual({ ok: false, error: "Pick or write a resolution." });
    expect(parseNewDebateChallenge({ ...base, topic: "y".repeat(MAX_CHALLENGE_TOPIC_LENGTH + 1) })).toEqual({
      ok: false,
      error: `The resolution can be at most ${MAX_CHALLENGE_TOPIC_LENGTH} characters.`,
    });
    expect(parseNewDebateChallenge({ ...base, note: "n".repeat(MAX_CHALLENGE_NOTE_LENGTH + 1) })).toEqual({
      ok: false,
      error: `The note can be at most ${MAX_CHALLENGE_NOTE_LENGTH} characters.`,
    });
    expect(parseNewDebateChallenge({ ...base, opponentId: "ai", aiLevel: "legend" })).toEqual({ ok: false, error: "Pick an AI level." });
  });

  it("measures the resolution after collapsing whitespace", () => {
    const spaced = `Resolved:${" ".repeat(10)}x`;
    expect(parseNewDebateChallenge({ ...base, topic: spaced }).ok).toBe(true);
    expect(parseNewDebateChallenge({ ...base, topic: "y".repeat(MAX_CHALLENGE_TOPIC_LENGTH) }).ok).toBe(true);
  });
});

describe("parseNewDebateChallenge values", () => {
  it("keeps a given AI level, trims the note, ignores a level against a person, and passes the speech through", () => {
    const ai = parseNewDebateChallenge({ ...base, opponentId: " ai ", aiLevel: "champion", note: "  gl  ", speech: "Opening" });
    expect(ai).toEqual({
      ok: true,
      value: { opponentId: "ai", vsAi: true, aiLevel: "champion", format: "pf", topic: "Resolved: x.", side: "aff", speech: "Opening", note: "gl" },
    });
    const human = parseNewDebateChallenge({ ...base, aiLevel: "champion", speech: 12, note: 9 });
    expect(human.ok && human.value).toMatchObject({ vsAi: false, aiLevel: null, speech: "", note: "" });
  });
});

describe("parseChallengeUpdate", () => {
  it("accepts every action and defaults the text", () => {
    for (const action of ["speak", "decline", "cancel", "concede", "claim"]) {
      expect(parseChallengeUpdate({ action })).toEqual({ ok: true, value: { action, text: "" } });
    }
    expect(parseChallengeUpdate({ action: "speak", text: 5 })).toEqual({ ok: true, value: { action: "speak", text: "" } });
  });

  it("rejects non-objects and unknown actions", () => {
    expect(parseChallengeUpdate(null)).toEqual({ ok: false, error: "Invalid update." });
    expect(parseChallengeUpdate("speak")).toEqual({ ok: false, error: "Invalid update." });
    expect(parseChallengeUpdate({})).toEqual({ ok: false, error: "Unknown action." });
    expect(parseChallengeUpdate({ action: 1 })).toEqual({ ok: false, error: "Unknown action." });
  });
});

describe("readStoredSpeeches", () => {
  it("returns nothing for empty or non-list JSON", () => {
    expect(readStoredSpeeches(null)).toEqual([]);
    expect(readStoredSpeeches(undefined)).toEqual([]);
    expect(readStoredSpeeches("")).toEqual([]);
    expect(readStoredSpeeches('{"side":"aff"}')).toEqual([]);
    expect(readStoredSpeeches("123")).toEqual([]);
  });

  it("keeps a null author when it isn't a string and drops entries missing text or a time", () => {
    const raw = JSON.stringify([
      { side: "neg", authorId: null, text: "AI", submittedAt: 2 },
      { side: "aff", authorId: 7, text: "numeric author", submittedAt: 3 },
      { side: "aff", text: 1, submittedAt: 4 },
      { side: "aff", text: "no time" },
      "string",
    ]);
    expect(readStoredSpeeches(raw)).toEqual([
      { side: "neg", authorId: null, text: "AI", submittedAt: 2 },
      { side: "aff", authorId: null, text: "numeric author", submittedAt: 3 },
    ]);
  });
});

describe("topics", () => {
  it("builds one option for policy and NDT topics, with fallbacks for missing names", () => {
    const entry = { year: 2025, policy_topic: "Resolved: policy.", ndt_topic: "Resolved: ndt.", ndt_topic_name: "  Named  ", ndt_topic_emoji: "🎓" };
    expect(topicsForYear(entry as never, "policy")).toEqual([
      { key: "policy-2025-0", format: "policy", season: "2024-25", name: "Policy topic", emoji: undefined, text: "Resolved: policy." },
    ]);
    expect(topicsForYear(entry as never, "ndt")).toEqual([
      { key: "ndt-2025-0", format: "ndt", season: "2024-25", name: "Named", emoji: "🎓", text: "Resolved: ndt." },
    ]);
    expect(topicsForYear({ year: 2025 } as never, "policy")).toEqual([]);
    expect(topicsForYear({ year: 2025 } as never, "ndt")).toEqual([]);
  });

  it("falls back to numbered names for unnamed LD and PF topics and skips blank ones", () => {
    const entry = {
      year: 2026,
      ld_topics: [{ topic: "Resolved: ld one." }, { topic: "   " }, { topic: "Resolved: ld two.", topic_name: "Two", start_month: " January ", emoji: "✨" }, null],
      pf_topics: [{ topic: "Resolved: pf." }],
    };
    const ld = topicsForYear(entry as never, "ld");
    expect(ld.map((topic) => [topic.key, topic.name])).toEqual([
      ["ld-2026-0", "LD topic 1"],
      ["ld-2026-1", "Two"],
    ]);
    expect(ld[1]).toMatchObject({ month: "January", emoji: "✨", season: "2025-26" });
    expect(ld[0]?.month).toBeUndefined();
    expect(topicsForYear(entry as never, "pf")[0]?.name).toBe("PF topic 1");
  });

  it("returns nothing for formats without topics, a missing list or a bad year", () => {
    expect(topicsForYear({ year: 2026, pf_topics: [{ topic: "x" }] } as never, "parli")).toEqual([]);
    expect(topicsForYear({ year: 2026, pf_topics: [{ topic: "x" }] } as never, "worlds")).toEqual([]);
    expect(topicsForYear({ year: 2026 } as never, "ld")).toEqual([]);
    expect(topicsForYear({ year: 2026, ld_topics: "nope" } as never, "ld")).toEqual([]);
    expect(topicsForYear({ year: "abc", pf_topics: [{ topic: "x" }] } as never, "pf")).toEqual([]);
  });

  it("sorts years newest first and labels months and emoji only when present", () => {
    const built = buildChallengeTopics(
      [
        { year: 2021, pf_topics: [{ topic: "old" }] },
        { year: 2023, pf_topics: [{ topic: "new" }] },
        { year: 2022, pf_topics: [{ topic: "mid" }] },
      ] as never,
      "pf",
    );
    expect(built.map((topic) => topic.text)).toEqual(["new", "mid", "old"]);
    expect(challengeTopicLabel(built[0]!)).toBe("2022-23 · PF topic 1");
    expect(challengeTopicLabel({ ...built[0]!, emoji: "💾", month: "September" })).toBe("2022-23 · Sep · 💾 PF topic 1");
    expect(seasonLabel(2010)).toBe("2009-10");
  });
});

describe("prompts", () => {
  const speeches = (count: number): ChallengeSpeech[] =>
    Array.from({ length: count }, (_, i) => ({ side: i % 2 === 0 ? "aff" : "neg", authorId: "a", text: `  Speech ${i + 1}  `, submittedAt: i }));
  const round = (count: number) => ({ format: "ld" as const, topic: "Resolved: t.", speeches: speeches(count) });

  it("asks for the right speech and side at each point of the round", () => {
    const opening = aiSpeechPrompt(round(0), "novice");
    expect(opening).toContain("Your side: Affirmative (for the resolution).");
    expect(opening).toContain("Write the Affirmative constructive. Lay out your case");
    expect(opening).toContain("(No speeches yet.)");
    expect(opening).toContain("first-year novice");
    expect(opening).toContain("Lincoln-Douglas");
    expect(opening).toContain(`under ${AI_SPEECH_WORDS} words`);

    const rebuttal = aiSpeechPrompt(round(2), "varsity");
    expect(rebuttal).toContain("Write the Affirmative rebuttal. Answer the other side's arguments");
    expect(rebuttal).toContain("solid varsity debater");
    expect(rebuttal).toContain("### Affirmative constructive\nSpeech 1\n\n### Negative constructive\nSpeech 2");

    expect(aiSpeechPrompt(round(3), "champion")).toContain("Your side: Negative (against the resolution).");
  });

  it("falls back to a generic rebuttal when every speech is already in, and labels extras", () => {
    const prompt = aiSpeechPrompt(round(5), "varsity");
    expect(prompt).toContain("Write the Rebuttal.");
    expect(prompt).toContain("### Speech 5\nSpeech 5");
  });

  it("gives the judge the whole trimmed transcript", () => {
    const prompt = judgePrompt(round(4));
    expect(prompt).toContain("Lincoln-Douglas");
    expect(prompt).toContain("### Negative rebuttal\nSpeech 4");
    expect(prompt).toContain("not your own views");
  });

  it("reads the judge's reply from JSON, from text, and gives up on neither", () => {
    expect(parseJudgeReply('{"winner":" Aff ","reason":"  Clear.  "}')).toEqual({ winner: "aff", reason: "Clear." });
    expect(parseJudgeReply('{"winner":"neg"}')).toEqual({ winner: "neg", reason: "" });
    expect(parseJudgeReply('{"winner":"neg","reason":4}')).toEqual({ winner: "neg", reason: "" });
    expect(parseJudgeReply('{"winner":"tie","reason":"x"}')).toBeNull();
    expect(parseJudgeReply('{"winner": 3}')).toBeNull();
    expect(parseJudgeReply('{not valid json} but winner: neg')).toMatchObject({ winner: "neg" });
    const long = `Winner = AFF ${"z".repeat(3000)}`;
    const plain = parseJudgeReply(long);
    expect(plain?.winner).toBe("aff");
    expect(plain?.reason).toHaveLength(2000);
    expect(parseJudgeReply('"winner" - neg')?.winner).toBe("neg");
    expect(parseJudgeReply("")).toBeNull();
  });
});

describe("rewards edge cases", () => {
  let n = 0;
  const finished = (extra: Partial<FinishedChallenge>): FinishedChallenge => {
    n += 1;
    return { id: `c${n}`, format: "pf", vsAi: false, aiLevel: null, viewerSide: "aff", winnerSide: "aff", decisionMethod: "judge", completedAt: 100, claimed: false, ...extra };
  };

  it("breaks completedAt ties by id so a reward never moves", () => {
    const a = finished({ id: "a", winnerSide: "aff" });
    const b = finished({ id: "b", winnerSide: "aff" });
    const { rewards } = summarizeChallenges([b, a]);
    expect(rewards.get("a")?.boost).toBe(1);
    expect(rewards.get("b")?.boost).toBe(1.5);
  });

  it("carries the claimed flag, and pays a loss by concession the played XP", () => {
    const lost = finished({ winnerSide: "neg", decisionMethod: "concession", claimed: true });
    expect(summarizeChallenges([lost]).rewards.get(lost.id)).toEqual({ xp: 20, won: false, boost: 1, claimed: true });
  });

  it("tracks wins per format, champion AI wins and player wins separately", () => {
    const wins = [
      ...Array.from({ length: 5 }, () => finished({ format: "pf" })),
      finished({ format: "ld", vsAi: true, aiLevel: "varsity" }),
      finished({ format: "policy", vsAi: true, aiLevel: "champion" }),
    ];
    const earned = (list: FinishedChallenge[]) => summarizeChallenges(list).trophies.filter((t) => t.earned).map((t) => t.id);
    expect(earned(wins)).toEqual(expect.arrayContaining(["format-master", "all-rounder", "beat-the-ai", "people-person", "on-fire", "hat-trick"]));
    expect(earned(wins.slice(5, 6))).toEqual(["first-win"]);
    expect(earned(wins.slice(0, 2))).toEqual(["first-win"]);
    expect(earned(wins.slice(0, 4))).not.toContain("format-master");
  });

  it("earns the volume trophies at 10 played, 10 and 25 wins", () => {
    const wins = Array.from({ length: 25 }, (_, i) => finished({ completedAt: i, winnerSide: i % 5 === 4 ? "neg" : "aff" }));
    const earned = summarizeChallenges(wins).trophies.filter((t) => t.earned).map((t) => t.id);
    expect(earned).toContain("iron-debater");
    expect(earned).toContain("ten-wins");
    expect(earned).not.toContain("twenty-five-wins");
    const many = Array.from({ length: 25 }, (_, i) => finished({ completedAt: i }));
    expect(summarizeChallenges(many).trophies.find((t) => t.id === "twenty-five-wins")?.earned).toBe(true);
    expect(summarizeChallenges(many).stats).toMatchObject({ currentStreak: 25, nextBoost: 3 });
  });

  it("splits reward activities into played, won and boost units", () => {
    expect(rewardActivities({ xp: 60, won: true, boost: 1 })).toEqual([
      { kind: "challenge_played", count: 1 },
      { kind: "challenge_won", count: 1 },
    ]);
    expect(rewardActivities({ xp: 140, won: true, boost: 3 })).toEqual([
      { kind: "challenge_played", count: 1 },
      { kind: "challenge_won", count: 1 },
      { kind: "challenge_boost", count: 8 },
    ]);
    expect(rewardActivities({ xp: 0, won: true, boost: 3 })).toEqual([]);
    expect(boostForStreak(0)).toBe(1);
    expect(formatBoost(3)).toBe("3×");
    expect(formatBoost(1)).toBe("1×");
  });
});
