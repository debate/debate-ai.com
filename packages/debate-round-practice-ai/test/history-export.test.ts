/** @fileoverview Debate History's Download: one saved round as Markdown. */
import { describe, expect, it } from "vitest";
import type { DebateVsBotRecord } from "../src/backend";
import { debateHistoryFilename, debateHistoryMarkdown } from "../src/ui/history-export";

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
  verdict: { winner: "User", reason: "Won the impact debate.", congratulations: "", opponent_analysis: "Dropped the turn." },
});

describe("debateHistoryMarkdown", () => {
  it("states the round, the sides, the result and the save time in UTC", () => {
    const md = debateHistoryMarkdown(base({ outcome: judged, judgeFeedbackStyle: "socratic" }));
    expect(md.startsWith("# Resolved: The US should raise tariffs\n")).toBe(true);
    expect(md).toContain("- **Opponent:** Kant (Hard), arguing Against");
    expect(md).toContain("- **You argued:** For");
    expect(md).toContain("- **Result:** Won");
    expect(md).toContain("- **Saved:** 2023-11-14 22:13 UTC");
    expect(md).toContain("- **Judge feedback style:** Socratic");
    expect(md.endsWith("\n")).toBe(true);
  });

  it("lays out the judge's scores, totals and reasons", () => {
    const md = debateHistoryMarkdown(base({ outcome: judged }));
    expect(md).toContain("**Winner:** You");
    expect(md).toContain("| Phase | You | Kant |");
    expect(md).toContain("| Opening statement | 8 | 6 |");
    expect(md).toContain("| **Total** | **30** | **24** |");
    expect(md).toContain("### Reason for decision\n\nWon the impact debate.");
    expect(md).toContain("### Opening statement\n\n- You: Clear framing\n- Kant: Vague");
    expect(md).toContain("### Cross-examination\n\n- Kant: Sharp questions");
    // A phase with no reasons on either side gets no reasons heading.
    expect(md).not.toContain("### Answers");
    expect(md).toContain("### About the opponent\n\nDropped the turn.");
  });

  it("quotes an outcome that isn't the judge's JSON as stored", () => {
    const md = debateHistoryMarkdown(base({ outcome: "User conceded" }));
    expect(md).toContain("- **Result:** Conceded");
    expect(md).toContain("## Outcome\n\nUser conceded");
    expect(md).not.toContain("## Judge's decision");
  });

  it("leaves out the verdict, debrief and plan a round doesn't have", () => {
    const md = debateHistoryMarkdown(base());
    expect(md).toContain("- **Result:** In progress");
    expect(md).not.toContain("## Outcome");
    expect(md).not.toContain("## Coach debrief");
    expect(md).not.toContain("## Arguments chosen");
    expect(md).not.toContain("Judge feedback style");
    expect(md).toContain("## Transcript\n\nNo transcript recorded for this round.");
  });

  it("names a non-standard debrief coach and lists the arguments chosen", () => {
    const md = debateHistoryMarkdown(
      base({
        debrief: { text: "Extend the turn.\n# not a heading", personaId: "fact-checker" } as DebateVsBotRecord["debrief"],
        plan: {
          evidence: "without",
          affPlan: "Raise tariffs 10%",
          userArguments: [{ title: "Jobs advantage", kind: "advantage", summary: "Tariffs protect jobs" }],
          botArguments: [],
        },
      }),
    );
    expect(md).toContain("## Coach debrief (Fact-Checker coach)\n\nExtend the turn.\n\\# not a heading");
    expect(md).toContain("**Plan:** Raise tariffs 10%");
    expect(md).toContain("### Yours\n\n- **Jobs advantage** (advantage) — Tariffs protect jobs");
    expect(md).toContain("### Kant's\n\n- (none)");
  });

  it("writes the transcript in order, grouped by phase, naming each speaker", () => {
    const md = debateHistoryMarkdown(
      base({
        history: [
          { sender: "User", text: "Tariffs save jobs.", phase: "Opening Statements" },
          { sender: "Bot", text: "They raise prices.", phase: "Opening Statements" },
          { sender: "Bot", text: "   " },
          { sender: "User", text: "Why?", phase: "Cross Examination" },
          { sender: "Judge", text: "Time." },
        ],
      }),
    );
    const transcript = md.slice(md.indexOf("## Transcript"));
    expect(transcript).toBe(
      [
        "## Transcript",
        "",
        "### Opening Statements",
        "",
        "**You:** Tariffs save jobs.",
        "",
        "**Kant:** They raise prices.",
        "",
        "### Cross Examination",
        "",
        "**You:** Why?",
        "",
        "**Judge:** Time.",
        "",
      ].join("\n"),
    );
  });

  it("escapes Markdown in the topic and argument titles", () => {
    const md = debateHistoryMarkdown(
      base({
        topic: "# A | B *c*",
        plan: { evidence: "without", userArguments: [{ title: "[link](x)" }], botArguments: [] },
      }),
    );
    expect(md.split("\n")[0]).toBe("# \\# A \\| B \\*c\\*");
    expect(md).toContain("- **\\[link\\](x)**");
  });

  it("copes with a blank topic, stance and opponent", () => {
    const md = debateHistoryMarkdown(base({ topic: "", stance: "", botName: "", botLevel: "" }));
    expect(md.split("\n")[0]).toBe("# Untitled round");
    expect(md).toContain("- **Opponent:** Opponent\n");
    expect(md).not.toContain("You argued");
  });
});

describe("debateHistoryFilename", () => {
  it("dates and slugs the topic", () => {
    expect(debateHistoryFilename(base())).toBe("practice-round-2023-11-14-resolved-the-us-should-raise-tariffs.md");
  });

  it("strips accents and caps the slug at 60 characters without a trailing dash", () => {
    const name = debateHistoryFilename(base({ topic: `Éducation ${"x".repeat(80)}` }));
    expect(name.startsWith("practice-round-2023-11-14-education-x")).toBe(true);
    const slug = name.slice("practice-round-2023-11-14-".length, -".md".length);
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-")).toBe(false);
  });

  it("falls back to the id when the topic has no letters, and drops a bad date", () => {
    expect(debateHistoryFilename({ id: "r/9 ?", topic: "???", createdAt: 0 })).toBe("practice-round-r9.md");
    expect(debateHistoryFilename({ id: "", topic: "", createdAt: Number.NaN })).toBe("practice-round-round.md");
  });
});
