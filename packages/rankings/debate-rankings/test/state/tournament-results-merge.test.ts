/**
 * @fileoverview Joining this browser's tournament results with the account's
 * (`saved_tournament_results`): by id, this browser's copy wins, invalid or
 * repeated account records are dropped, and the two "only" lists say what to
 * upload and what to adopt.
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { isValidTournamentResultRecord } from "../../src/state/savedTournamentResults";
import {
  listTournamentResults,
  mergeTournamentResults,
  replaceTournamentResults,
  type TournamentResultRecord,
} from "../../src/state/tournamentResults";
import { draftToTournamentResult } from "../../src/leaderboard/standings/TournamentResultsPanel";

const result = (id: string, overrides: Partial<TournamentResultRecord> = {}): TournamentResultRecord => ({
  id,
  teamId: "Lexington AB",
  tournamentName: "Glenbrooks",
  date: "2026-11-21",
  division: "Varsity",
  bidLevel: 2,
  finish: "quarterfinalist",
  prelimWins: 5,
  prelimLosses: 2,
  ...overrides,
});

describe("mergeTournamentResults", () => {
  it("keeps every result once, this browser's first, and splits what each side lacks", () => {
    const local = [result("a"), result("b")];
    const account = [result("b", { teamId: "changed elsewhere" }), result("c")];
    const { merged, localOnly, accountOnly } = mergeTournamentResults(local, account);
    expect(merged.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(merged[1].teamId).toBe("Lexington AB");
    expect(localOnly.map((r) => r.id)).toEqual(["a"]);
    expect(accountOnly.map((r) => r.id)).toEqual(["c"]);
  });

  it("drops account records that fail validation or repeat an id", () => {
    const bad = { ...result("bad"), finish: "winner" } as unknown as TournamentResultRecord;
    const { merged, accountOnly, localOnly } = mergeTournamentResults(
      [result("a")],
      [bad, result("c"), result("c", { teamId: "dupe" })],
      isValidTournamentResultRecord,
    );
    expect(accountOnly.map((r) => r.id)).toEqual(["c"]);
    expect(merged.find((r) => r.id === "c")?.teamId).toBe("Lexington AB");
    expect(localOnly.map((r) => r.id)).toEqual(["a"]);
  });

  it("handles empty sides", () => {
    expect(mergeTournamentResults([], [])).toEqual({ merged: [], localOnly: [], accountOnly: [] });
    expect(mergeTournamentResults([], [result("x")]).accountOnly).toHaveLength(1);
    expect(mergeTournamentResults([result("x")], []).localOnly).toHaveLength(1);
  });
});

describe("replaceTournamentResults", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });

  it("overwrites the stored history", () => {
    replaceTournamentResults([result("a")]);
    replaceTournamentResults([result("b"), result("c")]);
    expect(listTournamentResults().map((r) => r.id)).toEqual(["b", "c"]);
  });
});

describe("draftToTournamentResult", () => {
  const draft = {
    teamId: " Lexington AB ",
    tournamentName: "Glenbrooks",
    date: "2026-11-21",
    division: "Varsity",
    finish: "semifinalist" as const,
    bidLevel: "3",
    prelimWins: "6",
    prelimLosses: "1",
    school: "Lexington",
    level: "high-school" as const,
    entries: "80",
    schoolCount: "16",
  };

  it("trims text and reads whole-number counts", () => {
    expect(draftToTournamentResult(draft, "id-1")).toEqual({
      id: "id-1",
      teamId: "Lexington AB",
      tournamentName: "Glenbrooks",
      date: "2026-11-21",
      division: "Varsity",
      finish: "semifinalist",
      bidLevel: 3,
      prelimWins: 6,
      prelimLosses: 1,
      school: "Lexington",
      level: "high-school",
      entries: 80,
      schoolCount: 16,
    });
  });

  it("rejects a missing field or a count that isn't a whole number", () => {
    expect(draftToTournamentResult({ ...draft, teamId: "  " }, "id")).toBeNull();
    expect(draftToTournamentResult({ ...draft, date: "" }, "id")).toBeNull();
    expect(draftToTournamentResult({ ...draft, prelimWins: "2.5" }, "id")).toBeNull();
    expect(draftToTournamentResult({ ...draft, bidLevel: "-1" }, "id")).toBeNull();
    expect(draftToTournamentResult({ ...draft, prelimLosses: "" }, "id")).not.toBeNull();
  });
});
