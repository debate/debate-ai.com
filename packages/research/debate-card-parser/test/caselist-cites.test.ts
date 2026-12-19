import { describe, expect, it } from "vite-plus/test";
import {
  cleanCiteUrl,
  expandShortYear,
  formatParsedCite,
  parseCaselistCites,
  shortCiteFromBlob,
  splitQuote,
  unescapeCaselistMarkdown,
} from "../src/extractors/caselist-cites";

const FARQUHAR =
  "Farquhar 17 \\[Sebastian Farquhar, Research scientist at DeepMind's safety team, 2017, Global Priorities Project, " +
  "https://um.fi/documents/35732/48132/existential\\_risk\\_diplo\\_report\\_2017.pdf //Lunde " +
  "There are several reasons why existential risks are much worse than other catastrophes AND " +
  "the loss of all future generations AND which are less severe...";

const ARGUMENT = [
  "## Extinction First",
  "",
  "The ROTB is to combat existential risk. Prefer it:",
  "",
  "1\\. Magnitude outweighs",
  "",
  FARQUHAR,
  "",
  "2\\. Time-frame is irreversible",
  "",
  "**Cordle 20** \\[Richard Cordle, Professor of Policy at Georgetown, 2020, Journal of Risk Studies\\] //JS " +
    "Extinction is unique in that no recovery is possible [sic] AND the stakes are infinite.",
].join("\n");

describe("parseCaselistCites", () => {
  it("parses the Farquhar cite with its escaped URL, cutter and elisions", () => {
    const [cite] = parseCaselistCites(FARQUHAR).cites;
    expect(cite).toBeDefined();
    expect(cite!.shortCite).toBe("Farquhar 17");
    expect(cite!.authors).toBe("Farquhar");
    expect(cite!.shortYear).toBe("17");
    expect(cite!.year).toBe("2017");
    expect(cite!.authorFull).toBe("Sebastian Farquhar");
    expect(cite!.qualifications).toBe("Research scientist at DeepMind's safety team");
    expect(cite!.source).toBe("Global Priorities Project");
    expect(cite!.url).toBe("https://um.fi/documents/35732/48132/existential_risk_diplo_report_2017.pdf");
    expect(cite!.cutter).toBe("Lunde");
    expect(cite!.quote.segments).toEqual([
      "There are several reasons why existential risks are much worse than other catastrophes",
      "the loss of all future generations",
      "which are less severe",
    ]);
    expect(cite!.quote.elisionCount).toBe(3);
    expect(cite!.quote.leadingElision).toBe(false);
    expect(cite!.quote.trailingElision).toBe(true);
    expect(cite!.quote.parts.map((part) => part.kind)).toEqual(["text", "elision", "text", "elision", "text", "elision"]);
  });

  it("splits a whole argument into heading, tag, numbered points and cites", () => {
    const parsed = parseCaselistCites(ARGUMENT);
    expect(parsed.heading).toBe("Extinction First");
    expect(parsed.tag).toBe("The ROTB is to combat existential risk. Prefer it:");
    expect(parsed.points).toEqual([
      { number: 1, text: "Magnitude outweighs" },
      { number: 2, text: "Time-frame is irreversible" },
    ]);
    expect(parsed.cites).toHaveLength(2);
    expect(parsed.cites[0]!.tag).toBe("Magnitude outweighs");
    expect(parsed.cites[1]!.tag).toBe("Time-frame is irreversible");
  });

  it("reads the Cordle cite: bold short cite, bracket closed before the cutter, no URL", () => {
    const cite = parseCaselistCites(ARGUMENT).cites[1]!;
    expect(cite.shortCite).toBe("Cordle 20");
    expect(cite.year).toBe("2020");
    expect(cite.authorFull).toBe("Richard Cordle");
    expect(cite.qualifications).toBe("Professor of Policy at Georgetown");
    expect(cite.source).toBe("Journal of Risk Studies");
    expect(cite.url).toBeUndefined();
    expect(cite.cutter).toBe("JS");
    expect(cite.quote.segments).toEqual([
      "Extinction is unique in that no recovery is possible [sic]",
      "the stakes are infinite.",
    ]);
  });

  it("finds several cites in one line and one blob", () => {
    const parsed = parseCaselistCites(
      "Impact is large. Ord and Hillebrand 2021 [Toby Ord, Oxford, 2021, https://example.org/ord] Risks are real AND grave. " +
        "Smith et al. 19 [John Smith, Duke, 2019] No url here.",
    );
    expect(parsed.cites.map((cite) => cite.shortCite)).toEqual(["Ord and Hillebrand 2021", "Smith et al. 19"]);
    expect(parsed.cites[0]!.authors).toBe("Ord and Hillebrand");
    expect(parsed.cites[0]!.url).toBe("https://example.org/ord");
    expect(parsed.cites[0]!.quote.segments).toEqual(["Risks are real", "grave."]);
    expect(parsed.cites[0]!.tag).toBe("Impact is large.");
    expect(parsed.cites[1]!.url).toBeUndefined();
    expect(parsed.cites[1]!.quote.segments).toEqual(["No url here."]);
  });

  it("keeps a cite without a closing bracket and cuts at the cutter initials", () => {
    const [cite] = parseCaselistCites("Bostrom 13 [Nick Bostrom, Oxford, 2013, https://nickbostrom.com/x //AB The future is vast.").cites;
    expect(cite!.url).toBe("https://nickbostrom.com/x");
    expect(cite!.cutter).toBe("AB");
    expect(cite!.quote.segments).toEqual(["The future is vast."]);
  });

  it("stops a quote at the next numbered point", () => {
    const parsed = parseCaselistCites(
      "Lee 18 [Ann Lee, MIT, 2018] First quote text.\n2\\. Another point\nKim 19 [Jo Kim, UCLA, 2019] Second quote.",
    );
    expect(parsed.cites[0]!.quote.raw).toBe("First quote text.");
    expect(parsed.points).toEqual([{ number: 2, text: "Another point" }]);
    expect(parsed.cites[1]!.tag).toBe("Another point");
  });

  it("returns a partial result for odd input and never throws", () => {
    for (const input of ["", "   ", "just some tag text", "17 [", "[[[", "Smith 17 [", "Smith 17 [//", "\\", "AND AND AND", "http://", "Smith 21 []"]) {
      expect(() => parseCaselistCites(input)).not.toThrow();
    }
    expect(parseCaselistCites("just some tag text")).toEqual({ tag: "just some tag text", points: [], cites: [] });
    expect(parseCaselistCites(undefined as unknown as string)).toEqual({ tag: "", points: [], cites: [] });
    const [bare] = parseCaselistCites("Smith 17 [").cites;
    expect(bare!.shortCite).toBe("Smith 17");
    expect(bare!.quote.segments).toEqual([]);
  });

  it("formats a parsed cite back to a citation line", () => {
    const [cite] = parseCaselistCites(FARQUHAR).cites;
    expect(formatParsedCite(cite!)).toBe(
      "Farquhar 17 [Sebastian Farquhar, Research scientist at DeepMind's safety team, 2017, Global Priorities Project, " +
        "https://um.fi/documents/35732/48132/existential_risk_diplo_report_2017.pdf]",
    );
  });

  it("parses curly-brace cites with a trailing title and bare cutter", () => {
    const [cite] = parseCaselistCites(
      'Munevar 14 {Gonzalo Munevar, philosopher of science, 2014, Space exploration} - ("Space exploration and human destiny") rory',
    ).cites;
    expect(cite).toBeDefined();
    expect(cite!.shortCite).toBe("Munevar 14");
    expect(cite!.authors).toBe("Munevar");
    expect(cite!.shortYear).toBe("14");
    expect(cite!.authorFull).toBe("Gonzalo Munevar");
    expect(cite!.qualifications).toBe("philosopher of science");
    expect(cite!.source).toBe("Space exploration and human destiny. Space exploration");
    expect(cite!.cutter).toBe("rory");
    expect(cite!.quote.segments).toEqual([]);
  });

  it("parses a curly-brace cite that keeps its quote after the title", () => {
    const [cite] = parseCaselistCites(
      'Lee 18 {Ann Lee, MIT, 2018, Journal of Risk} - ("Extinction risks") Prefer magnitude AND timeframe.',
    ).cites;
    expect(cite!.shortCite).toBe("Lee 18");
    expect(cite!.source).toBe("Extinction risks. Journal of Risk");
    expect(cite!.quote.segments).toEqual(["Prefer magnitude", "timeframe."]);
  });
});

describe("splitQuote", () => {
  it("handles AND, ellipses and bracketed ellipses, with leading and trailing gaps", () => {
    const quote = splitQuote("AND first part [...] second part … third part ... AND");
    expect(quote.segments).toEqual(["first part", "second part", "third part"]);
    expect(quote.leadingElision).toBe(true);
    expect(quote.trailingElision).toBe(true);
    expect(quote.elisionCount).toBe(4);
  });

  it("does not treat words that merely contain AND as elisions", () => {
    expect(splitQuote("Standing LANDS and ANDROID").segments).toEqual(["Standing LANDS and ANDROID"]);
  });

  it("returns no segments for an empty quote", () => {
    expect(splitQuote("")).toMatchObject({ segments: [], parts: [], elisionCount: 0 });
  });
});

describe("helpers", () => {
  it("de-escapes markdown and bold markers", () => {
    expect(unescapeCaselistMarkdown("**a**\\_b \\[c\\] 1\\.")).toBe("a_b [c] 1.");
  });

  it("cleans URLs", () => {
    expect(cleanCiteUrl("https://um.fi/a\\_b\\_c.pdf),")).toBe("https://um.fi/a_b_c.pdf");
  });

  it("expands short years", () => {
    expect(expandShortYear("17")).toBe("2017");
    expect(expandShortYear("'99")).toBe("1999");
    expect(expandShortYear("2021")).toBe("2021");
    expect(expandShortYear("x")).toBeUndefined();
  });

  it("pulls only the short cite from a messy blob", () => {
    expect(
      shortCiteFromBlob(
        'Munevar 14 {Gonzalo Munevar, philosopher of science, 2014} - ("Space exploration") rory',
      ),
    ).toBe("Munevar 14");
    expect(shortCiteFromBlob("just a tag")).toBeUndefined();
  });
});
