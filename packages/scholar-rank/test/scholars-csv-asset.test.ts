import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseScholarsCsv, SCHOLAR_CSV_COLUMNS } from "../src/csv";

const CSV_PATH = path.join(import.meta.dirname, "../out/scholars.csv");

describe("committed scholars.csv", () => {
  it("parses and keeps only the slim columns", () => {
    const rows = parseScholarsCsv(readFileSync(CSV_PATH, "utf8"));
    expect(rows.length).toBeGreaterThan(10_000);
    expect(SCHOLAR_CSV_COLUMNS).toEqual([
      "name",
      "h_index",
      "field",
      "subfield",
      "subfield_rating",
      "subfield_ranking",
    ]);
    const top = rows.find((row) => row.subfield_ranking === 1 && row.subfield);
    expect(top?.name.length).toBeGreaterThan(0);
    expect(top?.h_index).toBeGreaterThan(0);
    expect(top?.field.length).toBeGreaterThan(0);
    expect(top?.subfield_rating).toBeGreaterThan(0);
  });
});
