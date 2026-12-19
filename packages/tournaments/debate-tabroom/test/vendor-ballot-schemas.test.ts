/**
 * Zod ballot submission / review / error schemas from vendored `@tabroom/types`.
 * These gate every PUT /rest/judges/.../ballots body before ballotRules runs.
 */
import { describe, expect, it } from "vite-plus/test";
import {
  BallotFeedbackSchema,
  DebateBallotSubmissionSchema,
  BallotSubmissionSchema,
  DebateBallotReviewSchema,
  BallotReviewSchema,
  BallotErrorSchema,
  BallotValidationProblemSchema,
} from "../src/types/src/Ballot/BallotSubmission.js";
import {
  BallotScoringSchema,
  BallotStatusSchema,
  BallotProgressSchema,
  BallotStudentSchema,
  BallotEntrySchema,
} from "../src/types/src/Ballot/BallotContext.js";

describe("BallotFeedbackSchema", () => {
  it("accepts empty drafts and clears via null/empty fields", () => {
    expect(BallotFeedbackSchema.parse({})).toEqual({});
    expect(
      BallotFeedbackSchema.parse({
        rfd: null,
        Entries: [{ ballot: 9, comments: null }],
      }),
    ).toEqual({
      rfd: null,
      Entries: [{ ballot: 9, comments: null }],
    });
  });

  it("rejects unknown keys", () => {
    expect(() => BallotFeedbackSchema.parse({ mystery: true })).toThrow();
  });
});

describe("BallotSubmissionSchema", () => {
  const validDebate = {
    eventType: "debate" as const,
    winner: 12,
    lowPointWin: false,
    points: [
      { student: 1, points: 28.5 },
      { student: 2, points: null },
    ],
    feedback: {
      rfd: "<p>Clear framing</p>",
      Entries: [{ ballot: 12, comments: "Solid CX" }],
    },
  };

  it("parses a debate submission and rejects wrong eventType", () => {
    expect(DebateBallotSubmissionSchema.parse(validDebate).winner).toBe(12);
    expect(BallotSubmissionSchema.parse(validDebate).eventType).toBe("debate");
    expect(() =>
      BallotSubmissionSchema.parse({ ...validDebate, eventType: "speech" }),
    ).toThrow();
  });

  it("allows a null winner for unscored rounds", () => {
    expect(
      DebateBallotSubmissionSchema.parse({ ...validDebate, winner: null }).winner,
    ).toBeNull();
  });

  it("rejects missing feedback or non-boolean lowPointWin", () => {
    const { feedback: _f, ...noFeedback } = validDebate;
    expect(() => DebateBallotSubmissionSchema.parse(noFeedback)).toThrow();
    expect(() =>
      DebateBallotSubmissionSchema.parse({ ...validDebate, lowPointWin: "yes" }),
    ).toThrow();
  });
});

describe("BallotReviewSchema / BallotErrorSchema", () => {
  it("parses a dry-run review payload", () => {
    const review = DebateBallotReviewSchema.parse({
      eventType: "debate",
      saved: false,
      winner: 12,
      lowPointWin: true,
      Entries: [
        {
          ballot: 12,
          entry: 100,
          code: "Aff",
          sideLabel: "Aff",
          Students: [
            { id: 1, first: "Ada", last: "Lovelace", points: 28 },
            { id: 2, first: "Alan", last: "Turing", points: null },
          ],
        },
      ],
    });
    expect(review.saved).toBe(false);
    expect(BallotReviewSchema.parse(review).Entries).toHaveLength(1);
  });

  it("parses field-scoped ballot errors and validation problems", () => {
    const err = BallotErrorSchema.parse({
      field: "points",
      student: 2,
      message: "Points must be between 25 and 30",
    });
    expect(err.field).toBe("points");
    expect(() => BallotErrorSchema.parse({ field: "side", message: "x" })).toThrow();

    const problem = BallotValidationProblemSchema.parse({
      type: "https://tabroom.com/problems/ballot-validation",
      title: "Ballot invalid",
      status: 422,
      detail: "Fix the highlighted fields",
      errors: [err],
    });
    expect(problem.errors).toHaveLength(1);
  });
});

describe("BallotContext scoring / status schemas", () => {
  it("accepts scoring rule blocks and rejects a non-positive points step", () => {
    expect(
      BallotScoringSchema.parse({
        winloss: { lpw: "confirm" },
        points: {
          min: 25,
          max: 30,
          step: 0.5,
          ties: false,
          team: false,
          ranksAgree: true,
        },
        feedback: {
          rfd: null,
          minWords: { rfd: 50, comments: null },
          editableUntil: "2030-01-01T00:00:00.000Z",
        },
      }).points?.step,
    ).toBe(0.5);
    expect(() =>
      BallotScoringSchema.parse({
        points: {
          min: 1,
          max: 2,
          step: 0,
          ties: true,
          team: false,
          ranksAgree: false,
        },
      }),
    ).toThrow();
  });

  it("enumerates ballot status and progress shapes", () => {
    expect(BallotStatusSchema.parse("scored")).toBe("scored");
    expect(() => BallotStatusSchema.parse("draft")).toThrow();

    const student = BallotStudentSchema.parse({
      id: 1,
      first: "Ada",
      middle: null,
      last: "Lovelace",
      pronoun: null,
      points: 28,
    });
    const entry = BallotEntrySchema.parse({
      ballot: 9,
      entry: 100,
      code: "Neg",
      side: 2,
      notes: null,
      doubled: 0,
      comments: null,
      points: null,
      Students: [student],
    });
    expect(entry.Students[0]?.first).toBe("Ada");

    expect(BallotProgressSchema.parse({ status: "started" })).toEqual({
      status: "started",
    });
    expect(() =>
      BallotProgressSchema.parse({ status: "started", extra: true }),
    ).toThrow();
  });
});
