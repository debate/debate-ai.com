import { describe, expect, it } from "vite-plus/test";
import type { PublishedRound, ResultsIndexEvent } from "../src/ui/client";
import {
  chooseUpcomingPreview,
  hasUpcomingPreview,
  latestElimCandidate,
  latestPairingRound,
} from "../src/ui/pages/UpcomingTournamentPreview";

const round = (partial: Partial<PublishedRound> & Pick<PublishedRound, "id" | "name" | "type">): PublishedRound => ({
  label: null,
  Event: { id: 1, name: "Lincoln Douglas", abbr: "LD", type: "debate" },
  ...partial,
});

const event = (partial: Partial<ResultsIndexEvent> & Pick<ResultsIndexEvent, "id" | "abbr">): ResultsIndexEvent => ({
  name: partial.name ?? partial.abbr,
  type: "debate",
  ResultSets: [],
  ...partial,
});

describe("upcoming preview helpers", () => {
  it("detects when a row can expand", () => {
    expect(hasUpcomingPreview([], {})).toBe(false);
    expect(hasUpcomingPreview([round({ id: 1, name: 1, type: "prelim" })], {})).toBe(true);
    expect(
      hasUpcomingPreview([], {
        1: event({ id: 1, abbr: "LD", ResultSets: [{ id: 9, tag: "final", label: "Final Places", createdAt: "2026-01-02T00:00:00Z" }] }),
      }),
    ).toBe(true);
  });

  it("picks the highest-numbered round as the latest pairing", () => {
    const rounds = [round({ id: 1, name: 2, type: "prelim" }), round({ id: 2, name: 5, type: "prelim" }), round({ id: 3, name: 4, type: "prelim" })];
    expect(latestPairingRound(rounds)?.id).toBe(2);
    expect(latestPairingRound([])).toBeNull();
  });

  it("finds elim activity from result sets or elim rounds", () => {
    const results = {
      1: event({
        id: 1,
        abbr: "LD",
        ResultSets: [
          { id: 10, tag: "bracket", label: "Bracket", createdAt: "2026-01-01T12:00:00Z" },
          { id: 11, tag: "final", label: "Final Places", createdAt: "2026-01-02T12:00:00Z" },
        ],
      }),
    };
    expect(latestElimCandidate(results, [])?.at).toBe(Date.parse("2026-01-02T12:00:00Z"));
    expect(
      latestElimCandidate({}, [round({ id: 4, name: 16, type: "elim" })])?.event.abbr,
    ).toBe("LD");
  });

  it("prefers newer elim results over older pairings", () => {
    const rounds = [round({ id: 1, name: 6, type: "prelim" })];
    const results = {
      1: event({
        id: 1,
        abbr: "LD",
        ResultSets: [{ id: 10, tag: "final", label: "Final Places", createdAt: "2026-01-03T00:00:00Z" }],
      }),
    };
    expect(
      chooseUpcomingPreview({
        rounds,
        results,
        pairingStart: "2026-01-01T00:00:00Z",
      })?.kind,
    ).toBe("elim");
  });

  it("prefers newer pairings over older elim results", () => {
    const rounds = [round({ id: 1, name: 6, type: "prelim" })];
    const results = {
      1: event({
        id: 1,
        abbr: "LD",
        ResultSets: [{ id: 10, tag: "bracket", label: "Bracket", createdAt: "2026-01-01T00:00:00Z" }],
      }),
    };
    expect(
      chooseUpcomingPreview({
        rounds,
        results,
        pairingStart: "2026-01-04T00:00:00Z",
      })?.kind,
    ).toBe("pairings");
  });

  it("prefers elim rounds over prelim pairings when elim has no timestamp", () => {
    const rounds = [round({ id: 1, name: 5, type: "prelim" }), round({ id: 2, name: 16, type: "elim" })];
    expect(
      chooseUpcomingPreview({
        rounds,
        results: {},
        pairingStart: "2026-01-04T00:00:00Z",
      })?.kind,
    ).toBe("elim");
  });

  it("shows pairings when only prelim rounds exist", () => {
    const rounds = [round({ id: 1, name: 3, type: "prelim" })];
    expect(chooseUpcomingPreview({ rounds, results: {}, pairingStart: "2026-01-01T00:00:00Z" })).toEqual({
      kind: "pairings",
      round: rounds[0],
    });
  });
});
