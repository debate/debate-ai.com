import { describe, expect, it } from "vite-plus/test";
import { parseCaselistCites, splitQuote } from "../src/extractors/caselist-cites";
import { htmlToPlainText, recutQuote } from "../src/extractors/quote-recut";

const FARQUHAR_CITE =
  "Farquhar 17 [Sebastian Farquhar, Research scientist, 2017, Global Priorities Project, https://um.fi/x.pdf //Lunde " +
  "There are several reasons why existential risks are much worse than other catastrophes AND " +
  "the loss of all future generations AND which are less severe...";

const SOURCE_HTML =
  "<article><h1>Existential Risk</h1><p>Intro paragraph about risk.</p>" +
  "<p>There are several reasons why existential risks are much worse than other catastrophes, " +
  "even those that kill billions. Extinction would mean the permanent loss of all future generations, " +
  "who might number in the trillions. Such an event is categorically worse than events which are less severe. " +
  "That is the whole argument.</p></article>";

const parts = (cite: string) => parseCaselistCites(cite).cites[0]!.quote.parts;

describe("recutQuote", () => {
  it("fills the AND elisions from the source and keeps the cut text separate", () => {
    const result = recutQuote(htmlToPlainText(SOURCE_HTML), parts(FARQUHAR_CITE));
    expect(result.status).toBe("matched");
    expect(result.confidence).toBeGreaterThan(0.9);
    expect(result.pieces.map((piece) => piece.kind)).toEqual(["cut", "fill", "cut", "fill", "cut", "elision"]);
    expect(result.text).toBe(
      "There are several reasons why existential risks are much worse than other catastrophes, " +
        "even those that kill billions. Extinction would mean the permanent loss of all future generations, " +
        "who might number in the trillions. Such an event is categorically worse than events which are less severe [\u2026]",
    );
    expect(result.pieces[1]!.text).toContain("even those that kill billions");
    expect(result.filledWords).toBeGreaterThan(10);
    expect(result.segments.map((segment) => segment.method)).toEqual(["exact", "fuzzy", "exact"]);
    expect(result.confidence).toBeLessThan(1);
  });

  it("does not add text before a leading elision or after a trailing one", () => {
    const result = recutQuote("alpha beta gamma delta epsilon zeta", splitQuote("AND gamma delta AND").parts);
    expect(result.text).toBe("[\u2026] gamma delta [\u2026]");
    expect(result.pieces.map((piece) => piece.kind)).toEqual(["elision", "cut", "elision"]);
  });

  it("matches fuzzily when the extraction differs by a few words", () => {
    const source =
      "Prologue. There are several reasons why existential risks are much more worse than other catastrophes, then a long middle section, " +
      "and finally the loss of all future generations occurs.";
    const result = recutQuote(
      source,
      splitQuote(
        "There are several reasons why existential risks are much worse than other catastrophes AND the loss of all future generations",
      ).parts,
    );
    expect(result.status).toBe("matched");
    expect(result.segments[0]).toMatchObject({ found: true, method: "fuzzy" });
    expect(result.segments[0]!.score).toBeGreaterThanOrEqual(0.8);
    expect(result.text).toContain("a long middle section");
  });

  it("matches across punctuation, case, curly quotes and accents", () => {
    const result = recutQuote("He said: \u201CDon\u2019t panic\u201D \u2014 Caf\u00E9 culture is NOT dead, merely resting.", splitQuote("don't panic AND cafe culture is not dead").parts);
    expect(result.status).toBe("matched");
    expect(result.text).toBe("Don\u2019t panic\u201D \u2014 Caf\u00E9 culture is NOT dead");
  });

  it("reports a partial result when only some segments are in the source and never bridges a missing one", () => {
    const result = recutQuote(
      "one two three four five six seven eight nine ten",
      splitQuote("two three four AND something entirely different from this source AND nine ten").parts,
    );
    expect(result.status).toBe("partial");
    expect(result.segments.map((segment) => segment.found)).toEqual([true, false, true]);
    expect(result.pieces.map((piece) => piece.kind)).toEqual(["cut", "elision", "missing", "elision", "cut"]);
    expect(result.text).not.toContain("five six seven eight");
    expect(result.text).toContain("something entirely different from this source");
  });

  it("returns not_found without inventing text when nothing matches", () => {
    const result = recutQuote("Completely unrelated page about gardening and soil.", splitQuote("The quick brown fox AND jumps over the lazy dog today").parts);
    expect(result).toMatchObject({ status: "not_found", confidence: 0, text: "" });
    expect(result.pieces.map((piece) => piece.kind)).toEqual(["missing", "elision", "missing"]);
  });

  it("requires segments to appear in order", () => {
    const result = recutQuote("second part here. first part there.", splitQuote("first part there AND second part here").parts);
    expect(result.segments.map((segment) => segment.found)).toEqual([true, false]);
    expect(result.status).toBe("partial");
  });

  it("never throws on empty or odd input", () => {
    expect(recutQuote("", splitQuote("abc def").parts).status).toBe("not_found");
    expect(recutQuote("some text", []).status).toBe("not_found");
    expect(recutQuote(undefined as unknown as string, splitQuote("abc").parts).status).toBe("not_found");
    expect(recutQuote("text", [{ kind: "elision", marker: "AND" }]).status).toBe("not_found");
  });
});

describe("htmlToPlainText", () => {
  it("drops tags, scripts and styles, decodes entities and keeps block breaks as spaces", () => {
    expect(htmlToPlainText("<style>p{}</style><p>A &amp; B</p><p>C&nbsp;&#8212;&#x41;</p><script>x()</script>")).toBe("A & B C \u2014A");
  });

  it("handles non-string input", () => {
    expect(htmlToPlainText(undefined as unknown as string)).toBe("");
  });
});
