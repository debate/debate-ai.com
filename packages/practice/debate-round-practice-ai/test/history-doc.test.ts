// @vitest-environment jsdom
/** @fileoverview Debate History's Open as doc: one saved round as Debate Editor HTML. */
import { describe, expect, it } from "vite-plus/test";
import type { DebateVsBotRecord } from "../src/backend";
import { DEBATE_DOC_TITLE_MAX, debateHistoryDocHtml, debateHistoryDocTitle, escapeHtml } from "../src/ui/history-doc";

const base = (overrides: Partial<DebateVsBotRecord> = {}): DebateVsBotRecord => ({
  id: "abc123",
  email: "u@example.com",
  botName: "Kant",
  botLevel: "Hard",
  topic: "Resolved: The US should raise tariffs",
  stance: "against",
  history: [],
  phaseTimings: [],
  createdAt: 1_700_000_000, // 2023-11-14 22:13 UTC
  ...overrides,
});

const judged = JSON.stringify({
  opening_statement: { user: { score: 8, reason: "Clear framing" }, bot: { score: 6, reason: "Vague" } },
  cross_examination: { user: { score: 7, reason: "" }, bot: { score: 7, reason: "Sharp questions" } },
  answers: { user: { score: 6, reason: "" }, bot: { score: 5, reason: "" } },
  closing: { user: { score: 9, reason: "Weighed impacts" }, bot: { score: 6, reason: "" } },
  total: { user: 30, bot: 24 },
  verdict: { winner: "User", reason: "Won the impact debate.\nExtended the turn.", congratulations: "", opponent_analysis: "Dropped the turn." },
});

/** Parses the HTML the way the editor would see it. */
const parse = (html: string) => {
  const root = document.createElement("div");
  root.innerHTML = html;
  return root;
};
const texts = (root: HTMLElement, selector: string) =>
  [...root.querySelectorAll(selector)].map((el) => el.textContent);

describe("debateHistoryDocHtml", () => {
  it("opens with the topic as a pocket and states the sides, result and save time", () => {
    const root = parse(debateHistoryDocHtml(base({ outcome: judged, judgeFeedbackStyle: "socratic" })));
    expect(root.firstElementChild?.outerHTML).toBe('<h1 class="pmd-pocket">Resolved: The US should raise tariffs</h1>');
    const paragraphs = texts(root, "p");
    expect(paragraphs).toContain("Opponent: Kant (Hard), arguing Against");
    expect(paragraphs).toContain("You argued: For");
    expect(paragraphs).toContain("Result: Won");
    expect(paragraphs).toContain("Saved: 2023-11-14 22:13 UTC");
    expect(paragraphs).toContain("Judge feedback style: Socratic");
  });

  it("writes sections as hats and sub-sections as blocks, using only classes the editor parses", () => {
    const root = parse(debateHistoryDocHtml(base({ outcome: judged })));
    expect(texts(root, "h2.pmd-hat")).toEqual(["Judge's decision", "Transcript"]);
    expect(texts(root, "h3.pmd-block")).toEqual([
      "Reason for decision",
      "Opening statement",
      "Cross-examination",
      "Closing",
      "About the opponent",
    ]);
    // No bare headings the schema would demote, and no tags outside a card.
    expect(root.querySelectorAll("h1:not(.pmd-pocket), h2:not(.pmd-hat), h3:not(.pmd-block), h4")).toHaveLength(0);
  });

  it("puts the scores and totals in a table, like the Markdown download", () => {
    const root = parse(debateHistoryDocHtml(base({ outcome: judged })));
    const tables = root.querySelectorAll("table");
    expect(tables).toHaveLength(1);
    const table = tables[0]!;
    // Sits right after the winner, under the Judge's decision hat.
    expect(table.previousElementSibling?.textContent).toBe("Winner: You");
    expect(table.parentElement).toBe(root);
    const rows = [...table.querySelectorAll("tr")].map((row) => [...row.children].map((c) => c.textContent));
    expect(rows).toEqual([
      ["Phase", "You", "Kant"],
      ["Opening statement", "8", "6"],
      ["Cross-examination", "7", "7"],
      ["Answers", "6", "5"],
      ["Closing", "9", "6"],
      ["Total", "30", "24"],
    ]);
    // Every cell is a <td> holding exactly one <p> — what the editor's table_cell (paragraph+) parses.
    const cells = [...table.querySelectorAll("tr > *")];
    expect(cells.every((c) => c.tagName === "TD" && c.children.length === 1 && c.firstElementChild?.tagName === "P")).toBe(true);
    // The heading row and the total row are bold; phase rows are not.
    const bold = (row: number) => [...table.querySelectorAll("tr")][row]!.querySelectorAll("strong").length;
    expect([bold(0), bold(1), bold(5)]).toEqual([3, 0, 3]);
    // The scores are no longer repeated as "Phase: You 8 · Kant 6" paragraphs.
    expect(texts(root, ":scope > p").some((p) => p?.includes(" · "))).toBe(false);
  });

  it("shows a dash for a missing score and leaves out unscored phases", () => {
    const partial = JSON.stringify({
      opening_statement: { user: { score: 8, reason: "" }, bot: { reason: "" } },
      verdict: { winner: "bot", reason: "" },
    });
    const rows = [...parse(debateHistoryDocHtml(base({ outcome: partial }))).querySelectorAll("tr")].map((row) =>
      [...row.children].map((c) => c.textContent),
    );
    expect(rows).toEqual([
      ["Phase", "You", "Kant"],
      ["Opening statement", "8", "–"],
    ]);
  });

  it("escapes the opponent's name in the table heading", () => {
    const root = parse(debateHistoryDocHtml(base({ outcome: judged, botName: "<b>Kant</b>" })));
    const heading = root.querySelector("tr");
    expect(heading?.querySelectorAll("b")).toHaveLength(0);
    expect(heading?.lastElementChild?.textContent).toBe("<b>Kant</b>");
  });

  it("lists the reasons, one paragraph per line of a multi-line reason", () => {
    const paragraphs = texts(parse(debateHistoryDocHtml(base({ outcome: judged }))), "p");
    expect(paragraphs).toContain("Winner: You");
    expect(paragraphs).toContain("Won the impact debate.");
    expect(paragraphs).toContain("Extended the turn.");
    expect(paragraphs).toContain("Kant: Sharp questions");
    expect(paragraphs).toContain("Dropped the turn.");
  });

  it("quotes an outcome that isn't the judge's JSON under Outcome", () => {
    const root = parse(debateHistoryDocHtml(base({ outcome: "User conceded" })));
    expect(texts(root, "h2.pmd-hat")).toEqual(["Outcome", "Transcript"]);
    expect(texts(root, "p")).toContain("User conceded");
    expect(texts(root, "p")).toContain("Result: Conceded");
  });

  it("includes the Coach debrief and the arguments chosen when the round kept them", () => {
    const root = parse(
      debateHistoryDocHtml(
        base({
          debrief: { text: "Weigh earlier.\n\nCollapse to one voter.", personaId: "socratic", savedAt: 1 },
          plan: {
            evidence: "without",
            affPlan: "Raise tariffs 10%",
            userArguments: [{ title: "Jobs", kind: "contention", summary: "Protects manufacturing" }],
            botArguments: [],
          },
        }),
      ),
    );
    const hats = texts(root, "h2.pmd-hat");
    expect(hats[0]).toBe("Coach debrief (Socratic coach)");
    expect(hats).toContain("Arguments chosen");
    const paragraphs = texts(root, "p");
    expect(paragraphs).toContain("Weigh earlier.");
    expect(paragraphs).toContain("Collapse to one voter.");
    expect(paragraphs).toContain("Plan: Raise tariffs 10%");
    expect(paragraphs).toContain("Jobs (contention) — Protects manufacturing");
    expect(paragraphs).toContain("(none)");
    expect(texts(root, "h3.pmd-block")).toEqual(["Yours", "Kant's"]);
  });

  it("groups the transcript by phase and names each speaker", () => {
    const root = parse(
      debateHistoryDocHtml(
        base({
          history: [
            { sender: "User", text: "Tariffs protect jobs.", phase: "Opening" },
            { sender: "Bot", text: "They raise prices.\nAnd invite retaliation.", phase: "Opening" },
            { sender: "User", text: "   ", phase: "Opening" },
            { sender: "User", text: "Why?", phase: "Cross" },
          ] as DebateVsBotRecord["history"],
        }),
      ),
    );
    expect(texts(root, "h3.pmd-block")).toEqual(["Opening", "Cross"]);
    const paragraphs = texts(root, "p");
    expect(paragraphs).toContain("You: Tariffs protect jobs.");
    expect(paragraphs).toContain("Kant: They raise prices.");
    expect(paragraphs).toContain("And invite retaliation.");
    expect(paragraphs).toContain("You: Why?");
    expect(root.querySelectorAll("strong")[0]?.textContent).toBe("Opponent:");
  });

  it("says when no transcript was recorded", () => {
    expect(texts(parse(debateHistoryDocHtml(base())), "p")).toContain("No transcript recorded for this round.");
  });

  it("escapes markup in the topic, the transcript and the opponent's name", () => {
    const html = debateHistoryDocHtml(
      base({
        topic: "<script>alert(1)</script> & co",
        botName: 'Evil "bot"',
        history: [{ sender: "Bot", text: "<img src=x onerror=alert(1)>" }] as DebateVsBotRecord["history"],
      }),
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    const root = parse(html);
    expect(root.querySelector("h1")?.textContent).toBe("<script>alert(1)</script> & co");
    expect(root.querySelectorAll("img, script")).toHaveLength(0);
    expect(texts(root, "p")).toContain('Evil "bot": <img src=x onerror=alert(1)>');
  });

  it("falls back to a placeholder topic", () => {
    expect(parse(debateHistoryDocHtml(base({ topic: "  " }))).querySelector("h1")?.textContent).toBe("Untitled round");
  });
});

describe("debateHistoryDocTitle", () => {
  it("prefixes the topic on one line", () => {
    expect(debateHistoryDocTitle({ topic: "Resolved:\n  tariffs" })).toBe("Practice round: Resolved: tariffs");
  });

  it("cuts a long topic with an ellipsis at the limit", () => {
    const title = debateHistoryDocTitle({ topic: "x".repeat(500) });
    expect(title).toHaveLength(DEBATE_DOC_TITLE_MAX);
    expect(title.endsWith("…")).toBe(true);
  });

  it("names an untitled round", () => {
    expect(debateHistoryDocTitle({ topic: "" })).toBe("Practice round: Untitled round");
  });
});

describe("escapeHtml", () => {
  it("escapes the five significant characters and treats nullish as empty", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
    expect(escapeHtml(undefined)).toBe("");
    expect(escapeHtml(null)).toBe("");
  });
});
