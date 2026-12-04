/**
 * Dry-run / early-exit paths for vendored saveBallot — no DB writes.
 */
import { describe, expect, it } from "vitest";
import { saveBallot } from "../vendor/tabroom-build/indexcards/api/services/ballots/saveBallot.js";
import type { BallotInputs } from "../vendor/tabroom-build/indexcards/api/services/ballots/saveBallot.js";

function debateInputs(overrides: Record<string, unknown> = {}): BallotInputs {
  const start = new Date("2030-02-01T16:00:00.000Z");
  const end = new Date("2030-02-02T02:00:00.000Z");
  return {
    tourn: { id: 1, start, end, settings: {} },
    judge: { id: 10, first: "Pat", last: "Judge", person: 99 },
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
      { id: 1, code: "AffA", active: 1, settings: {} },
      { id: 2, code: "NegB", active: 1, settings: {} },
    ],
    students: [
      { id: 11, entry: 1, first: "Ada", middle: null, last: "Aff", pronoun: null },
      { id: 12, entry: 2, first: "Ned", middle: null, last: "Neg", pronoun: null },
    ],
    doubled: [],
    topic: { topic_text: "Resolved: robots debate." },
    site: {},
    tbTypes: { winloss: true, point: true },
    panelJudges: [{ id: 10, first: "Pat", last: "Judge", chair: 1 }],
    dueAff: null,
    room: null,
    ...overrides,
  } as unknown as BallotInputs;
}

const submission = {
  eventType: "debate" as const,
  winner: 100,
  lowPointWin: false,
  points: [
    { student: 11, points: 28 },
    { student: 12, points: 27 },
  ],
  feedback: {
    rfd: "<p>Offense outweighs on the case.</p>",
    Entries: [
      { ballot: 100, comments: "<p>Good case.</p>" },
      { ballot: 101, comments: "<p>Clean Neg.</p>" },
    ],
  },
};

describe("saveBallot early exits", () => {
  it("returns unsupported for event types the beta cannot score", async () => {
    const result = await saveBallot(
      {} as never,
      debateInputs({ event: { type: "speech", settings: {} } }),
      submission,
      { person: 99, dryRun: true },
    );
    expect(result.result).toBe("unsupported");
  });

  it("returns confirmed when every ballot is already audited", async () => {
    const result = await saveBallot(
      {} as never,
      debateInputs({
        ballots: [
          { id: 100, entry: 1, side: 1, audit: 1, chair: 1, judge_started: null },
          { id: 101, entry: 2, side: 2, audit: 1, chair: 0, judge_started: null },
        ],
      }),
      submission,
      { person: 99, dryRun: true },
    );
    expect(result).toEqual({ result: "confirmed" });
  });

  it("returns invalid when the winner is missing", async () => {
    const result = await saveBallot({} as never, debateInputs(), { ...submission, winner: null }, {
      person: 99,
      dryRun: true,
    });
    expect(result.result).toBe("invalid");
    if (result.result === "invalid") {
      expect(result.errors.some((e) => e.field === "winner")).toBe(true);
    }
  });

  it("returns invalid when feedback names an unknown ballot", async () => {
    const result = await saveBallot(
      {} as never,
      debateInputs(),
      {
        ...submission,
        feedback: {
          rfd: "<p>Enough words for the minimum reason for decision text.</p>",
          Entries: [{ ballot: 999, comments: "<p>orphan</p>" }],
        },
      },
      { person: 99, dryRun: true },
    );
    expect(result.result).toBe("invalid");
  });

  it("returns valid on a successful dry run", async () => {
    const result = await saveBallot({} as never, debateInputs(), submission, {
      person: 99,
      dryRun: true,
    });
    expect(result.result).toBe("valid");
    if (result.result === "valid") {
      expect(result.review.saved).toBe(false);
      expect(result.review.winner).toBe(100);
      expect(result.review.Entries).toHaveLength(2);
      expect(result.review.lowPointWin).toBe(false);
    }
  });

  it("flags a low-point win on dry run when the judge confirms it", async () => {
    const result = await saveBallot(
      {} as never,
      debateInputs(),
      {
        ...submission,
        winner: 100,
        lowPointWin: true,
        points: [
          { student: 11, points: 26 },
          { student: 12, points: 29 },
        ],
      },
      { person: 99, dryRun: true },
    );
    expect(result.result).toBe("valid");
    if (result.result === "valid") expect(result.review.lowPointWin).toBe(true);
  });
});
