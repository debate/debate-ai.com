/**
 * Pure ballotRules helpers for side lock, status, topic, scoring blocks,
 * and setting text — the pieces Debate AI's Workers ballot UI reads directly.
 */
import { describe, expect, it } from "vite-plus/test";
import {
  ballotStatus,
  ballotTopic,
  ballotTimers,
  chairLabel,
  isChair,
  plainText,
  pointsScoring,
  ranksScoring,
  roundLabel,
  rulesText,
  savedWinner,
  settingLines,
  sideLock,
  winlossScoring,
} from "../src/indexcards/api/services/ballots/ballotRules.js";

describe("plainText / settingLines", () => {
  it("decodes HTML into readable text and keeps link text", () => {
    expect(plainText("<p>Hello&nbsp;<a href='https://x'>world</a></p>")).toMatch(/Hello\s+world/);
  });

  it("splits editor settings on ... and drops empty lines", () => {
    expect(settingLines(undefined)).toEqual([]);
    expect(settingLines("0")).toEqual([]);
    expect(settingLines("<p>Aff ... Neg</p><p></p><p>Solo line</p>")).toEqual([
      ["Aff", "Neg"],
      [null, "Solo line"],
    ]);
  });
});

describe("savedWinner / sideLock / ballotStatus / isChair", () => {
  it("finds the winloss=1 ballot as the saved winner", () => {
    expect(
      savedWinner({
        ballots: [
          { id: 100, entry: 1, side: 1, audit: null, chair: 1, judge_started: null },
          { id: 101, entry: 2, side: 2, audit: null, chair: 0, judge_started: null },
        ],
        scores: [
          { ballot: 101, tag: "winloss", value: 1 },
          { ballot: 100, tag: "winloss", value: 0 },
        ],
      } as never),
    ).toBe(101);
    expect(savedWinner({ ballots: [], scores: [] } as never)).toBeNull();
  });

  it("resolves side lock from event + round settings", () => {
    expect(
      sideLock({
        event: { settings: { no_side_constraints: "1" } },
        round: { type: "elim" },
        dueAff: 1,
      } as never),
    ).toBe("pick");
    expect(
      sideLock({
        event: { settings: {} },
        round: { type: "prelim" },
        dueAff: 1,
      } as never),
    ).toBe("tab");
    expect(
      sideLock({
        event: { settings: { sidelock_elims: "1" } },
        round: { type: "elim" },
        dueAff: 1,
      } as never),
    ).toBe("tab");
    expect(
      sideLock({
        event: { settings: { no_elim_sidelocks: "1" } },
        round: { type: "final" },
        dueAff: 1,
      } as never),
    ).toBe("pick");
    expect(
      sideLock({
        event: { settings: {} },
        round: { type: "elim" },
        dueAff: 2,
      } as never),
    ).toBe("history");
    expect(
      sideLock({
        event: { settings: {} },
        round: { type: "elim" },
        dueAff: null,
      } as never),
    ).toBe("pick");
  });

  it("derives ballot status and chair from ballot rows + scores", () => {
    expect(
      ballotStatus({
        ballots: [
          { id: 1, audit: new Date(), chair: 1, judge_started: new Date() },
          { id: 2, audit: new Date(), chair: 0, judge_started: new Date() },
        ],
        scores: [],
      } as never),
    ).toBe("confirmed");
    expect(
      ballotStatus({
        ballots: [{ id: 1, audit: null, chair: 1, judge_started: null }],
        scores: [{ ballot: 1, tag: "point", value: 28 }],
      } as never),
    ).toBe("scored");
    expect(
      ballotStatus({
        ballots: [{ id: 1, audit: null, chair: 1, judge_started: new Date() }],
        scores: [],
      } as never),
    ).toBe("started");
    expect(ballotStatus({ ballots: [], scores: [] } as never)).toBe("not_started");
    expect(isChair({ ballots: [{ chair: 0 }, { chair: 1 }] } as never)).toBe(true);
    expect(isChair({ ballots: [{ chair: 0 }] } as never)).toBe(false);
  });
});

describe("chairLabel / ballotTopic / rulesText / roundLabel", () => {
  it("returns a custom chair label only when set", () => {
    expect(chairLabel({ event: { settings: { chair_label: "Parliamentarian" } } } as never)).toBe(
      "Parliamentarian",
    );
    expect(chairLabel({ event: { settings: {} } } as never)).toBeNull();
  });

  it("prefers topic text, then published motion, then resolution", () => {
    expect(
      ballotTopic({
        event: { settings: {} },
        round: { settings: {} },
        topic: { topic_text: "Line one\nLine two" },
      } as never),
    ).toEqual({ label: "Topic", text: "Line one<br />Line two" });
    expect(
      ballotTopic({
        event: { settings: { resolution: "Resolved: X" } },
        round: { settings: { motion_publish: "1", motion: "Motion A" } },
        topic: null,
      } as never),
    ).toEqual({ label: "Motion", text: "Motion A" });
    expect(
      ballotTopic({
        event: { settings: { resolution: "Resolved: X" } },
        round: { settings: {} },
        topic: null,
      } as never),
    ).toEqual({ label: "Resolution", text: "Resolved: X" });
    expect(
      ballotTopic({
        event: { settings: {} },
        round: { settings: {} },
        topic: null,
      } as never),
    ).toBeNull();
  });

  it("orders chair and general ballot rules", () => {
    expect(
      rulesText({
        ballots: [{ chair: 1 }],
        event: {
          settings: {
            ballot_rules_chair: "Chair only",
            ballot_rules: "Everyone",
            chair_ballot_only: "1",
          },
        },
      } as never),
    ).toEqual(["Chair only"]);
    expect(
      rulesText({
        ballots: [{ chair: 0 }],
        event: { settings: { ballot_rules: "Everyone" } },
      } as never),
    ).toEqual(["Everyone"]);
  });

  it("hides round labels that just repeat the round number", () => {
    expect(roundLabel({ round: { label: "Semis", name: 3 } } as never)).toBe("Semis");
    expect(roundLabel({ round: { label: "3", name: 3 } } as never)).toBeNull();
    expect(roundLabel({ round: { label: null, name: 1 } } as never)).toBeNull();
  });
});

describe("scoring blocks / timers", () => {
  it("builds points, ranks, and winloss blocks from protocol flags", () => {
    expect(ranksScoring({ tbTypes: { rank: false } } as never)).toBeUndefined();
    expect(ranksScoring({ tbTypes: { rank: true } } as never)).toEqual({});
    expect(winlossScoring({ event: { settings: {} }, tbTypes: { winloss: false } } as never)).toBeUndefined();
    expect(winlossScoring({ event: { settings: {} }, tbTypes: { winloss: true, point: false } } as never)).toEqual({
      lpw: null,
    });
    expect(
      winlossScoring({
        event: { settings: { no_lpw: "1" } },
        tbTypes: { winloss: true, point: true },
      } as never),
    ).toEqual({ lpw: "forbid" });
    expect(
      winlossScoring({
        event: { settings: { no_lpw: "1", allow_lowpoints: "1" } },
        tbTypes: { winloss: true, point: true },
      } as never),
    ).toEqual({ lpw: "confirm" });

    expect(pointsScoring({ event: { type: "debate", settings: {} }, tbTypes: { point: false } } as never)).toBeUndefined();
    expect(
      pointsScoring({
        event: { type: "congress", settings: { point_increments: "half", point_ties: "1" } },
        tbTypes: { point: true, rank: false },
      } as never),
    ).toMatchObject({ min: 0, max: 6, step: 0.5, ties: true, ranksAgree: false });
    expect(
      pointsScoring({
        event: { type: "speech", settings: { min_points: "70", max_points: "100", point_increments: "tenths" } },
        tbTypes: { point: true, rank: true },
      } as never),
    ).toMatchObject({ min: 70, max: 100, step: 0.1 });
  });

  it("exposes speech/prep timer defaults and honors no_timers / mock trial", () => {
    expect(
      ballotTimers({
        event: { type: "debate", settings: { default_time: "7", prep_time: "5" } },
      } as never),
    ).toEqual({ speech: 7, prep: 5 });
    expect(
      ballotTimers({
        event: { type: "speech", settings: {} },
      } as never),
    ).toEqual({ speech: 10, prep: null });
    expect(
      ballotTimers({
        event: { type: "debate", settings: { no_timers: "1" } },
      } as never),
    ).toBeNull();
    expect(
      ballotTimers({
        event: { type: "mock_trial", settings: {} },
      } as never),
    ).toBeNull();
  });
});
