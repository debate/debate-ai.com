/**
 * Edge cases for the pure ballot validator: winner handling, point range /
 * step / tie rules, low-point-win policy, and minimum-word feedback rules.
 */
import { describe, expect, it } from "vite-plus/test";
import {
  countWords,
  entryPoints,
  validateBallot,
} from "../src/indexcards/api/services/ballots/validateBallot.js";

type Rules = Parameters<typeof validateBallot>[0];
type Submission = Parameters<typeof validateBallot>[1];

const entries = (): any[] => [
  {
    ballot: 100,
    code: "Aff",
    comments: null,
    Students: [
      { id: 1, first: "Ann", last: "A" },
      { id: 2, first: "Al", last: "B" },
    ],
  },
  {
    ballot: 101,
    code: "Neg",
    comments: null,
    Students: [
      { id: 3, first: "Ned", last: "C" },
      { id: 4, first: "Nia", last: "D" },
    ],
  },
];

const rules = (scoring: any, ents: any[] = entries()): Rules =>
  ({ scoring, Entries: ents }) as unknown as Rules;

const sub = (s: Partial<Submission> & Record<string, unknown> = {}): Submission =>
  ({ winner: null, points: [], rfd: null, ...s }) as unknown as Submission;

const points = (...p: Array<[number, number | null]>) =>
  p.map(([student, pts]) => ({ student, points: pts }));

const fields = (errs: Array<{ field: string }>) => errs.map((e) => e.field);

describe("countWords", () => {
  it("returns 0 for empty, whitespace-only and tag-only input", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("   \n\t ")).toBe(0);
    expect(countWords("<p></p><br/>")).toBe(0);
  });

  it("ignores image tags and link targets", () => {
    expect(countWords('<img src="a.png" alt="x y z"/>hello')).toBe(1);
    expect(countWords('<a href="https://example.com/a/b">go now</a>')).toBe(2);
  });

  it("treats any whitespace run as a single separator", () => {
    expect(countWords("<p>one\n\n  two\t\tthree</p>")).toBe(3);
  });

  it("counts words across multiple block elements", () => {
    expect(countWords("<p>one two</p><p>three</p><div>four</div>")).toBe(4);
  });

  it("characterization: html-to-text renders list bullets, so each <li> adds one counted token", () => {
    // Known quirk: "* four" splits into two tokens. Update if the counter learns to skip bullets.
    expect(countWords("<ul><li>four</li></ul>")).toBe(2);
  });
});

describe("entryPoints", () => {
  const [aff] = entries();

  it("sums submitted points and treats blanks and missing students as 0", () => {
    expect(entryPoints(aff, sub({ points: points([1, 28], [2, null]) }))).toBe(28);
    expect(entryPoints(aff, sub({ points: points([1, 28]) }))).toBe(28);
    expect(entryPoints(aff, sub())).toBe(0);
  });

  it("ignores points entered for students on the other side", () => {
    expect(entryPoints(aff, sub({ points: points([1, 20], [3, 30]) }))).toBe(20);
  });

  it("rounds float sums of tenths", () => {
    // 28.1 + 27.2 would be 55.300000000000004 without rounding
    expect(entryPoints(aff, sub({ points: points([1, 28.1], [2, 27.2]) }))).toBe(55.3);
    expect(entryPoints(aff, sub({ points: points([1, 0.1], [2, 0.2]) }))).toBe(0.3);
  });
});

describe("validateBallot – winner", () => {
  const scoring = { winloss: {} };

  it("errors when no winner is chosen", () => {
    const errs = validateBallot(rules(scoring), sub({ winner: null }));
    expect(errs).toHaveLength(1);
    expect(errs[0]).toMatchObject({ field: "winner" });
    expect(errs[0].message).toMatch(/no ties/i);
  });

  it("errors when the winner isn't on the ballot", () => {
    const errs = validateBallot(rules(scoring), sub({ winner: 999 }));
    expect(errs).toEqual([{ field: "winner", message: "That winner isn't on your ballot." }]);
  });

  it("accepts either entry as winner", () => {
    expect(validateBallot(rules(scoring), sub({ winner: 100 }))).toEqual([]);
    expect(validateBallot(rules(scoring), sub({ winner: 101 }))).toEqual([]);
  });

  it("does not check the winner when win/loss isn't scored", () => {
    expect(validateBallot(rules({}), sub({ winner: null }))).toEqual([]);
  });
});

describe("validateBallot – points", () => {
  const scoring = { points: { min: 25, max: 30, step: 0.5, ties: false } };
  const full = points([1, 28], [2, 27], [3, 29], [4, 26]);

  it("accepts a complete, valid set of points", () => {
    expect(validateBallot(rules(scoring), sub({ points: full }))).toEqual([]);
  });

  it("flags every missing student, including explicit nulls", () => {
    const errs = validateBallot(rules(scoring), sub({ points: points([1, 28], [2, null]) }));
    const missing = errs.filter((e: any) => /missing/.test(e.message));
    expect(missing.map((e: any) => e.student).sort()).toEqual([2, 3, 4]);
    expect(missing[0].message).toContain("Points missing for");
  });

  it("flags points outside the range at both boundaries", () => {
    const low = validateBallot(rules(scoring), sub({ points: points([1, 24.5], [2, 27], [3, 29], [4, 26]) }));
    expect(low).toHaveLength(1);
    expect(low[0].message).toBe("Points 24.5 are outside of range 25 - 30.");

    const high = validateBallot(rules(scoring), sub({ points: points([1, 30.5], [2, 27], [3, 29], [4, 26]) }));
    expect(high[0].message).toContain("outside of range");

    // The boundaries themselves are valid
    expect(validateBallot(rules(scoring), sub({ points: points([1, 25], [2, 30], [3, 27], [4, 28]) }))).toEqual([]);
  });

  it("enforces the step", () => {
    const errs = validateBallot(rules(scoring), sub({ points: points([1, 28.3], [2, 27], [3, 29], [4, 26]) }));
    expect(errs).toHaveLength(1);
    expect(errs[0]).toMatchObject({ field: "points", student: 1 });
    expect(errs[0].message).toBe("Points 28.3 must be in steps of 0.5.");
  });

  it("treats float noise as a valid multiple of the step", () => {
    const tenths = { points: { min: 20, max: 30, step: 0.1, ties: true } };
    // 28.3 / 0.1 = 283.00000000000006 in floating point
    const errs = validateBallot(rules(tenths), sub({ points: points([1, 28.3], [2, 27.7], [3, 29.1], [4, 26.9]) }));
    expect(errs).toEqual([]);
  });

  it("forbids ties only when ties are disallowed", () => {
    const tied = points([1, 28], [2, 28], [3, 29], [4, 26]);
    const errs = validateBallot(rules(scoring), sub({ points: tied }));
    expect(errs).toHaveLength(1);
    expect(errs[0].message).toBe("Tied points forbidden: you have two speakers with points 28.");

    const allowed = { points: { ...scoring.points, ties: true } };
    expect(validateBallot(rules(allowed), sub({ points: tied }))).toEqual([]);
  });

  it("detects ties across the two teams, not just within one", () => {
    const errs = validateBallot(rules(scoring), sub({ points: points([1, 28], [2, 27], [3, 28], [4, 26]) }));
    expect(fields(errs)).toEqual(["points"]);
    expect((errs[0] as any).student).toBe(3);
  });

  it("flags points entered for unknown students and duplicate entries", () => {
    const errs = validateBallot(rules(scoring), sub({ points: [...full, ...points([99, 28], [1, 29])] }));
    const msgs = errs.map((e) => e.message);
    expect(msgs).toContain("That student isn't on your ballot.");
    expect(msgs.some((m) => m.startsWith("Points were entered twice for Ann A"))).toBe(true);
  });

  it("keeps the first value when a student is entered twice", () => {
    const errs = validateBallot(rules(scoring), sub({ points: [...full, ...points([1, 100])] }));
    // Only the duplicate error — the out-of-range 100 never replaces the first value
    expect(errs).toHaveLength(1);
    expect(errs[0].message).toContain("entered twice");
  });

  it("handles a ballot with no students", () => {
    expect(validateBallot(rules(scoring, []), sub())).toEqual([]);
  });

  it("accepts a score of 0 when the range allows it (0 is not 'missing')", () => {
    const zero = { points: { min: 0, max: 10, step: 1, ties: true } };
    expect(validateBallot(rules(zero), sub({ points: points([1, 0], [2, 0], [3, 0], [4, 0]) }))).toEqual([]);
  });
});

describe("validateBallot – low point win", () => {
  const base = (lpw: "forbid" | "confirm") => ({
    winloss: { lpw },
    points: { min: 20, max: 30, step: 1, ties: true },
  });
  // Aff total 50, Neg total 54
  const affLowPts = points([1, 25], [2, 25], [3, 27], [4, 27]);
  // Aff total 54, Neg total 50
  const affHighPts = points([1, 27], [2, 27], [3, 25], [4, 25]);

  it("forbids a low-point win outright when lpw=forbid", () => {
    const errs = validateBallot(rules(base("forbid")), sub({ winner: 100, points: affLowPts }));
    expect(errs).toHaveLength(1);
    expect(errs[0].field).toBe("lowPointWin");
    expect(errs[0].message).toMatch(/not allowed/);
  });

  it("allows the higher-points team to win under lpw=forbid", () => {
    expect(validateBallot(rules(base("forbid")), sub({ winner: 100, points: affHighPts }))).toEqual([]);
  });

  it("requires confirmation under lpw=confirm and reports both totals", () => {
    const errs = validateBallot(rules(base("confirm")), sub({ winner: 100, points: affLowPts }));
    expect(errs).toHaveLength(1);
    expect(errs[0].message).toContain("Winner has 50, loser has 54");
  });

  it("accepts a confirmed low-point win", () => {
    expect(
      validateBallot(rules(base("confirm")), sub({ winner: 100, points: affLowPts, lowPointWin: true })),
    ).toEqual([]);
  });

  it("rejects a low-point-win box checked on a normal win", () => {
    const errs = validateBallot(
      rules(base("confirm")),
      sub({ winner: 100, points: affHighPts, lowPointWin: true }),
    );
    expect(errs).toHaveLength(1);
    expect(errs[0].message).toMatch(/isn't a low point win/);
  });

  it("does not flag equal totals either way", () => {
    const even = points([1, 25], [2, 25], [3, 25], [4, 25]);
    expect(validateBallot(rules(base("forbid")), sub({ winner: 100, points: even }))).toEqual([]);
    expect(validateBallot(rules(base("confirm")), sub({ winner: 101, points: even }))).toEqual([]);
  });

  it("skips the low-point check when points are invalid", () => {
    const errs = validateBallot(rules(base("forbid")), sub({ winner: 100, points: points([1, 25]) }));
    expect(fields(errs)).not.toContain("lowPointWin");
    expect(fields(errs)).toContain("points");
  });

  it("skips the low-point check when there is no valid winner", () => {
    const errs = validateBallot(rules(base("forbid")), sub({ winner: null, points: affLowPts }));
    expect(fields(errs)).toEqual(["winner"]);
  });

  it("skips the low-point check when teams have different student counts", () => {
    const uneven = entries();
    uneven[1].Students = [uneven[1].Students[0]];
    const errs = validateBallot(
      rules(base("forbid"), uneven),
      sub({ winner: 100, points: points([1, 25], [2, 25], [3, 29]) }),
    );
    expect(errs).toEqual([]);
  });
});

describe("validateBallot – feedback word minimums", () => {
  const scoring = (rfd: number, comments: number, text: string | null = null) => ({
    feedback: { minWords: { rfd, comments }, rfd: text },
  });

  it("requires an RFD of the minimum length and reports the shortfall", () => {
    const errs = validateBallot(rules(scoring(5, 0, "<p>too short</p>")), sub());
    expect(errs).toHaveLength(1);
    expect(errs[0].field).toBe("rfd");
    expect(errs[0].message).toContain("at least 5 words");
    expect(errs[0].message).toContain("(You left 2)");
  });

  it("accepts an RFD that is exactly at the minimum", () => {
    expect(validateBallot(rules(scoring(3, 0, "<p>one two three</p>")), sub())).toEqual([]);
  });

  it("treats a null RFD as zero words", () => {
    const errs = validateBallot(rules(scoring(1, 0, null)), sub());
    expect(errs[0].message).toContain("(You left 0)");
  });

  it("skips RFD checks when the minimum is 0", () => {
    expect(validateBallot(rules(scoring(0, 0, null)), sub())).toEqual([]);
  });

  it("checks comments per entry and attributes the error to its ballot", () => {
    const ents = entries();
    ents[0].comments = "<p>good job overall</p>";
    ents[1].comments = "<p>ok</p>";
    const errs = validateBallot(rules(scoring(0, 3), ents), sub());
    expect(errs).toHaveLength(1);
    expect(errs[0]).toMatchObject({ field: "comments", ballot: 101 });
    expect(errs[0].message).toContain("for Neg");
    expect(errs[0].message).toContain("(You left 1)");
  });

  it("reports comment errors for every short entry", () => {
    const errs = validateBallot(rules(scoring(0, 2)), sub());
    expect(errs.map((e: any) => e.ballot)).toEqual([100, 101]);
  });
});

describe("validateBallot – combined", () => {
  it("returns all errors at once", () => {
    const errs = validateBallot(
      rules({
        winloss: {},
        points: { min: 25, max: 30, step: 1, ties: false },
        feedback: { minWords: { rfd: 10, comments: 0 }, rfd: "short" },
      }),
      sub({ winner: null, points: points([1, 40]) }),
    );
    const f = fields(errs);
    expect(f).toContain("winner");
    expect(f).toContain("points");
    expect(f).toContain("rfd");
  });

  it("returns an empty list when no scoring rules apply", () => {
    expect(validateBallot(rules({}), sub())).toEqual([]);
  });
});
