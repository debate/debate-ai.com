/**
 * Pure ballot-rules helpers from vendored Tabroom — used when Debate AI hosts
 * a tournament and judges fill ballots on Workers.
 */
import { describe, expect, it } from "vitest";
import {
  isOn,
  ballotRules,
  ballotEntries,
  feedbackScoring,
  otherJudges,
  SITE_SETTING_TAGS,
  type BallotRulesInput,
} from "../vendor/tabroom-build/indexcards/api/services/ballots/ballotRules.js";
import { countWords, validateBallot } from "../vendor/tabroom-build/indexcards/api/services/ballots/validateBallot.js";

function baseInput(overrides: Partial<BallotRulesInput> = {}): BallotRulesInput {
  const start = new Date("2030-02-01T16:00:00.000Z");
  const end = new Date("2030-02-02T02:00:00.000Z");
  return {
    tourn: { id: 1, start, end, settings: {} },
    judge: { id: 10 },
    category: { id: 2, settings: {} },
    event: { type: "debate", settings: { online_mode: "0" } },
    round: {
      type: "prelim",
      name: "1",
      label: "Round 1",
      flighted: 1,
      start_time: start,
      protocol: 99,
      settings: { num_judges: "1" },
    },
    timeslot: { start },
    panel: { id: 50, flight: 1, settings: {} },
    ballots: [
      { id: 100, entry: 1, side: 1, audit: null, chair: 1, judge_started: null },
      { id: 101, entry: 2, side: 2, audit: null, chair: 0, judge_started: null },
    ],
    scores: [],
    entries: [
      { id: 1, code: "AffA", settings: {} },
      { id: 2, code: "NegB", settings: {} },
    ],
    students: [
      { id: 11, entry: 1, first: "Ada", middle: null, last: "Aff", pronoun: null },
      { id: 12, entry: 2, first: "Ned", middle: null, last: "Neg", pronoun: "they/them" },
    ],
    doubled: [],
    topic: { topic_text: "Resolved: robots debate." },
    site: {},
    tbTypes: { winloss: true, point: true },
    panelJudges: [{ id: 10, first: "Judge", last: "One", chair: 1 }],
    dueAff: 1,
    ...overrides,
  } as BallotRulesInput;
}

describe("isOn", () => {
  it("matches classic truthiness for settings strings", () => {
    expect(isOn(undefined)).toBe(false);
    expect(isOn(null)).toBe(false);
    expect(isOn(false)).toBe(false);
    expect(isOn("")).toBe(false);
    expect(isOn("0")).toBe(false);
    expect(isOn(0)).toBe(false);
    expect(isOn("1")).toBe(true);
    expect(isOn(true)).toBe(true);
    expect(isOn({ a: 1 })).toBe(true);
  });
});

describe("ballotRules", () => {
  it("exports the site-setting tags the loader must fetch", () => {
    expect(SITE_SETTING_TAGS).toContain("bias_statement");
  });

  it("builds a supported debate ballot with winloss and points", () => {
    const rules = ballotRules(baseInput());
    expect(rules.unsupported).toEqual([]);
    expect(rules.debate.sides).toBe("locked");
    expect(rules.debate.affLabel).toBe("Aff");
    expect(rules.Entries).toHaveLength(2);
    expect(rules.Entries[0]?.code).toBe("AffA");
    expect(rules.scoring.winloss).toBeTruthy();
    expect(rules.scoring.points).toBeTruthy();
  });

  it("flags unsupported event types and tourn settings", () => {
    const speech = ballotRules(baseInput({ event: { type: "speech", settings: {} } as any }));
    expect(speech.unsupported.some((u) => u.includes("event type"))).toBe(true);

    const legion = ballotRules(
      baseInput({ tourn: { id: 1, start: new Date(), end: new Date(), settings: { legion: "1" } } as any }),
    );
    expect(legion.unsupported).toContain("tourn setting legion");
  });

  it("flags unsupported tiebreak types the beta cannot score", () => {
    const rules = ballotRules(baseInput({ tbTypes: { winloss: true, rank: true } }));
    expect(rules.unsupported).toContain("tiebreak type rank");
  });
});

describe("ballotEntries / feedbackScoring / otherJudges", () => {
  it("orders entries by side and hides pronouns when limit_info is on", () => {
    const entries = ballotEntries(
      baseInput({
        tourn: { id: 1, start: new Date(), end: new Date(), settings: { limit_info: "1" } } as any,
      }),
    );
    expect(entries.map((e: { side: number }) => e.side)).toEqual([1, 2]);
    expect(entries[1]?.Students[0]?.pronoun).toBeNull();
  });

  it("builds feedback minimums and skips congress", () => {
    const fb = feedbackScoring(
      baseInput({
        event: { type: "debate", settings: { rfd_plz: "10", comments_plz: "5" } } as any,
        scores: [{ ballot: 100, student: null, tag: "rfd", value: null, content: "<p>hi</p>" }] as any,
      }),
    );
    expect(fb?.minWords).toEqual({ rfd: 10, comments: 5 });
    expect(fb?.rfd).toContain("hi");
    expect(feedbackScoring(baseInput({ event: { type: "congress", settings: {} } as any }))).toBeUndefined();
  });

  it("lists other judges only when the round has a panel", () => {
    expect(otherJudges(baseInput())).toEqual([]);
    const others = otherJudges(
      baseInput({
        round: {
          type: "prelim",
          name: "1",
          label: "R1",
          flighted: 1,
          start_time: new Date(),
          protocol: 1,
          settings: { num_judges: "2" },
        } as any,
        panelJudges: [
          { id: 10, first: "A", last: "Chair", chair: 1 },
          { id: 11, first: "B", last: "Wing", chair: 0 },
        ] as any,
      }),
    );
    expect(others).toHaveLength(1);
    expect(others[0]).toMatchObject({ first: "B", last: "Wing" });
  });
});

describe("countWords / validateBallot", () => {
  it("counts visible words in HTML", () => {
    expect(countWords(null)).toBe(0);
    expect(countWords("<p>one two <a href='x'>three</a></p>")).toBe(3);
  });

  it("requires a winner and point values when scoring asks for them", () => {
    const rules = ballotRules(baseInput());
    const empty = validateBallot(
      { scoring: rules.scoring, Entries: rules.Entries },
      { winner: null, points: [], rfd: null },
    );
    expect(empty.some((e) => e.field === "winner")).toBe(true);

    const ok = validateBallot(
      { scoring: rules.scoring, Entries: rules.Entries },
      {
        winner: 100,
        points: [
          { student: 11, points: 28 },
          { student: 12, points: 27 },
        ],
        rfd: "<p>Clear offense on the case outweighs.</p>",
      },
    );
    // May still complain about point range depending on protocol defaults —
    // but must not invent a missing-winner error.
    expect(ok.some((e) => e.field === "winner")).toBe(false);
  });
});
