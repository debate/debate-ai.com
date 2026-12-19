import { describe, expect, it } from "vite-plus/test";
import type { Node as PMNode } from "prosemirror-model";
import { schema } from "../src/schema/index";
import {
  cardHighlightInfo,
  citeAuthorYear,
  citeReadLabel,
  firstAuthorLastName,
  formatCiteLabel,
} from "../src/editor/card-read-info";

const t = (text: string, ...marks: string[]) => schema.text(text, marks.map((m) => schema.marks[m]!.create({})));

function cardOf(...kids: PMNode[]): PMNode {
  return schema.nodes.card!.create(null, [schema.nodes.tag!.create(null, schema.text("Tag")), ...kids]);
}
const body = (...kids: PMNode[]) => schema.nodes.card_body!.create(null, kids);
const cite = (...kids: PMNode[]) => schema.nodes.cite_paragraph!.create(null, kids);

describe("cardHighlightInfo", () => {
  it("separates highlight from shading, ignores blank text and caches per node", () => {
    const plain = cardOf(body(t("plain")));
    expect(cardHighlightInfo(plain)).toEqual({ hasHighlight: false, hasShading: false });
    expect(cardHighlightInfo(plain)).toBe(cardHighlightInfo(plain));

    const shaded = cardOf(body(t("shade", "shading")));
    expect(cardHighlightInfo(shaded)).toEqual({ hasHighlight: false, hasShading: true });

    const lit = cardOf(body(t("lit", "highlight", "shading")));
    expect(cardHighlightInfo(lit)).toEqual({ hasHighlight: true, hasShading: true });

    const blank = cardOf(body(t("   ", "highlight")));
    expect(cardHighlightInfo(blank).hasHighlight).toBe(false);

    const bold = cardOf(body(t("under", "underline_mark")));
    expect(cardHighlightInfo(bold)).toEqual({ hasHighlight: false, hasShading: false });
  });

  it("looks inside tables in the card, skipping their non-paragraph content", () => {
    const table = schema.nodes["table"];
    const row = schema.nodes["table_row"];
    const cell = schema.nodes["table_cell"];
    if (!table || !row || !cell) return;
    const cellNode = cell.create(null, schema.nodes.paragraph!.create(null, t("in table", "highlight")));
    const tbl = table.create(null, row.create(null, cellNode));
    expect(cardHighlightInfo(cardOf(tbl)).hasHighlight).toBe(true);
  });
});

describe("citeAuthorYear", () => {
  it("expands two-digit years around the 2030 pivot and keeps four-digit years", () => {
    expect(citeAuthorYear(cite(t("Smith 21", "cite_mark"))).year).toBe(2021);
    expect(citeAuthorYear(cite(t("Smith 85", "cite_mark"))).year).toBe(1985);
    expect(citeAuthorYear(cite(t("Smith, 2019"))).year).toBe(2019);
    expect(citeAuthorYear(cite(t("Smith & Jones '19"))).lastName).toBe("Smith");
    expect(citeAuthorYear(cite(t("Smith et al. 2019"))).lastName).toBe("Smith");
  });

  it("caches per node", () => {
    const node = cite(t("Smith 21"));
    expect(citeAuthorYear(node)).toBe(citeAuthorYear(node));
  });

  it("falls back to the cite extractor for longer cites and gives nothing for an empty one", () => {
    const long = citeAuthorYear(cite(t("John Smith, Professor at Harvard, 2021, \"Climate\", https://example.com")));
    expect(long.year === null || typeof long.year === "number").toBe(true);
    expect(citeAuthorYear(cite())).toEqual({ lastName: null, year: null });
    expect(citeAuthorYear(cite(t("   ")))).toEqual({ lastName: null, year: null });
    const noYear = citeAuthorYear(cite(t("something without any recognizable structure at all really")));
    expect(noYear.year).toBeNull();
  });
});

describe("author and label formatting", () => {
  it("reduces an author string to the first last name, or null for phrases and blanks", () => {
    expect(firstAuthorLastName("Smith & Jones")).toBe("Smith");
    expect(firstAuthorLastName("Smith, Jones")).toBe("Smith");
    expect(firstAuthorLastName("Smith et al.")).toBe("Smith");
    expect(firstAuthorLastName("")).toBeNull();
    expect(firstAuthorLastName("one two three four five")).toBeNull();
  });

  it("formats labels for numbers, ND, missing parts and non-finite years", () => {
    expect(formatCiteLabel({ lastName: "Smith", year: 2021 })).toBe("Smith 21");
    expect(formatCiteLabel({ lastName: "Smith", year: -2005.7 })).toBe("Smith 05");
    expect(formatCiteLabel({ lastName: "Smith", year: "ND" })).toBe("Smith ND");
    expect(formatCiteLabel({ lastName: "Smith", year: null })).toBe("Smith");
    expect(formatCiteLabel({ lastName: null, year: 2021 })).toBe("21");
    expect(formatCiteLabel({ lastName: "Smith", year: Number.NaN })).toBe("Smith");
    expect(formatCiteLabel({ lastName: null, year: null })).toBeNull();
  });

  it("only labels a cite when both the author and a numeric year parsed", () => {
    expect(citeReadLabel(cite(t("Smith 21", "cite_mark")))).toBe("Smith 21");
    expect(citeReadLabel(cite())).toBeNull();
    expect(citeReadLabel(cite(t("Smith ND")))).toBeNull();
  });
});
