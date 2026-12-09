import { describe, expect, it } from "vitest";
import {
  buildScholarCsvRows,
  formatScholarsCsv,
  parseScholarsCsv,
  type DisciplineInput,
} from "../src/csv";

const sample: DisciplineInput[] = [
  {
    kind: "subfield",
    name: "Accounting",
    scholars: [
      {
        id: "A1",
        display_name: "Robert S. Kaplan",
        h_index: 92,
        rank: 1,
        score: 9.9,
        primary_field: "Business, Management and Accounting",
      },
      {
        id: "A2",
        display_name: 'Ada "Quoted" Name',
        h_index: 40,
        rank: 2,
        score: 9.8,
        primary_field: "Business, Management and Accounting",
      },
    ],
  },
  {
    kind: "field",
    name: "Mathematics",
    scholars: [
      {
        id: "A1",
        display_name: "Robert S. Kaplan",
        h_index: 92,
        rank: 10,
        score: 8.5,
        primary_field: "Business, Management and Accounting",
      },
      {
        id: "A3",
        display_name: "Field Only Scholar",
        h_index: 55,
        rank: 3,
        score: 9.5,
        primary_field: "Mathematics",
      },
    ],
  },
];

describe("scholar CSV", () => {
  it("emits one subfield row plus field-only scholars", () => {
    const rows = buildScholarCsvRows(sample);
    expect(rows).toEqual([
      {
        name: "Robert S. Kaplan",
        h_index: 92,
        field: "Business, Management and Accounting",
        subfield: "Accounting",
        subfield_rating: 9.9,
        subfield_ranking: 1,
      },
      {
        name: 'Ada "Quoted" Name',
        h_index: 40,
        field: "Business, Management and Accounting",
        subfield: "Accounting",
        subfield_rating: 9.8,
        subfield_ranking: 2,
      },
      {
        name: "Field Only Scholar",
        h_index: 55,
        field: "Mathematics",
        subfield: "",
        subfield_rating: 9.5,
        subfield_ranking: 3,
      },
    ]);
  });

  it("round-trips through CSV text with quoted commas and quotes", () => {
    const rows = buildScholarCsvRows(sample);
    const text = formatScholarsCsv(rows);
    expect(text.startsWith("name,h_index,field,subfield,subfield_rating,subfield_ranking\n")).toBe(true);
    expect(text).toContain('"Business, Management and Accounting"');
    expect(text).toContain('"Ada ""Quoted"" Name"');
    expect(parseScholarsCsv(text)).toEqual(rows);
  });

  it("rejects a wrong header", () => {
    expect(() => parseScholarsCsv("a,b,c\n1,2,3\n")).toThrow(/header must be/);
  });
});
