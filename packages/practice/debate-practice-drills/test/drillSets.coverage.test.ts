// @vitest-environment jsdom
/**
 * @fileoverview `state/drillSets` without a `localStorage` global, and the
 * stable orderings of the panel view and review calendar when records or
 * events tie on their first sort key.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  buildDrillReviewCalendarEvents,
  buildDrillSetsPanelView,
  listDrillSets,
  saveDrillSet,
  type DrillSetRecord,
} from "../src/state/drillSets";

const drill = (prompt: string) => ({ kind: "overview" as const, rowIndex: null, prompt, difficulty: "medium" as const });
const record = (roundId: string, sideKey: string): DrillSetRecord => ({ roundId, sideKey, drills: [drill("p")] });

describe("drill sets without browser storage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads as empty and ignores writes when localStorage is missing", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(listDrillSets()).toEqual([]);
    expect(() => saveDrillSet(record("r", "aff"))).not.toThrow();
    expect(listDrillSets()).toEqual([]);
  });
});

describe("drill set orderings", () => {
  beforeEach(() => localStorage.clear());

  it("orders a round's drill sets by side when the round ids match", () => {
    localStorage.setItem(
      "drillSets",
      JSON.stringify([record("round-b", "neg"), record("round-a", "neg"), record("round-a", "aff")]),
    );
    expect(buildDrillSetsPanelView().map((r) => `${r.roundId}:${r.sideKey}`)).toEqual([
      "round-a:aff",
      "round-a:neg",
      "round-b:neg",
    ]);
  });

  it("orders same-day review events by label", () => {
    const events = buildDrillReviewCalendarEvents([
      { roundId: "z-round", drills: [drill("Zeta prompt")], scheduledReviewAt: { 0: "2030-01-02" } },
      { roundId: "a-round", drills: [drill("Alpha prompt")], scheduledReviewAt: { 0: "2030-01-02" } },
      { roundId: "m-round", drills: [drill("Early prompt")], scheduledReviewAt: { 0: "2030-01-01" } },
    ]);
    expect(events.map((e) => e.dayKey)).toEqual(["2030-01-01", "2030-01-02", "2030-01-02"]);
    expect(events.map((e) => e.label.split("round ")[1])).toEqual(["m-round", "a-round", "z-round"]);
  });
});
