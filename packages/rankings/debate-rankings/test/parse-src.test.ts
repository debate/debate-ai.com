import { describe, expect, it } from "vite-plus/test";
import { parseCsv, parseFieldStatistics, parseFullRankings } from "../src/parse";

describe("parseCsv (edge cases)", () => {
  it("returns no rows for empty or blank input", () => {
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("\n\n\r\n")).toEqual([]);
  });

  it("handles CRLF, lone CR and LF line endings alike", () => {
    const expected = [["a", "b"], ["1", "2"]];
    expect(parseCsv("a,b\r\n1,2\r\n")).toEqual(expected);
    expect(parseCsv("a,b\n1,2\n")).toEqual(expected);
    expect(parseCsv("a,b\r1,2\r")).toEqual(expected);
  });

  it("keeps the last row when there is no trailing newline", () => {
    expect(parseCsv("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("preserves empty cells, including a trailing one", () => {
    expect(parseCsv("a,,c\n1,2,\n")).toEqual([["a", "", "c"], ["1", "2", ""]]);
  });

  it("keeps newlines inside quoted cells", () => {
    expect(parseCsv('a,"line1\nline2"\n')).toEqual([["a", "line1\nline2"]]);
  });

  it("treats a quoted empty cell as an empty string, not a dropped row", () => {
    expect(parseCsv('a,""\n')).toEqual([["a", ""]]);
  });

  it("does not trim whitespace in cells", () => {
    expect(parseCsv(" a , b \n")).toEqual([[" a ", " b "]]);
  });
});

describe("parseFullRankings (src)", () => {
  const HEADER =
    "Rank,School,Name,Adjusted Rating,Deviation,Matches,Rating,Hash,Aff Win Rate,Neg Win Rate,Aff Elim Win Rate,Neg Elim Win Rate";

  it("returns [] for empty text or a header-only file", () => {
    expect(parseFullRankings("")).toEqual([]);
    expect(parseFullRankings(`${HEADER}\n`)).toEqual([]);
  });

  it("falls back to the row position when Rank is missing or not a number", () => {
    const rows = parseFullRankings(
      "Rank,Name,Rating\n,Alpha,1500\nnan,Beta,1400\nx,Gamma,1300\n",
    );
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
  });

  it("treats nan/NaN/empty/garbage numerics as null or 0 depending on the field", () => {
    const [row] = parseFullRankings(
      `${HEADER}\n5,S,N,NaN,abc,,1500,h,nan,Infinity, ,12\n`,
    );
    expect(row.adjustedRating).toBe(0);
    expect(row.deviation).toBe(0);
    expect(row.matches).toBe(0);
    expect(row.affWinRate).toBeNull();
    expect(row.negWinRate).toBeNull(); // Infinity is not finite
    expect(row.affElimWinRate).toBeNull();
    expect(row.negElimWinRate).toBe(12);
  });

  it("trims whitespace around header names and numbers", () => {
    const [row] = parseFullRankings(" Rank , Name ,Rating\n 7 ,Zed, 1234.5 \n");
    expect(row.rank).toBe(7);
    expect(row.name).toBe("Zed");
    expect(row.rating).toBe(1234.5);
  });

  it("defaults missing text columns to empty strings", () => {
    const [row] = parseFullRankings("Rank,Rating\n1,1500\n");
    expect(row.school).toBe("");
    expect(row.name).toBe("");
    expect(row.hash).toBe("");
    expect(row.affWinRate).toBeNull();
  });

  it("tolerates short rows (fewer cells than headers)", () => {
    const [row] = parseFullRankings("Rank,School,Name,Rating\n3,Emory\n");
    expect(row.rank).toBe(3);
    expect(row.school).toBe("Emory");
    expect(row.name).toBe("");
    expect(row.rating).toBe(0);
  });

  it("uses the full Adjusted Rating column when present, even if 0", () => {
    const [row] = parseFullRankings("Rank,Rating,Adjusted Rating\n1,1600,0\n");
    expect(row.adjustedRating).toBe(0);
    expect(row.rating).toBe(1600);
  });

  it("keeps the trimmed-file adjusted rating equal to Rating (even when Rating is missing)", () => {
    const [row] = parseFullRankings("Rank,Name\n1,A\n");
    expect(row.adjustedRating).toBe(0);
    expect(row.rating).toBe(0);
  });

  it("handles negative and zero values", () => {
    const [row] = parseFullRankings("Rank,Rating,Deviation,Aff Win Rate\n1,-5.5,0,0\n");
    expect(row.rating).toBe(-5.5);
    expect(row.deviation).toBe(0);
    expect(row.affWinRate).toBe(0);
  });

  it("parses many rows in order and handles quoted school names", () => {
    const rows = parseFullRankings(
      'Rank,School,Name,Rating\n1,"A, B HS",X,1\n2,"Q ""Quoted"" HS",Y,2\n',
    );
    expect(rows.map((r) => r.school)).toEqual(["A, B HS", 'Q "Quoted" HS']);
  });
});

describe("parseFieldStatistics (src)", () => {
  const WIN = "Aff Win Rate,Neg Win Rate,Aff Elim Win Rate,Neg Elim Win Rate";

  it("returns null for empty input and header-only input", () => {
    expect(parseFieldStatistics("")).toBeNull();
    expect(parseFieldStatistics(`${WIN}\n`)).toBeNull();
  });

  it("reads the aff rating advantage and all four side weights", () => {
    expect(
      parseFieldStatistics(
        `${WIN},Aff Rating Advantage,Aff Side Weight,Neg Side Weight,Aff Elim Side Weight,Neg Elim Side Weight\n` +
          "51.8,48.2,70.37,29.63,22.5,1.1,0.9,1.2,0.8\n",
      ),
    ).toEqual({
      affWinRate: 51.8,
      negWinRate: 48.2,
      affElimWinRate: 70.37,
      negElimWinRate: 29.63,
      affRatingAdvantage: 22.5,
      sideWeights: { aff: 1.1, neg: 0.9, affElim: 1.2, negElim: 0.8 },
    });
  });

  it("leaves sideWeights null when any one of the four is missing or nan", () => {
    const cols = "Aff Side Weight,Neg Side Weight,Aff Elim Side Weight,Neg Elim Side Weight";
    expect(parseFieldStatistics(`${cols}\n1,1,1,\n`)?.sideWeights).toBeNull();
    expect(parseFieldStatistics(`${cols}\n1,1,nan,1\n`)?.sideWeights).toBeNull();
    expect(parseFieldStatistics("Aff Side Weight\n1\n")?.sideWeights).toBeNull();
  });

  it("accepts a zero side weight (zero is not 'missing')", () => {
    const cols = "Aff Side Weight,Neg Side Weight,Aff Elim Side Weight,Neg Elim Side Weight";
    expect(parseFieldStatistics(`${cols}\n0,0,0,0\n`)?.sideWeights).toEqual({
      aff: 0, neg: 0, affElim: 0, negElim: 0,
    });
  });

  it("returns nulls for everything when columns are absent", () => {
    expect(parseFieldStatistics("Other\n1\n")).toEqual({
      affWinRate: null,
      negWinRate: null,
      affElimWinRate: null,
      negElimWinRate: null,
      affRatingAdvantage: null,
      sideWeights: null,
    });
  });

  it("only reads the first data row", () => {
    expect(parseFieldStatistics("Aff Win Rate\n10\n99\n")?.affWinRate).toBe(10);
  });

  it("supports a negative rating advantage", () => {
    expect(parseFieldStatistics("Aff Rating Advantage\n-12.5\n")?.affRatingAdvantage).toBe(-12.5);
  });
});
