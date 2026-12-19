/**
 * @fileoverview Edge and error paths of the Practice Partners pure modules:
 * validation type errors, the challenge-action guards, token decoding and the
 * weighted match draw.
 */

import { describe, expect, it } from "vite-plus/test";

import {
  CHALLENGE_ACTIONS,
  applyChallengeAction,
  challengeNotificationTitle,
  challengeState,
  isChallengeAction,
  type ChallengeState,
} from "../../src/practice-partners/challenge-actions";
import { pickPracticeMatch, practiceMatch } from "../../src/practice-partners/match";
import { matchTokenSecret, openMatchToken, sealMatchToken } from "../../src/practice-partners/match-token";
import {
  DEFAULT_PRACTICE_PROFILE,
  optionLabel,
  PRACTICE_FORMATS,
  type PracticeChallenge,
  type PracticePreferences,
} from "../../src/practice-partners/types";
import {
  isPracticeFormat,
  parseNewChallenge,
  parseProfile,
  readStoredCoaching,
  readStoredPreferences,
  storedPreferences,
} from "../../src/practice-partners/validation";

const validProfile = { asCompetitor: true, formats: ["pf"], styles: [], speed: "fast", level: "varsity" };

describe("parseProfile edge cases", () => {
  it("treats a missing body as an empty draft that still needs a speed", () => {
    expect(parseProfile(undefined)).toEqual({ ok: false, error: "Pick a speed you're comfortable with." });
    expect(parseProfile(null)).toEqual({ ok: false, error: "Pick a speed you're comfortable with." });
  });

  it("requires a known level once the speed is valid", () => {
    expect(parseProfile({ speed: "fast" })).toEqual({ ok: false, error: "Pick your experience level." });
    expect(parseProfile({ speed: "fast", level: "emeritus" })).toEqual({
      ok: false,
      error: "Pick your experience level.",
    });
  });

  it("rejects lists that are not lists and ids that are not strings", () => {
    expect(parseProfile({ ...validProfile, formats: "pf" })).toEqual({ ok: false, error: "Formats must be a list." });
    expect(parseProfile({ ...validProfile, styles: {} })).toEqual({ ok: false, error: "Styles must be a list." });
    expect(parseProfile({ ...validProfile, formats: [7] })).toEqual({ ok: false, error: "Unknown formats: 7." });
    expect(parseProfile({ ...validProfile, styles: ["nope"] })).toEqual({ ok: false, error: "Unknown styles: nope." });
  });

  it("treats null lists and text as empty", () => {
    const parsed = parseProfile({
      ...validProfile,
      asCompetitor: false,
      formats: null,
      styles: null,
      availability: null,
      note: null,
    });
    expect(parsed).toMatchObject({ ok: true, value: { formats: [], styles: [], availability: "", note: "" } });
  });

  it("rejects non-string text and over-long availability, note and coaching details", () => {
    expect(parseProfile({ ...validProfile, availability: 5 })).toEqual({
      ok: false,
      error: "Availability must be text.",
    });
    expect(parseProfile({ ...validProfile, availability: "x".repeat(141) })).toEqual({
      ok: false,
      error: "Availability is limited to 140 characters.",
    });
    expect(parseProfile({ ...validProfile, note: "x".repeat(501) })).toEqual({
      ok: false,
      error: "Your note is limited to 500 characters.",
    });
    expect(parseProfile({ ...validProfile, asCoach: true, coachingDetails: "x".repeat(1001) })).toEqual({
      ok: false,
      error: "Coaching details is limited to 1000 characters.",
    });
  });

  it("asks for coaching details in the voice of the role that is on", () => {
    const coach = parseProfile({ ...validProfile, asCoach: true });
    const team = parseProfile({ ...validProfile, seeksCoach: true });
    expect(coach).toMatchObject({ ok: false, error: expect.stringContaining("what you offer") });
    expect(team).toMatchObject({ ok: false, error: expect.stringContaining("what your team needs") });
  });

  it("accepts a coaching-only signup with details", () => {
    expect(
      parseProfile({ ...validProfile, asCompetitor: false, seeksCoach: true, coachingDetails: " email me " }),
    ).toMatchObject({ ok: true, value: { seeksCoach: true, asCoach: false, coachingDetails: "email me" } });
  });
});

describe("stored profile reading", () => {
  it("reads non-object JSON as the defaults", () => {
    for (const json of ["null", "42", '"text"', "not json"]) {
      expect(readStoredPreferences(json)).toEqual({
        formats: [],
        styles: [],
        speed: DEFAULT_PRACTICE_PROFILE.speed,
        level: DEFAULT_PRACTICE_PROFILE.level,
        availability: "",
        note: "",
      });
      expect(readStoredCoaching(json)).toEqual({ asCoach: false, seeksCoach: false, coachingDetails: "" });
    }
  });

  it("falls back per field when a stored value has the wrong type", () => {
    const prefs = readStoredPreferences(
      JSON.stringify({ formats: "pf", styles: ["critiques", 3, "retired"], speed: 9, level: "ghost", availability: 1, note: [] }),
    );
    expect(prefs).toMatchObject({ formats: [], styles: ["critiques"], speed: "moderate", level: "novice", availability: "", note: "" });
  });

  it("only trusts strict booleans and string details for coaching", () => {
    expect(readStoredCoaching(JSON.stringify({ asCoach: "yes", seeksCoach: true, coachingDetails: 4 }))).toEqual({
      asCoach: false,
      seeksCoach: true,
      coachingDetails: "",
    });
  });

  it("writes the coaching keys when any one coaching field is given", () => {
    const base: PracticePreferences = { formats: ["pf"], styles: [], speed: "fast", level: "jv", availability: "", note: "" };
    expect(JSON.parse(storedPreferences({ ...base, seeksCoach: true }))).toMatchObject({
      asCoach: false,
      seeksCoach: true,
      coachingDetails: "",
    });
    expect(JSON.parse(storedPreferences({ ...base, coachingDetails: "hi" }))).toMatchObject({ coachingDetails: "hi" });
    expect(JSON.parse(storedPreferences(base))).not.toHaveProperty("asCoach");
  });
});

describe("parseNewChallenge edge cases", () => {
  const NOW = 1_800_000_000;
  const good = { opponentId: "bob", format: "pf", topic: "Resolved: X" };

  it("needs an opponent", () => {
    expect(parseNewChallenge(undefined, NOW)).toEqual({ ok: false, error: "Pick someone to challenge." });
    expect(parseNewChallenge({ ...good, opponentId: "" }, NOW)).toEqual({ ok: false, error: "Pick someone to challenge." });
    expect(parseNewChallenge({ ...good, opponentId: 4 }, NOW)).toEqual({ ok: false, error: "Pick someone to challenge." });
  });

  it("reads an empty or null judge as no judge, and rejects a non-string judge", () => {
    expect(parseNewChallenge({ ...good, judgeId: "" }, NOW)).toMatchObject({ ok: true, value: { judgeId: null } });
    expect(parseNewChallenge({ ...good, judgeId: null }, NOW)).toMatchObject({ ok: true, value: { judgeId: null } });
    expect(parseNewChallenge({ ...good, judgeId: "jen" }, NOW)).toMatchObject({ ok: true, value: { judgeId: "jen" } });
    expect(parseNewChallenge({ ...good, judgeId: 3 }, NOW)).toEqual({ ok: false, error: "That judge could not be found." });
  });

  it("rejects over-long topics and messages, and a non-text topic", () => {
    expect(parseNewChallenge({ ...good, topic: "x".repeat(201) }, NOW)).toEqual({
      ok: false,
      error: "The resolution is limited to 200 characters.",
    });
    expect(parseNewChallenge({ ...good, topic: 5 }, NOW)).toEqual({ ok: false, error: "The resolution must be text." });
    expect(parseNewChallenge({ ...good, topic: "   " }, NOW)).toMatchObject({ ok: false, error: expect.stringContaining("Name the resolution") });
    expect(parseNewChallenge({ ...good, message: "x".repeat(501) }, NOW)).toEqual({
      ok: false,
      error: "Your message is limited to 500 characters.",
    });
  });

  it("validates the proposed time: integer, within the grace window and the season", () => {
    expect(parseNewChallenge({ ...good, proposedAt: "soon" }, NOW)).toEqual({
      ok: false,
      error: "That start time could not be read.",
    });
    expect(parseNewChallenge({ ...good, proposedAt: NOW + 0.5 }, NOW)).toEqual({
      ok: false,
      error: "That start time could not be read.",
    });
    expect(parseNewChallenge({ ...good, proposedAt: NOW - 3 * 3600 }, NOW)).toEqual({
      ok: false,
      error: "Pick a start time that hasn't passed.",
    });
    expect(parseNewChallenge({ ...good, proposedAt: NOW + 181 * 86_400 }, NOW)).toEqual({
      ok: false,
      error: "Pick a start time within the next six months.",
    });
    expect(parseNewChallenge({ ...good, proposedAt: String(NOW + 3600) }, NOW)).toMatchObject({
      ok: true,
      value: { proposedAt: NOW + 3600 },
    });
    expect(parseNewChallenge({ ...good, proposedAt: "" }, NOW)).toMatchObject({ ok: true, value: { proposedAt: null } });
  });

  it("checks formats with isPracticeFormat", () => {
    expect(isPracticeFormat("pf")).toBe(true);
    expect(isPracticeFormat("chess")).toBe(false);
    expect(isPracticeFormat(undefined)).toBe(false);
  });
});

describe("challenge actions: guards and helpers", () => {
  const accepted: ChallengeState = {
    status: "accepted",
    challengerId: "alice",
    opponentId: "bob",
    judgeId: null,
    judgeStatus: null,
  };

  it("recognises only the known action names", () => {
    for (const action of CHALLENGE_ACTIONS) expect(isChallengeAction(action)).toBe(true);
    expect(isChallengeAction("delete")).toBe(false);
    expect(isChallengeAction(undefined)).toBe(false);
  });

  it("only lets the debaters call a round off, and not the opponent of a pending one", () => {
    expect(applyChallengeAction(accepted, "zed", "cancel", false)).toMatchObject({ ok: false, status: 403 });
    expect(applyChallengeAction({ ...accepted, status: "declined" }, "alice", "cancel", false)).toMatchObject({
      ok: false,
      status: 409,
      error: "This challenge is already closed.",
    });
    expect(applyChallengeAction({ ...accepted, status: "pending" }, "bob", "cancel", false)).toMatchObject({
      ok: false,
      status: 409,
      error: "Decline the challenge instead.",
    });
  });

  it("tells everyone but the actor when a round with a judge is called off", () => {
    const withJudge = { ...accepted, judgeId: "jen", judgeStatus: "confirmed" as const };
    expect(applyChallengeAction(withJudge, "bob", "cancel", false)).toEqual({
      ok: true,
      next: { ...withJudge, status: "cancelled" },
      notify: ["alice", "jen"],
    });
  });

  it("guards the judge answers: only the invited judge, only while live, only once", () => {
    const invited = { ...accepted, judgeId: "jen", judgeStatus: "invited" as const };
    expect(applyChallengeAction(invited, "alice", "confirm-judge", false)).toMatchObject({ ok: false, status: 403 });
    expect(applyChallengeAction({ ...invited, status: "cancelled" }, "jen", "decline-judge", false)).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(
      applyChallengeAction({ ...invited, judgeStatus: "confirmed" }, "jen", "confirm-judge", false),
    ).toMatchObject({ ok: false, status: 409, error: "You have already answered this invitation." });
    expect(applyChallengeAction(invited, "jen", "decline-judge", false)).toEqual({
      ok: true,
      next: { ...invited, judgeId: null, judgeStatus: null },
      notify: ["alice"],
    });
    expect(applyChallengeAction(invited, "jen", "confirm-judge", false)).toMatchObject({
      ok: true,
      next: { judgeStatus: "confirmed" },
      notify: ["alice", "bob"],
    });
  });

  it("guards stepping down as judge", () => {
    const confirmed = { ...accepted, judgeId: "jen", judgeStatus: "confirmed" as const };
    expect(applyChallengeAction(confirmed, "alice", "withdraw-judge", false)).toMatchObject({ ok: false, status: 403 });
    expect(applyChallengeAction({ ...confirmed, status: "declined" }, "jen", "withdraw-judge", false)).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(
      applyChallengeAction({ ...confirmed, judgeStatus: "invited" }, "jen", "withdraw-judge", false),
    ).toMatchObject({ ok: false, status: 409, error: "Answer the invitation instead." });
    expect(applyChallengeAction(confirmed, "jen", "withdraw-judge", false)).toEqual({
      ok: true,
      next: { ...confirmed, judgeId: null, judgeStatus: null },
      notify: ["alice", "bob"],
    });
  });

  it("guards volunteering to judge", () => {
    expect(applyChallengeAction(accepted, "alice", "volunteer-judge", true)).toMatchObject({ ok: false, status: 403 });
    expect(applyChallengeAction(accepted, "zed", "volunteer-judge", false)).toMatchObject({ ok: false, status: 403 });
    expect(applyChallengeAction({ ...accepted, status: "pending" }, "zed", "volunteer-judge", true)).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(applyChallengeAction({ ...accepted, judgeId: "jen" }, "zed", "volunteer-judge", true)).toMatchObject({
      ok: false,
      status: 409,
      error: "This round already has a judge.",
    });
    expect(applyChallengeAction(accepted, "zed", "volunteer-judge", true)).toEqual({
      ok: true,
      next: { ...accepted, judgeId: "zed", judgeStatus: "confirmed" },
      notify: ["alice", "bob"],
    });
  });

  it("reads a board challenge into rule state", () => {
    const person = (id: string) => ({ id, name: id, imageUrl: null });
    const challenge = {
      status: "accepted",
      challenger: person("alice"),
      opponent: person("bob"),
      judge: person("jen"),
      judgeStatus: "confirmed",
    } as unknown as PracticeChallenge;
    expect(challengeState(challenge)).toEqual({
      status: "accepted",
      challengerId: "alice",
      opponentId: "bob",
      judgeId: "jen",
      judgeStatus: "confirmed",
    });
    expect(challengeState({ ...challenge, judge: null, judgeStatus: null })).toMatchObject({ judgeId: null });
  });

  it("words a notification for every action, naming the actor", () => {
    const titles = CHALLENGE_ACTIONS.map((action) => challengeNotificationTitle(action, "Ana"));
    expect(titles).toHaveLength(7);
    expect(new Set(titles).size).toBe(7);
    for (const title of titles) expect(title).toContain("Ana");
    expect(challengeNotificationTitle("accept", "Ana")).toBe("Ana accepted your practice challenge");
  });
});

describe("match tokens: decoding edge cases", () => {
  const NOW = 1_800_000_000;

  it("rejects over-long tokens, bad base64 length, and payloads too short to hold an IV", async () => {
    expect(await openMatchToken("s", "A".repeat(1025), "v", NOW)).toBeNull();
    expect(await openMatchToken("s", "AAAAA", "v", NOW)).toBeNull();
    expect(await openMatchToken("s", "AAAA", "v", NOW)).toBeNull();
  });

  it("is url-safe: no padding or reserved characters", async () => {
    const token = await sealMatchToken("s", { viewerId: "v", opponentId: "o" }, NOW);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("uses the configured auth secret, falling back to the dev secret", () => {
    expect(matchTokenSecret((name) => (name === "BETTER_AUTH_SECRET" ? "real" : undefined))).toBe("real");
    expect(matchTokenSecret(() => undefined)).toBe("dev-secret-change-in-production");
    expect(matchTokenSecret(() => "")).toBe("dev-secret-change-in-production");
  });
});

describe("match scoring edge cases", () => {
  const prefs = (over: Partial<PracticePreferences> = {}): PracticePreferences => ({
    formats: ["pf"],
    styles: ["critiques"],
    speed: "fast",
    level: "varsity",
    availability: "",
    note: "",
    ...over,
  });

  it("gives half credit for a neighbouring level and none further out, and labels Good vs none", () => {
    const base = practiceMatch(prefs(), prefs()).score;
    expect(practiceMatch(prefs(), prefs({ level: "college" })).score).toBe(base - 5);
    expect(practiceMatch(prefs(), prefs({ level: "novice" })).score).toBe(base - 10);
    const good = practiceMatch(prefs(), prefs({ formats: ["pf"], styles: ["theory"], speed: "moderate", level: "jv" }));
    expect(good.score).toBe(40 + 0 + 10 + 5);
    expect(good.label).toBe("Good match");
    const poor = practiceMatch(prefs(), prefs({ formats: ["ld"], styles: ["theory"], speed: "conversational", level: "novice" }));
    expect(poor.score).toBe(0);
    expect(poor.label).toBeNull();
  });

  it("never lands on an empty pool and falls back to the last candidate when the roll runs off the end", () => {
    expect(pickPracticeMatch(prefs(), [])).toBeNull();
    const a = prefs({ level: "novice" });
    const b = prefs({ level: "college" });
    const top = pickPracticeMatch(prefs(), [a, b], () => 0);
    expect(top!.candidate).toBe(b);
    expect(pickPracticeMatch(prefs(), [a, b], () => 1)!.candidate).toBe(a);
  });
});

describe("optionLabel", () => {
  it("returns the label, or the id when the option was retired", () => {
    expect(optionLabel(PRACTICE_FORMATS, "pf")).toBe("Public Forum");
    expect(optionLabel(PRACTICE_FORMATS, "retired")).toBe("retired");
  });
});
