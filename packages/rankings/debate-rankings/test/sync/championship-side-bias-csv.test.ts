import { describe, expect, it } from "vite-plus/test";
import {
  isElimRoundCsv,
  mergeSideBiasRecord,
  parseRoundCsv,
  recordFromRoundCsvs,
} from "../../src/sync/championship-side-bias-csv";
import { championshipSideBias, sideBiasSeries } from "../../src/side-bias";

const TABS = "\t".repeat(8);

const prelimCsv = (...wins: string[]) =>
  [
    `Aff,Neg,Judge,Win,"Aff${TABS}Points","Neg${TABS}Points"`,
    ...wins.map((win, i) => `Team A${i},Team B${i},Judge ${i},${win},"Speaker${TABS}28.5","Other${TABS}28.0"`),
  ].join("\n");

const elimCsv = (...wins: string[]) =>
  [
    "Aff,Neg,Judges,Votes,Win",
    ...wins.map(
      (win, i) => `Team A${i},Team B${i},"Judge 1${TABS}Judge 2${TABS}Judge 3","Aff${TABS}Neg${TABS}Aff","${win}"`,
    ),
  ].join("\n");

describe("isElimRoundCsv", () => {
  it("treats a round without speaker-point columns as an elimination round", () => {
    expect(isElimRoundCsv(["Aff", "Neg", "Judges", "Votes", "Win"])).toBe(true);
    expect(isElimRoundCsv(["Aff", "Neg", "Judge", "Win", `Aff${TABS}Points`, `Neg${TABS}Points`])).toBe(false);
    expect(isElimRoundCsv(["Aff", "Neg", "Judges", "Votes", "Win", `Aff${TABS}Points`])).toBe(false);
  });
});

describe("parseRoundCsv", () => {
  it("reads prelim winners, whatever the case of the side", () => {
    expect(parseRoundCsv(prelimCsv("Aff", "Neg", "AFF"))).toEqual([
      { winner: "aff", elim: false },
      { winner: "neg", elim: false },
      { winner: "aff", elim: false },
    ]);
  });

  it("reads the side after the vote count in an elim, and PF's pro/con", () => {
    expect(parseRoundCsv(elimCsv(`2-1${TABS}NEG`, `3-0${TABS}AFF`))).toEqual([
      { winner: "neg", elim: true },
      { winner: "aff", elim: true },
    ]);
    const pf = ["Pro,Con,Judges,Votes,Win", `A,B,"J1","Pro","3-0${TABS}PRO"`, `C,D,"J1","Con","2-1${TABS}CON"`].join("\n");
    expect(parseRoundCsv(pf)).toEqual([
      { winner: "aff", elim: true },
      { winner: "neg", elim: true },
    ]);
  });

  it("skips byes, forfeits and blank results", () => {
    expect(parseRoundCsv(elimCsv("Lynbrook BZ advances", `3-0${TABS}AFF`, ""))).toEqual([{ winner: "aff", elim: true }]);
    expect(parseRoundCsv(prelimCsv("Aff", "", "Bye"))).toEqual([{ winner: "aff", elim: false }]);
  });

  it("returns nothing for an empty file or one without a Win column", () => {
    expect(parseRoundCsv("")).toEqual([]);
    expect(parseRoundCsv("Aff,Neg\nA,B")).toEqual([]);
  });
});

describe("recordFromRoundCsvs", () => {
  const csvs = [prelimCsv("Aff", "Neg", "Neg"), prelimCsv("Aff", "Aff"), elimCsv(`3-0${TABS}AFF`, `2-1${TABS}NEG`)];

  it("pools every round file into overall and elim counts", () => {
    expect(recordFromRoundCsvs("pf", 2026, csvs)).toEqual({
      format: "pf",
      year: 2026,
      tabroomId: 36156,
      rounds: 7,
      affWins: 4,
      elimRounds: 2,
      elimAffWins: 1,
    });
  });

  it("uses the NDT for college and returns null outside the registry or without rounds", () => {
    expect(recordFromRoundCsvs("college", 2026, csvs)?.tabroomId).toBe(39306);
    expect(recordFromRoundCsvs("pf", 1999, csvs)).toBeNull();
    expect(recordFromRoundCsvs("pf", 2026, [])).toBeNull();
  });

  it("feeds the rates the UI derives", () => {
    const record = recordFromRoundCsvs("pf", 2026, csvs)!;
    const dataset = { generatedAt: "2026-11-29T00:00:00.000Z", records: [record] };
    expect(championshipSideBias("pf", 2026, dataset)).toMatchObject({ affWinRate: 57.14, elimAffWinRate: 50 });
    const pf = sideBiasSeries(2026, dataset).find((s) => s.format === "pf");
    expect(pf?.points).toHaveLength(1);
    expect(pf?.average?.affWinRate).toBe(57.14);
  });
});

describe("mergeSideBiasRecord", () => {
  const row = (format: "pf" | "ld", year: number, rounds: number) => ({
    format,
    year,
    tabroomId: 1,
    rounds,
    affWins: 0,
    elimRounds: 0,
    elimAffWins: 0,
  });

  it("replaces the same format and season and keeps the rest sorted", () => {
    const merged = mergeSideBiasRecord([row("pf", 2025, 1), row("ld", 2026, 2)], row("pf", 2026, 3));
    expect(merged.map((r) => `${r.format}${r.year}`)).toEqual(["ld2026", "pf2025", "pf2026"]);
    expect(mergeSideBiasRecord(merged, row("pf", 2025, 9)).find((r) => r.format === "pf" && r.year === 2025)?.rounds).toBe(9);
  });
});
