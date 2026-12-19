import { describe, expect, it } from "vite-plus/test";
import {
  htmlParagraphs,
  htmlText,
  isTabroomLoginPage,
  parseClassicParadigmPage,
  readJudgeRecord,
  readParadigmDetails,
  summarizeJudgeRecord,
  type JudgeRecordRow,
} from "../src/paradigms";

function row(over: Partial<JudgeRecordRow> = {}): JudgeRecordRow {
  return {
    Tourn: { id: 1, name: "Open" },
    roundDate: "2025-01-01",
    roundLabel: "R1",
    eventAbbr: "LD",
    affTeam: "A",
    affLabel: "Aff",
    negTeam: "B",
    negLabel: "Neg",
    vote: "Aff",
    panelVote: "Aff",
    record: "1-0",
    ...over,
  };
}

describe("summarizeJudgeRecord", () => {
  it("is all zeros with no latest tournament for an empty record", () => {
    expect(summarizeJudgeRecord([])).toEqual({
      rounds: 0,
      affVotes: 0,
      negVotes: 0,
      panels: 0,
      squirrels: 0,
      events: [],
      latest: null,
      yearsJudging: null,
    });
  });

  it("counts a vote for whatever labels the row uses for its sides, and ignores empty votes", () => {
    const summary = summarizeJudgeRecord([
      row({ vote: "Aff" }),
      row({ vote: "Neg", panelVote: "Neg", record: "0-1" }),
      row({ vote: "Pro", affLabel: "Pro", negLabel: "Con", panelVote: "Pro" }),
      row({ vote: "", panelVote: "", record: "" }),
    ]);
    expect(summary).toMatchObject({ rounds: 4, affVotes: 2, negVotes: 1 });
  });

  it("flags a squirrel only when the judge's side got one ballot and lost a real panel", () => {
    const summary = summarizeJudgeRecord([
      row({ vote: "Aff", panelVote: "Neg", record: "1-2" }),
      row({ vote: "Neg", panelVote: "Aff", record: "2-1" }),
      row({ vote: "Aff", panelVote: "Neg", record: "2-3" }),
      row({ vote: "Aff", panelVote: "Tie", record: "1-1" }),
      row({ vote: "Aff", panelVote: "Aff", record: "2-1" }),
      row({ vote: "Aff", panelVote: "Neg", record: "1-0" }),
      row({ vote: "Aff", panelVote: "Neg", record: "garbled" }),
      row({ vote: "Other", panelVote: "Neg", record: "1-2" }),
    ]);
    expect(summary.panels).toBe(6);
    expect(summary.squirrels).toBe(2);
  });

  it("groups blank events together and orders them by rounds, then name", () => {
    const summary = summarizeJudgeRecord([
      row({ eventAbbr: "PF" }),
      row({ eventAbbr: " " }),
      row({ eventAbbr: "LD" }),
      row({ eventAbbr: "LD" }),
      row({ eventAbbr: "CX" }),
    ]);
    expect(summary.events).toEqual([
      { event: "LD", rounds: 2 },
      { event: "—", rounds: 1 },
      { event: "CX", rounds: 1 },
      { event: "PF", rounds: 1 },
    ]);
  });

  it("reports the most recent round's tournament", () => {
    const summary = summarizeJudgeRecord([
      row({ roundDate: "2025-03-01", Tourn: { id: 2, name: "Spring" } }),
      row({ roundDate: "2025-01-01", Tourn: { id: 1, name: "Winter" } }),
    ]);
    expect(summary.latest).toEqual({ name: "Spring", date: "2025-03-01" });
  });
});

describe("readJudgeRecord", () => {
  it("returns nothing for a body that is not a list", () => {
    expect(readJudgeRecord(null)).toEqual([]);
    expect(readJudgeRecord({ rows: [] })).toEqual([]);
    expect(readJudgeRecord("nope")).toEqual([]);
  });

  it("drops non-object items and fills defaults for missing fields", () => {
    const rows = readJudgeRecord([null, 7, "x", {}, { Tourn: { id: "t9", name: "Named" }, affLabel: "Gov", negLabel: "Opp", vote: 3 }]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ Tourn: { id: "", name: "" }, affLabel: "Aff", negLabel: "Neg", vote: "", record: "" });
    expect(rows[1]).toMatchObject({ Tourn: { id: "t9", name: "Named" }, affLabel: "Gov", negLabel: "Opp", vote: "3" });
  });

  it("keeps numeric tournament ids numeric and stringifies other ids", () => {
    const rows = readJudgeRecord([{ Tourn: { id: 12 } }, { Tourn: { id: null } }]);
    expect(rows.map((r) => r.Tourn.id)).toEqual([12, ""]);
  });
});

describe("readParadigmDetails", () => {
  it("rejects anything without a numeric id", () => {
    expect(readParadigmDetails(null)).toBeNull();
    expect(readParadigmDetails("x")).toBeNull();
    expect(readParadigmDetails({ id: "5" })).toBeNull();
  });

  it("nulls missing or blank text fields and keeps only well-formed certifications", () => {
    expect(
      readParadigmDetails({ id: 5, name: 4, lastReviewed: null, paradigm: "   ", certifications: [null, { label: 3 }, { label: "Certified" }, { label: "Level 2", description: "Advanced" }] }),
    ).toEqual({
      id: 5,
      name: null,
      lastReviewed: null,
      paradigm: null,
      certifications: [
        { label: "Certified", description: null },
        { label: "Level 2", description: "Advanced" },
      ],
    });
  });

  it("passes real text through and tolerates certifications that are not a list", () => {
    expect(readParadigmDetails({ id: 1, name: "Pat", lastReviewed: "May 1", paradigm: "<p>Hi</p>", certifications: "none" })).toEqual({
      id: 1,
      name: "Pat",
      lastReviewed: "May 1",
      paradigm: "<p>Hi</p>",
      certifications: [],
    });
  });
});

describe("html helpers", () => {
  it("decodes entities, drops scripts and styles and collapses whitespace", () => {
    expect(htmlText("<style>p{}</style><p>A&nbsp;&amp; B&#160;&lt;C&gt; &quot;d&quot; &#39;e&apos;</p><script>x()</script>")).toBe(`A & B <C> "d" 'e'`);
  });

  it("splits paragraphs on block ends and line breaks and drops empty ones", () => {
    expect(htmlParagraphs("<p>One</p><p> </p><div>Two<br/>Three</div><li>Four</li>")).toBe("One\n\nTwo\n\nThree\n\nFour");
  });

  it("recognises Tabroom's login page unless the record table is on it", () => {
    expect(isTabroomLoginPage('<a href="/user/login/login.mhtml">Log in</a>')).toBe(true);
    expect(isTabroomLoginPage('<input name="password">')).toBe(true);
    expect(isTabroomLoginPage('<input name=password><table id="judgerecord">')).toBe(false);
    expect(isTabroomLoginPage("<p>paradigm</p>")).toBe(false);
  });
});

describe("parseClassicParadigmPage", () => {
  const table = (rows: string) => `<table id="judgerecord"><tbody>${rows}</tbody></table>`;
  const cells = (c: string[]) => `<tr>${c.map((x) => `<td>${x}</td>`).join("")}</tr>`;

  it("returns an empty page for HTML with nothing recognisable", () => {
    expect(parseClassicParadigmPage("<p>nothing here</p>")).toEqual({ name: null, paradigmHtml: null, lastReviewed: null, record: [] });
  });

  it("leaves the name null when the heading is blank and the statement null when it has no text", () => {
    const page = parseClassicParadigmPage('<div class="main"><h3> </h3><div class="paradigm ltborderbottom"> <p> </p> </div></div>');
    expect(page.name).toBeNull();
    expect(page.paradigmHtml).toBeNull();
  });

  it("leaves the statement null when its element never closes", () => {
    const page = parseClassicParadigmPage('<div class="main"><div class="paradigm"><p>open forever');
    expect(page.paradigmHtml).toBeNull();
  });

  it("reads the statement, balancing nested divs, and the last-reviewed date", () => {
    const page = parseClassicParadigmPage(
      '<div class="main"><h3>Pat Judge</h3><span>Last reviewed on May 1, 2025</span><div class="paradigm ltborderbottom"><div>inner</div><p>I like speed.</p></div><div>after</div></div>',
    );
    expect(page.name).toBe("Pat Judge");
    expect(page.paradigmHtml).toBe("<div>inner</div><p>I like speed.</p>");
    expect(page.lastReviewed).toBe("May 1, 2025");
  });

  it("nulls a last-reviewed line with no date", () => {
    expect(parseClassicParadigmPage('<div class="main">Last reviewed on <span> </span></span>').lastReviewed).toBeNull();
  });

  it("reads record rows, turns the Result around to aff-neg and skips short rows", () => {
    const page = parseClassicParadigmPage(
      `<div class="main">${table(
        cells(['<a href="/index/tourn/index.mhtml?tourn_id=77">Big Open</a>', "V", '<span class="hidden">1</span>2025-02-01', "LD", "R3", "Aff Team", "Neg Team", "Neg", "Neg 2-1"]) +
          cells(["short", "row"]) +
          cells(["Local", "V", "2025-02-02", "PF", "R1", "A", "B", "Aff", "Aff 3-0"]),
      )}</div>`,
    );
    expect(page.record).toHaveLength(2);
    expect(page.record[0]).toMatchObject({ Tourn: { id: 77, name: "Big Open" }, roundDate: "2025-02-01", eventAbbr: "LD", record: "1-2", vote: "Neg", panelVote: "Neg" });
    expect(page.record[1]).toMatchObject({ Tourn: { id: "", name: "Local" }, record: "3-0" });
  });

  it("derives a one-ballot record from the vote when the Result has no count", () => {
    const page = parseClassicParadigmPage(
      `<div class="main">${table(
        cells(["T", "V", "d", "e", "r", "a", "b", "Gov", ""]) + cells(["T", "V", "d", "e", "r", "a", "b", "Con", ""]) + cells(["T", "V", "d", "e", "r", "a", "b", "", ""]),
      )}</div>`,
    );
    expect(page.record.map((r) => r.record)).toEqual(["1-0", "0-1", ""]);
  });

  it("labels the sides after the event's own vote names, defaulting to Aff/Neg", () => {
    const page = parseClassicParadigmPage(
      `<div class="main">${table(
        cells(["T", "V", "d", "e", "r", "a", "b", "Pro", "Con 2-1"]) +
          cells(["T", "V", "d", "e", "r", "a", "b", "Opp", "Gov 2-1"]) +
          cells(["T", "V", "d", "e", "r", "a", "b", "Aff", "Neg 2-1"]),
      )}</div>`,
    );
    expect(page.record[0]).toMatchObject({ affLabel: "Pro", negLabel: "Con", record: "1-2" });
    expect(page.record[1]).toMatchObject({ affLabel: "Gov", negLabel: "Opp" });
    expect(page.record[2]).toMatchObject({ affLabel: "Aff", negLabel: "Neg" });
  });

  it("reads rows from a table with no tbody", () => {
    const page = parseClassicParadigmPage(
      `<div class="main"><table id="judgerecord">${cells(["T", "V", "d", "e", "r", "a", "b", "Aff", "Aff 2-0"])}</table></div>`,
    );
    expect(page.record).toHaveLength(1);
  });
});
