import { describe, expect, it } from "vite-plus/test";
import {
  availableRedoMoves,
  defaultRedoSeconds,
  extractSpeechText,
  fiatPointsFor,
  fiatSummary,
  inferRedoFormat,
  rebuttalFor,
  redoSeats,
  submittedOnTime,
  type RedoFlow,
} from "../../src/rebuttal-redos/rules";
import { MAX_JUDGE_TEXT, MAX_SUBMISSION_TEXT } from "../../src/rebuttal-redos/types";
import { isRedoSide, isRedoStatus, parseNewRedoRound, parseRedoUpdate } from "../../src/rebuttal-redos/validation";
import { fallbackInstructions, parseRedoAssignments, redoAssignmentPrompt, seatLabel } from "../../src/rebuttal-redos/prompts";
import { buildRedoRound, flowsForRound, isRoundJudge, redoRoundTitle } from "../../src/rebuttal-redos/round-input";

describe("rebuttalFor and defaultRedoSeconds", () => {
  it("returns the speech for a seat and null for a seat that gives none", () => {
    expect(rebuttalFor("ld", "aff", 0)).toBe("2AR");
    expect(rebuttalFor("ld", "neg", 0)).toBe("NR");
    expect(rebuttalFor("parli", "neg", 0)).toBe("LOR");
    expect(rebuttalFor("ld", "aff", 1)).toBeNull();
    expect(rebuttalFor("worlds", "neg", 1)).toBeNull();
    expect(rebuttalFor("nope" as never, "aff", 0)).toBeNull();
  });

  it("uses per-speech times, a shorter LD 2AR, and four minutes for anything unlisted", () => {
    expect(defaultRedoSeconds("policy", "2NR")).toBe(300);
    expect(defaultRedoSeconds("ld", "2AR")).toBe(180);
    expect(defaultRedoSeconds("policy", "2AR")).toBe(300);
    expect(defaultRedoSeconds("ld", "NR")).toBe(360);
    expect(defaultRedoSeconds("pf", "Final Focus")).toBe(120);
    expect(defaultRedoSeconds("pf", "Mystery Speech")).toBe(240);
  });
});

describe("inferRedoFormat", () => {
  it("recognises parli, worlds and LD columns and falls back to policy", () => {
    expect(inferRedoFormat(["PM", "LO", "MG", "MO"])).toBe("parli");
    expect(inferRedoFormat(["PMR", "LOR"])).toBe("parli");
    expect(inferRedoFormat(["PM", "LO", "DPM", "Reply"])).toBe("worlds");
    expect(inferRedoFormat(["Reply"])).toBe("worlds");
    expect(inferRedoFormat(["AC", "NC"])).toBe("ld");
    expect(inferRedoFormat(["FF"])).toBe("pf");
    expect(inferRedoFormat(["Summary"])).toBe("pf");
    expect(inferRedoFormat(["NR"])).toBe("ld");
    expect(inferRedoFormat(["NR", "2NR"])).toBe("policy");
    expect(inferRedoFormat([])).toBe("policy");
    expect(inferRedoFormat(["Mystery"])).toBe("policy");
  });
});

describe("extractSpeechText", () => {
  const box = (content: string, children: RedoFlow["children"] = []) => ({ content, children });

  it("matches final focus, summary and slash-joined columns", () => {
    const pf: RedoFlow = {
      columns: ["Constructive", "Summ.", "FF"],
      children: [box("case", [box("sum row", [box("ff row")])])],
    };
    expect(extractSpeechText([pf], "Final Focus")).toBe("- ff row");
    expect(extractSpeechText([pf], "Summary")).toBe("- sum row");
    const finalColumn: RedoFlow = { columns: ["Final Focus"], children: [box("only")] };
    expect(extractSpeechText([finalColumn], "Final Focus")).toBe("- only");
    const combined: RedoFlow = { columns: ["2NC / 1NR & more"], children: [box("neg block")] };
    expect(extractSpeechText([combined], "1NR")).toBe("- neg block");
    expect(extractSpeechText([combined], "2AR")).toBe("");
  });

  it("skips blank rows, tolerates flows without children and joins every flow", () => {
    const first: RedoFlow = { columns: ["1AR"], children: [box("  "), box(" kept ")] };
    const second: RedoFlow = { columns: ["1AR"], children: undefined as never };
    const third: RedoFlow = { columns: ["1AR"], children: [box("from third")] };
    expect(extractSpeechText([first, second, third], "1AR")).toBe("- kept\n- from third");
  });

  it("strips the speech doc's HTML and decodes entities", () => {
    const flow: RedoFlow = {
      columns: ["2AR"],
      children: [],
      speechDocs: { "2AR": "<h1>Title</h1><p>A&nbsp;&lt;b&gt; &amp; c</p><ul><li>one</li></ul><div>two<br>three</div>\n\n\n<p>four</p>" },
    };
    const text = extractSpeechText([flow], "2AR");
    expect(text).toContain("Title");
    expect(text).toContain("A <b> & c");
    expect(text.split("\n").map((line) => line.trim())).toEqual(["Title", "A <b> & c", "one", "two", "three", "four"]);
    expect(text).not.toContain("<h1>");
  });

  it("tolerates boxes without children below the first column and docs without a body", () => {
    const flow: RedoFlow = {
      columns: ["1AR", "2AR"],
      children: [{ content: "a", children: undefined as never }, box("b", [box("deep")])],
      speechDocs: { "2AR": undefined as never },
    };
    expect(extractSpeechText([flow], "2AR")).toBe("- deep");
  });

  it("ignores a speech doc for another speech or an empty doc, and truncates with an ellipsis", () => {
    const flow: RedoFlow = {
      columns: ["1AR"],
      children: [],
      speechDocs: { "2AR": "<p>other</p>", "1AR": "<p> </p>" },
    };
    expect(extractSpeechText([flow], "1AR")).toBe("");
    const long: RedoFlow = { columns: ["1AR"], children: [box("x".repeat(50))] };
    const cut = extractSpeechText([long], "1AR", 10);
    expect(cut).toHaveLength(10);
    expect(cut.endsWith("…")).toBe(true);
  });
});

describe("availableRedoMoves", () => {
  it("covers every judge status", () => {
    expect(availableRedoMoves("draft", "judge")).toEqual(["edit", "assign", "skip"]);
    expect(availableRedoMoves("assigned", "judge")).toEqual(["edit", "skip"]);
    expect(availableRedoMoves("skipped", "judge")).toEqual(["edit", "assign"]);
    expect(availableRedoMoves("submitted", "judge")).toEqual(["review"]);
    expect(availableRedoMoves("reviewed", "judge")).toEqual(["review"]);
    expect(availableRedoMoves("nonsense" as never, "judge")).toEqual([]);
  });

  it("lets a student resubmit until the judge reviews", () => {
    expect(availableRedoMoves("submitted", "student")).toEqual(["submit"]);
    expect(availableRedoMoves("skipped", "student")).toEqual([]);
  });
});

describe("fiat points", () => {
  it("treats a missing submission time as not on time and no due date as on time", () => {
    expect(submittedOnTime({ status: "assigned", submittedAt: null, dueAt: 5, rating: null })).toBe(false);
    expect(submittedOnTime({ status: "submitted", submittedAt: 9, dueAt: null, rating: null })).toBe(true);
    expect(submittedOnTime({ status: "submitted", submittedAt: 5, dueAt: 5, rating: null })).toBe(true);
  });

  it("clamps out-of-range ratings and ignores a missing rating", () => {
    const base = { status: "reviewed" as const, submittedAt: 1, dueAt: null };
    expect(fiatPointsFor({ ...base, rating: 9 })).toBe(15 + 25);
    expect(fiatPointsFor({ ...base, rating: -3 })).toBe(15);
    expect(fiatPointsFor({ ...base, rating: null })).toBe(15);
    expect(fiatPointsFor({ status: "skipped", submittedAt: 1, dueAt: null, rating: 5 })).toBe(0);
  });

  it("caps badge progress at the target and earns the long-haul badges", () => {
    const reviewed = Array.from({ length: 25 }, () => ({ status: "reviewed" as const, submittedAt: 1, dueAt: 2, rating: 5 }));
    const summary = fiatSummary([...reviewed, { status: "draft", submittedAt: null, dueAt: null, rating: null }]);
    expect(summary.submitted).toBe(25);
    expect(summary.reviewed).toBe(25);
    expect(summary.points).toBe(25 * 40);
    const byId = Object.fromEntries(summary.badges.map((badge) => [badge.id, badge]));
    expect(Object.values(byId).every((badge) => badge.earned)).toBe(true);
    expect(byId["rebuttal-rebuilt"]).toMatchObject({ progress: 20, target: 20 });
    expect(byId["fiat-500"]).toMatchObject({ progress: 500, target: 500 });
  });

  it("counts a reviewed redo with a lower rating towards reviews but not Judge's Pick", () => {
    const summary = fiatSummary([{ status: "reviewed", submittedAt: 1, dueAt: null, rating: 3 }]);
    expect(summary.reviewed).toBe(1);
    expect(summary.points).toBe(10 + 5 + 15);
    expect(summary.badges.find((badge) => badge.id === "judges-pick")).toMatchObject({ earned: false, progress: 0 });
    expect(summary.badges.find((badge) => badge.id === "comeback")).toMatchObject({ earned: false, progress: 1 });
  });

  it("shows partial progress and nothing earned for an empty history", () => {
    const empty = fiatSummary([]);
    expect(empty).toMatchObject({ points: 0, submitted: 0, reviewed: 0 });
    expect(empty.badges.some((badge) => badge.earned)).toBe(false);
    const some = fiatSummary([{ status: "submitted", submittedAt: 3, dueAt: 1, rating: null }]);
    expect(some.badges.find((badge) => badge.id === "on-the-clock")).toMatchObject({ earned: false, progress: 0 });
    expect(some.badges.find((badge) => badge.id === "first-redo")?.earned).toBe(true);
  });
});

describe("redo validation guards", () => {
  const debater = { email: "a@x.com", side: "aff", position: 0 };
  const round = { roundId: "r-1", format: "policy", debaters: [debater] };

  it("recognises sides and statuses", () => {
    expect(isRedoSide("aff")).toBe(true);
    expect(isRedoSide("both")).toBe(false);
    expect(isRedoStatus("reviewed")).toBe(true);
    expect(isRedoStatus("done")).toBe(false);
    expect(isRedoStatus(3)).toBe(false);
  });

  it("rejects malformed rounds with a reason", () => {
    expect(parseNewRedoRound(null)).toEqual({ ok: false, error: "Invalid round." });
    expect(parseNewRedoRound("x")).toEqual({ ok: false, error: "Invalid round." });
    expect(parseNewRedoRound({ ...round, roundId: "bad id!" })).toEqual({ ok: false, error: "Pick a round." });
    expect(parseNewRedoRound({ ...round, roundId: {} })).toEqual({ ok: false, error: "Pick a round." });
    expect(parseNewRedoRound({ ...round, format: "chess" })).toEqual({ ok: false, error: "Pick the round's format." });
    expect(parseNewRedoRound({ ...round, winner: "draw" })).toEqual({ ok: false, error: "The winner must be aff or neg." });
    expect(parseNewRedoRound({ ...round, debaters: "a@x.com" })).toEqual({ ok: false, error: "The round has no debaters." });
    const none = parseNewRedoRound({ ...round, debaters: [null, { email: 5 }, { ...debater, side: "x" }, { ...debater, position: 2 }] });
    expect(none.ok).toBe(false);
  });

  it("accepts numeric round ids, trims, clamps and drops junk speeches", () => {
    const parsed = parseNewRedoRound({
      roundId: 12,
      roundTitle: `  ${"t".repeat(300)}  `,
      format: "pf",
      winner: "neg",
      debaters: [{ ...debater, email: "  a@x.com " }, ...Array.from({ length: 12 }, () => ({ ...debater, email: "b@x.com" }))],
      speeches: { ["k".repeat(60)]: "y".repeat(9000), bad: 5, ok: "fine" },
      judgeNotes: "n".repeat(MAX_JUDGE_TEXT + 50),
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.roundId).toBe("12");
    expect(parsed.value.winner).toBe("neg");
    expect(parsed.value.roundTitle).toHaveLength(200);
    expect(parsed.value.debaters).toHaveLength(8);
    expect(parsed.value.debaters[0]?.email).toBe("a@x.com");
    expect(Object.keys(parsed.value.speeches)).toEqual(["k".repeat(40), "ok"]);
    expect(parsed.value.speeches["k".repeat(40)]).toHaveLength(4000);
    expect(parsed.value.judgeNotes).toHaveLength(MAX_JUDGE_TEXT);
  });

  it("defaults the optional round fields", () => {
    const parsed = parseNewRedoRound({ ...round, winner: null, speeches: "no", roundTitle: 4, judgeNotes: 7 });
    expect(parsed).toEqual({
      ok: true,
      value: { roundId: "r-1", roundTitle: "", format: "policy", winner: null, debaters: [debater], speeches: {}, judgeNotes: "" },
    });
  });

  it("validates edit updates field by field", () => {
    expect(parseRedoUpdate(undefined)).toEqual({ ok: false, error: "Invalid update." });
    expect(parseRedoUpdate({ action: "dance" })).toEqual({ ok: false, error: "Unknown action." });
    expect(parseRedoUpdate({ action: "edit", judgeInstructions: 4 })).toEqual({ ok: false, error: "Instructions must be text." });
    expect(parseRedoUpdate({ action: "edit", judgeInstructions: "x".repeat(MAX_JUDGE_TEXT + 1) }).ok).toBe(false);
    expect(parseRedoUpdate({ action: "edit", timeLimitSeconds: 601 }).ok).toBe(false);
    expect(parseRedoUpdate({ action: "edit", timeLimitSeconds: 90.5 }).ok).toBe(false);
    expect(parseRedoUpdate({ action: "edit", timeLimitSeconds: "abc" }).ok).toBe(false);
    expect(parseRedoUpdate({ action: "edit", dueInDays: 0 })).toEqual({ ok: false, error: "Pick a due date 1 to 60 days out." });
    expect(parseRedoUpdate({ action: "edit", dueInDays: 61 }).ok).toBe(false);
    expect(parseRedoUpdate({ action: "edit", dueInDays: 1.5 }).ok).toBe(false);
    expect(parseRedoUpdate({ action: "edit", timeLimitSeconds: "120", dueInDays: "14" })).toEqual({
      ok: true,
      value: { action: "edit", timeLimitSeconds: 120, dueInDays: 14 },
    });
    expect(parseRedoUpdate({ action: "edit" })).toEqual({ ok: true, value: { action: "edit" } });
  });

  it("validates assign, skip, submit and review", () => {
    expect(parseRedoUpdate({ action: "assign", extra: 1 })).toEqual({ ok: true, value: { action: "assign" } });
    expect(parseRedoUpdate({ action: "skip" })).toEqual({ ok: true, value: { action: "skip" } });
    expect(parseRedoUpdate({ action: "submit", submissionText: "  outline  " })).toEqual({ ok: true, value: { action: "submit", submissionText: "outline" } });
    expect(parseRedoUpdate({ action: "submit" })).toEqual({ ok: true, value: { action: "submit", submissionText: "" } });
    expect(parseRedoUpdate({ action: "submit", submissionText: "x".repeat(MAX_SUBMISSION_TEXT + 1) }).ok).toBe(false);
    expect(parseRedoUpdate({ action: "review", feedback: "  ", rating: 3 })).toEqual({ ok: false, error: "Write some feedback for the debater." });
    expect(parseRedoUpdate({ action: "review", rating: 3 }).ok).toBe(false);
    expect(parseRedoUpdate({ action: "review", feedback: "x".repeat(MAX_JUDGE_TEXT + 1), rating: 3 }).ok).toBe(false);
    expect(parseRedoUpdate({ action: "review", feedback: "ok", rating: 0 })).toEqual({ ok: false, error: "Rate the redo from 1 to 5 stars." });
    expect(parseRedoUpdate({ action: "review", feedback: "ok", rating: 2.5 }).ok).toBe(false);
    expect(parseRedoUpdate({ action: "review", feedback: " good ", rating: "5" })).toEqual({
      ok: true,
      value: { action: "review", feedback: "good", rating: 5 },
    });
  });
});

describe("prompt edge cases", () => {
  const seats = [
    { email: "a@x.com", side: "aff" as const, speech: "1AR" },
    { email: "n@x.com", side: "neg" as const, speech: "2NR" },
  ];

  it("labels seats and notes missing flows, decisions and titles", () => {
    expect(seatLabel(seats[0]!)).toBe("Aff 1AR");
    expect(seatLabel(seats[1]!)).toBe("Neg 2NR");
    const prompt = redoAssignmentPrompt({ format: "ld", roundTitle: "", winner: null, judgeNotes: "   ", speeches: { "Aff 1AR": "  " } }, seats);
    expect(prompt).toContain("Round: untitled round.");
    expect(prompt).toContain("The decision isn't recorded.");
    expect(prompt).not.toContain("Judge's notes");
    expect(prompt).toContain("### Aff 1AR (Affirmative)\n(nothing was flowed for this speech)");
    expect(prompt).toContain("### Neg 2NR (Negative)\n(nothing was flowed for this speech)");
    const won = redoAssignmentPrompt({ format: "policy", roundTitle: "R", winner: "neg", judgeNotes: "", speeches: {} }, seats);
    expect(won).toContain("The Negative won.");
  });

  it("reads assignment replies defensively", () => {
    expect(parseRedoAssignments(null).size).toBe(0);
    expect(parseRedoAssignments("").size).toBe(0);
    expect(parseRedoAssignments("}{").size).toBe(0);
    expect(parseRedoAssignments("{not json}").size).toBe(0);
    expect(parseRedoAssignments('{"assignments":"nope"}').size).toBe(0);
    const reply = JSON.stringify({
      assignments: [
        null,
        "string",
        { seat: "Aff 1AR", instructions: 4 },
        { seat: "Aff 1AR", instructions: "   " },
        { seat: "## Neg 2NR (Negative)", instructions: `  ${"z".repeat(5000)} ` },
      ],
    });
    const parsed = parseRedoAssignments(`Here you go: ${reply} thanks`);
    expect([...parsed.keys()]).toEqual(["Neg 2NR"]);
    expect(parsed.get("Neg 2NR")).toHaveLength(4000);
  });

  it("falls back to general instructions naming the speech", () => {
    const text = fallbackInstructions({ side: "aff", speech: "Reply" });
    expect(text.startsWith("Redo your Reply from this round.")).toBe(true);
    expect(text.split("\n")).toHaveLength(6);
  });
});

describe("round input helpers", () => {
  const flowFor = (id: number, extra: Partial<Parameters<typeof flowsForRound>[1][number]> = {}) => ({
    id,
    columns: ["1AR", "2AR"],
    children: [{ content: `row ${id}`, children: [] }],
    ...extra,
  });

  it("matches judges case-insensitively and rejects blanks", () => {
    expect(isRoundJudge({ judges: [" Judge@X.com "] }, "judge@x.COM ")).toBe(true);
    expect(isRoundJudge({ judges: ["j@x.com"] }, "")).toBe(false);
    expect(isRoundJudge({ judges: ["j@x.com"] }, null)).toBe(false);
    expect(isRoundJudge({}, "j@x.com")).toBe(false);
  });

  it("picks flows listed by the round or pointing back at it, never archived ones", () => {
    const round = { id: 5, debaters: { aff: [], neg: [] }, flowIds: [1] };
    const flows = [flowFor(1), flowFor(2, { roundId: 5 }), flowFor(3, { roundId: 6 }), flowFor(4, { roundId: 5, archived: true }), flowFor(5, { archived: true })];
    expect(flowsForRound(round, flows).map((flow) => flow.id)).toEqual([1, 2]);
    expect(flowsForRound(round, [flowFor(8)])).toEqual([]);
    expect(flowsForRound({ id: "5", debaters: { aff: [], neg: [] } }, [flowFor(9, { roundId: 5 })])).toHaveLength(1);
  });

  it("titles a round from its title, tournament and level, or a placeholder", () => {
    const debaters = { aff: [], neg: [] };
    expect(redoRoundTitle({ id: 1, title: "  Finals ", debaters })).toBe("Finals");
    expect(redoRoundTitle({ id: 1, tournamentName: "TOC", debaters })).toBe("TOC");
    expect(redoRoundTitle({ id: 1, roundLevel: " Octos ", tournamentName: " ", debaters })).toBe("Octos");
    expect(redoRoundTitle({ id: 1, debaters })).toBe("Untitled round");
  });

  it("builds a round using the flow winner, a given winner, notes and only two debaters per side", () => {
    const round = {
      id: 8,
      title: "R",
      debaters: { aff: ["a1@x.com", "a2@x.com", "a3@x.com"], neg: [" n1@x.com "] },
      flowIds: [1, 2],
    };
    const flows = [flowFor(1, { winner: "undecided" }), flowFor(2, { winner: "neg" })];
    const built = buildRedoRound(round, flows, "RFD");
    expect(built.winner).toBe("neg");
    expect(built.judgeNotes).toBe("RFD");
    expect(built.debaters.map((d) => `${d.email}:${d.side}:${d.position}`)).toEqual(["a1@x.com:aff:0", "a2@x.com:aff:1", "n1@x.com:neg:0"]);
    expect(built.speeches["Aff 1AR"]).toBe("- row 1\n- row 2");
    expect(built.speeches["Aff 2AR"]).toBeUndefined();
    expect(buildRedoRound({ ...round, winner: "aff" }, flows).winner).toBe("aff");
    expect(buildRedoRound(round, [flowFor(1)]).winner).toBeNull();
    const bare = buildRedoRound({ id: 1, debaters: undefined as never }, []);
    expect(bare).toMatchObject({ debaters: [], speeches: {}, format: "policy", roundTitle: "Untitled round" });
  });
});
