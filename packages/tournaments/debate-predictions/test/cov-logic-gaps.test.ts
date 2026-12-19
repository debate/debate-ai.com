import { describe, expect, it } from "vite-plus/test";
import { formatDates } from "../src/presets";
import { marketsRelatedToTeam } from "../src/related-markets";
import { settlePayouts } from "../src/settle";
import {
  canSettleArgument,
  parseArgumentSettlement,
  parseArgumentWager,
  parseNewMarket,
  readStoredArray,
} from "../src/validation";
import type { PredictionMarket } from "../src/types";

const NOW = 1_800_000_000;
const DAY = 24 * 60 * 60;
const HASH = "abcdef0123456789abcdef";

describe("validation: remaining branches", () => {
  const base = { kind: "debate", title: "Who wins the final?", closesAt: NOW + DAY, outcomes: ["A", "B"] };

  it("refuses anything that is not a JSON object", () => {
    expect(parseNewMarket(null, NOW)).toEqual({ ok: false, error: "Send the market as a JSON object." });
    expect(parseNewMarket([base], NOW).ok).toBe(false);
    expect(parseArgumentWager("x")).toEqual({ ok: false, error: "Send the wager as a JSON object." });
    expect(parseArgumentSettlement(undefined)).toEqual({ ok: false, error: "Send the result as a JSON object." });
  });

  it("refuses an unknown kind, a bad title, a long description and a missing close time", () => {
    expect(parseNewMarket({ ...base, kind: "argument" }, NOW).ok).toBe(false);
    expect(parseNewMarket({ ...base, title: 7 }, NOW)).toEqual({ ok: false, error: "Give the market a title." });
    expect(parseNewMarket({ ...base, title: "x".repeat(141) }, NOW).ok).toBe(false);
    expect(parseNewMarket({ ...base, description: "d".repeat(1001) }, NOW).ok).toBe(false);
    expect(parseNewMarket({ ...base, closesAt: "soon" }, NOW)).toEqual({ ok: false, error: "Pick when betting closes." });
  });

  it("collapses whitespace in titles and floors the close time", () => {
    const parsed = parseNewMarket({ ...base, title: "  Who   wins\nthe final? ", closesAt: NOW + DAY + 0.9 }, NOW);
    expect(parsed).toMatchObject({ ok: true, value: { title: "Who wins the final?", closesAt: NOW + DAY } });
  });

  it("validates optional round and event ids", () => {
    expect(parseNewMarket({ ...base, tabroomPanelId: -3 }, NOW)).toEqual({ ok: false, error: "That round id isn't valid." });
    expect(parseNewMarket({ ...base, tabroomEventId: 1.5 }, NOW)).toEqual({ ok: false, error: "That event id isn't valid." });
    expect(parseNewMarket({ ...base, kind: "tournament", tabroomEventId: "42" }, NOW)).toMatchObject({
      ok: true,
      value: { tabroomEventId: 42, tabroomPanelId: null, outcomes: [] },
    });
  });

  it("validates the rating entry's shape", () => {
    const rating = { ...base, kind: "rating" };
    expect(parseNewMarket({ ...rating, rating: { dataset: "HSPF", hash: "abcdef0123456789" } }, NOW).ok).toBe(false);
    expect(parseNewMarket({ ...rating, rating: { dataset: "hspf", hash: "xyz" } }, NOW)).toEqual({
      ok: false,
      error: "That rankings entry isn't valid.",
    });
    expect(parseNewMarket({ ...rating, rating: { dataset: "hspf", hash: "" } }, NOW)).toEqual({
      ok: false,
      error: "Pick the team whose rating the market is about.",
    });
  });

  it("validates manual outcome lists", () => {
    const tournament = { ...base, kind: "tournament" };
    expect(parseNewMarket({ ...tournament, outcomes: "A,B" }, NOW)).toEqual({ ok: false, error: "List the outcomes people can bet on." });
    expect(parseNewMarket({ ...tournament, outcomes: ["A", 2] }, NOW)).toEqual({ ok: false, error: "Every outcome needs a name." });
    expect(parseNewMarket({ ...tournament, outcomes: ["A", "b".repeat(81)] }, NOW).ok).toBe(false);
    expect(parseNewMarket({ ...tournament, outcomes: ["Only one"] }, NOW)).toEqual({ ok: false, error: "List at least two outcomes." });
    const many = Array.from({ length: 33 }, (_, i) => `Team ${i}`);
    expect(parseNewMarket({ ...tournament, outcomes: many }, NOW)).toEqual({ ok: false, error: "List at most 32 outcomes." });
    expect(parseNewMarket({ ...tournament, outcomes: many.slice(0, 32) }, NOW).ok).toBe(true);
  });

  it("drops a round id from tournaments and an event id from debates", () => {
    const parsed = parseNewMarket({ ...base, tabroomEventId: 9 }, NOW);
    expect(parsed).toMatchObject({ ok: true, value: { tabroomEventId: null } });
  });
});

describe("parseArgumentWager", () => {
  const wager = { roundId: "round-1.a_b", rowIndex: 4, speech: "1NC", text: "  They   dropped\nT ", outcomeId: "extended", stake: 25 };

  it("accepts a wager and tidies the argument text", () => {
    expect(parseArgumentWager(wager)).toEqual({
      ok: true,
      value: { roundId: "round-1.a_b", rowIndex: 4, speech: "1NC", text: "They dropped T", outcomeId: "extended", stake: 25 },
    });
  });

  it("truncates long argument text to 120 characters", () => {
    const parsed = parseArgumentWager({ ...wager, text: "w".repeat(300) });
    expect(parsed.ok && parsed.value.text).toHaveLength(120);
  });

  it("refuses a bad round id, row, speech, outcome, stake or empty text", () => {
    expect(parseArgumentWager({ ...wager, roundId: "has space" })).toEqual({
      ok: false,
      error: "Save the round first so the argument has a round to belong to.",
    });
    expect(parseArgumentWager({ ...wager, roundId: 5 }).ok).toBe(false);
    expect(parseArgumentWager({ ...wager, rowIndex: -1 }).ok).toBe(false);
    expect(parseArgumentWager({ ...wager, rowIndex: 10_001 }).ok).toBe(false);
    expect(parseArgumentWager({ ...wager, rowIndex: 1.5 }).ok).toBe(false);
    expect(parseArgumentWager({ ...wager, speech: "" })).toEqual({ ok: false, error: "Say which speech the argument was made in." });
    expect(parseArgumentWager({ ...wager, speech: "x".repeat(21) }).ok).toBe(false);
    expect(parseArgumentWager({ ...wager, outcomeId: "won" })).toEqual({ ok: false, error: "Pick extended or not extended." });
    expect(parseArgumentWager({ ...wager, stake: 0 }).ok).toBe(false);
    expect(parseArgumentWager({ ...wager, stake: 2.5 }).ok).toBe(false);
    expect(parseArgumentWager({ ...wager, text: "   " })).toEqual({ ok: false, error: "That argument is empty." });
    expect(parseArgumentWager({ ...wager, text: undefined }).ok).toBe(false);
  });
});

describe("parseArgumentSettlement", () => {
  const settlement = { roundId: "r1", rowIndex: 0, speech: "2AC", outcomeId: "dropped" };

  it("accepts a settlement without wager fields", () => {
    expect(parseArgumentSettlement(settlement)).toEqual({ ok: true, value: settlement });
  });

  it("refuses a bad reference or outcome", () => {
    expect(parseArgumentSettlement({ ...settlement, roundId: "" }).ok).toBe(false);
    expect(parseArgumentSettlement({ ...settlement, outcomeId: "yes" })).toEqual({ ok: false, error: "Pick extended or not extended." });
  });
});

describe("canSettleArgument", () => {
  it("lets staff, or anyone without a position, settle an open market", () => {
    expect(canSettleArgument({ status: "open", isStaff: true, holdsPosition: true })).toBe(true);
    expect(canSettleArgument({ status: "open", isStaff: false, holdsPosition: false })).toBe(true);
    expect(canSettleArgument({ status: "open", isStaff: false, holdsPosition: true })).toBe(false);
  });

  it("never reopens a settled or voided market", () => {
    expect(canSettleArgument({ status: "resolved", isStaff: true, holdsPosition: false })).toBe(false);
    expect(canSettleArgument({ status: "void", isStaff: true, holdsPosition: false })).toBe(false);
  });
});

describe("readStoredArray", () => {
  it("returns arrays and falls back for anything else", () => {
    expect(readStoredArray<number>("[1,2]")).toEqual([1, 2]);
    expect(readStoredArray<number>(null)).toEqual([]);
    expect(readStoredArray<number>("")).toEqual([]);
    expect(readStoredArray<number>("{}", [9])).toEqual([9]);
    expect(readStoredArray<number>("not json", [7])).toEqual([7]);
  });
});

describe("settlePayouts: sub-point winnings", () => {
  it("drops a bettor whose winning shares round down to nothing", () => {
    const owed = settlePayouts(
      [
        { userId: "a", outcomeId: "yes", stake: 1, shares: 0.6 },
        { userId: "b", outcomeId: "yes", stake: 5, shares: 7.4 },
      ],
      "yes",
    );
    expect(owed).toEqual(new Map([["b", 7]]));
  });
});

describe("formatDates", () => {
  it("handles a span that crosses the new year", () => {
    expect(formatDates({ start: "2026-12-30", end: "2027-01-02" })).toBe("Dec 30, 2026 – Jan 2, 2027");
  });
  it("handles a span within a year across months", () => {
    expect(formatDates({ start: "2026-01-30", end: "2026-02-01" })).toBe("Jan 30 – Feb 1, 2026");
  });
});

describe("marketsRelatedToTeam ordering", () => {
  const market = (over: Partial<PredictionMarket>): PredictionMarket => ({
    id: "m",
    title: "T",
    kind: "tournament",
    status: "open",
    currency: "play",
    closesAt: 100,
    description: "",
    createdAt: 0,
    creator: null,
    resolvedAt: null,
    preset: null,
    volume: 0,
    liquidity: 100,
    outcomes: [{ id: `team:${HASH.slice(0, 16)}`, label: "Team", price: 0.5, shares: 0 }],
    positions: [],
    canResolve: false,
    resolvedOutcome: null,
    payout: null,
    resolutionNote: null,
    source: { type: "manual" },
    ...over,
  });
  const rating = (id: string, over: Partial<PredictionMarket> = {}) =>
    market({ id, kind: "rating", outcomes: [], source: { type: "rating", dataset: "hspf", hash: HASH.toUpperCase(), name: "n", school: "s", baseline: 1 }, ...over });

  it("ignores blank hashes and unrelated markets", () => {
    expect(marketsRelatedToTeam([market({ id: "x" })], ["", "   ".trim()])).toEqual([]);
    expect(marketsRelatedToTeam([market({ id: "x", outcomes: [] })], [HASH])).toEqual([]);
  });

  it("puts open before settled, rating before tournament, then earliest close, then title", () => {
    const list = [
      market({ id: "t-late", closesAt: 300, title: "B" }),
      market({ id: "t-tie-b", closesAt: 200, title: "B" }),
      market({ id: "t-tie-a", closesAt: 200, title: "A" }),
      market({ id: "settled", status: "resolved", closesAt: 1 }),
      rating("r-1", { closesAt: 500 }),
    ];
    const ids = marketsRelatedToTeam(list, [HASH]).map((entry) => entry.market.id);
    expect(ids).toEqual(["r-1", "t-tie-a", "t-tie-b", "t-late", "settled"]);
    expect(marketsRelatedToTeam(list, [HASH]).map((entry) => entry.relation)).toEqual([
      "rating",
      "tournament",
      "tournament",
      "tournament",
      "tournament",
    ]);
  });
});
