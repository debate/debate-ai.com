/** @fileoverview Settings → Tool data → Manage: per-record titles, owner-scoped pages and one-record export, against in-memory SQLite. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { savedToolRecords, user, videos } from "../../database/schema";
import { parseRestoreFile, restoreOwnSavedData } from "../saved-data-restore";
import { SQL_TOOL_TITLE_MAX } from "../saved-sql-tool-items";
import {
  COACHING_STYLES_SETTINGS_HREF,
  createVideoTitleLookup,
  exportOwnToolRecordItem,
  findListableToolCollection,
  LINKED_RECORD_COLLECTIONS,
  PLAYLIST_ID_MAX,
  ARGUMENT_TREE_TITLE_SCAN_MAX,
  RECORD_TITLE_BUILDERS,
  SUMMARY_ROUND_ID_MAX,
  listOwnToolRecordItemsPage,
  toolRecordItemHref,
  toolRecordItemTitle,
  toolRecordStoredTitle,
  toolRecordStoredTitleColumns,
  TOOL_RECORD_TITLE_VERSION,
  UNLISTED_TOOL_COLLECTIONS,
  VIDEO_RECORD_COLLECTIONS,
  VIDEO_TITLED_COLLECTIONS,
} from "../saved-tool-record-items";
import { serializeFlowChart } from "@debate-ai/videos/src/state/flowChartStore";
import { buildOutcomeChartOpenHref } from "@debate-ai/practice-rounds/src/state/savedCounselPanelAssessments";
import { buildJudgeDecisionDeepLink } from "@debate-ai/practice-rounds/src/state/judgeParadigmSelections";
import { buildSpeechJudgeVerdictOpenHref } from "@debate-ai/practice-rounds/src/state/speechJudgeVerdictLinks";
import { buildTeamCalendarItemOpenHref } from "@debate-ai/team-collaboration/src/state/teamCalendarLinks";

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b")]);
  return db;
}

const NOW = new Date("2026-11-30T12:00:00.000Z");

describe("toolRecordStoredTitle", () => {
  it("is the listed title for a collection Settings lists, else null", () => {
    expect(toolRecordStoredTitle("judgeProfiles", JSON.stringify({ judgeId: "Smith", roundsJudged: 4 }), "Smith")).toBe("Smith · 4 rounds");
    expect(toolRecordStoredTitle("pinnedDebates", "not json", "r-1")).toBe("Pinned Debates · r-1");
    expect(toolRecordStoredTitle("debateVideoWatchHistory", JSON.stringify({ title: "Lecture" }), "dQw4w9WgXcQ")).toBeNull();
    expect(toolRecordStoredTitle("notACatalogCollection", "{}", "x")).toBeNull();
  });

  it("is stamped with the current title version, or neither column when untitled", () => {
    expect(toolRecordStoredTitleColumns("judgeProfiles", JSON.stringify({ judgeId: "Smith", roundsJudged: 4 }), "Smith")).toEqual({
      title: "Smith · 4 rounds",
      titleVersion: TOOL_RECORD_TITLE_VERSION,
    });
    expect(toolRecordStoredTitleColumns("debateVideoWatchHistory", JSON.stringify({ title: "Lecture" }), "dQw4w9WgXcQ")).toEqual({ title: null, titleVersion: null });
    expect(Number.isInteger(TOOL_RECORD_TITLE_VERSION) && TOOL_RECORD_TITLE_VERSION >= 1).toBe(true);
  });
});

describe("toolRecordItemTitle", () => {
  it("reads the first title-like field a record holds", () => {
    expect(toolRecordItemTitle("Judge Profiles", JSON.stringify({ judgeId: "j1", name: "Judge Lee", topic: "x" }), "j1")).toBe("Judge Lee");
    expect(toolRecordItemTitle("Prep Notes", JSON.stringify({ id: "n1", title: "  Aff   blocks ", name: "ignored" }), "n1")).toBe("Aff blocks");
    expect(toolRecordItemTitle("Brainstorm", JSON.stringify({ id: "b1", text: "<p>Heg <b>good</b></p>" }), "b1")).toBe("Heg good");
  });

  it("falls back to the tool's label and the record's id", () => {
    expect(toolRecordItemTitle("Pinned Debates", JSON.stringify({ roundId: "r-12", pinnedAt: 1 }), "r-12")).toBe("Pinned Debates · r-12");
    expect(toolRecordItemTitle("Pinned Debates", "not json", "r-1")).toBe("Pinned Debates · r-1");
    expect(toolRecordItemTitle("Pinned Debates", "[]", " ")).toBe("Pinned Debates");
    expect(toolRecordItemTitle("Notes", JSON.stringify({ title: 42, name: "   " }), "n")).toBe("Notes · n");
  });

  it("clips long titles", () => {
    const title = toolRecordItemTitle("Notes", JSON.stringify({ title: "x".repeat(300) }), "n");
    expect(title).toHaveLength(SQL_TOOL_TITLE_MAX);
    expect(title.endsWith("…")).toBe(true);
  });
});

describe("toolRecordItemTitle per-collection builders", () => {
  const title = (collection: string, data: unknown, clientId = "x") => toolRecordItemTitle("Tool", JSON.stringify(data), clientId, collection);

  it("titles records that hold no generic title field from their own fields", () => {
    expect(title("aiOutcomeResponses", { id: "s:1AC", speechName: "1AC", side: "aff", judgeLabel: "Jane Doe (Tabula Rasa)" })).toBe("1AC · Aff · Jane Doe (Tabula Rasa)");
    expect(title("aiOutcomeResponses", { speechName: "2NR", side: "both", judgeLabel: " " })).toBe("2NR");
    expect(
      title("preRoundBriefings", { roundId: "r1", briefing: { event: { tournamentName: "Glenbrooks", roundLabel: "Round 3", side: "neg", opponentLabel: "Lexington AB" } } }),
    ).toBe("Glenbrooks · Round 3 · Neg vs Lexington AB");
    expect(title("preRoundBriefings", { briefing: { event: { roundLabel: "Octas", opponentLabel: "Lex AB" } } })).toBe("Octas · vs Lex AB");
    expect(title("preRoundBriefings", { briefing: { event: { tournamentName: "TOC", side: "aff" } } })).toBe("TOC · Aff");
    expect(title("judgeParadigmSelections", { roundId: "r1", paradigm: { id: "tab", name: "Tabula Rasa" } })).toBe("Tabula Rasa");
    expect(title("opponentPersonaSelections", { sessionId: "s1", persona: { name: "The Speed Demon" } })).toBe("The Speed Demon");
    expect(title("flowAnnotations", { id: "a1", note: "Drop on T", speechId: "2NC" })).toBe("Drop on T · 2NC");
    expect(title("flowAnnotations", { id: "a1", videoTitle: "TOC Finals", speechId: "1AR" })).toBe("TOC Finals · 1AR");
    expect(title("spellcheckDictionary", { id: "w1", word: "solvency" })).toBe("solvency");
    expect(title("flowEdits", { id: "e1", content: "<p>Extend <b>Smith</b></p>" })).toBe("Extend Smith");
    expect(title("aiCardAssessments", { cardId: "c1", verdict: "Strong, recent card." })).toBe("Strong, recent card.");
    expect(title("reuseCheckHistory", { id: "u1", url: "https://example.com/article" })).toBe("https://example.com/article");
    expect(title("prepNoteNotifications", { id: "n1", noteText: "Cut a new link card" })).toBe("Cut a new link card");
    expect(title("dailyQuestTemplates", { id: "q1", description: "Submit 3 cards" })).toBe("Submit 3 cards");
    expect(title("contributorAwardNominations", { id: "n1", note: "Great cards all week" })).toBe("Great cards all week");
    expect(title("speechOutcomeRuns", { id: "v::2NR::flow+lay", videoId: "dQw4w9WgXcQ", speechKey: "2NR", lens: "flow+lay" })).toBe("2NR · flow+lay");
    expect(title("pageFlowCharts", { pageKey: "/docs/topics/nato" })).toBe("/docs/topics/nato");
    expect(title("dailyBestCardAnnouncements", { dayKey: "2026-12-06", contribution: { argBlock: "Heg good", topic: "NATO" } })).toBe("2026-12-06 · Heg good");
  });

  it("titles a flow summary by its round and first argument", () => {
    const summaries = [
      { rowIndex: 0, isHeading: true, argument: "Contention 1" },
      { rowIndex: 1, isHeading: false, argument: "  " },
      { rowIndex: 2, isHeading: false, argument: "<b>Deterrence</b>  DA" },
      { rowIndex: 3, isHeading: false, argument: "Econ" },
    ];
    expect(title("flowSummaries", { roundId: "r-12", summaries })).toBe("Round r-12 · Deterrence DA");
    expect(title("flowSummaries", { roundId: " r-12 ", summaries: [{ isHeading: true, argument: "Contention 1" }] })).toBe("Round r-12");
    expect(title("flowSummaries", { roundId: "r-12", summaries: "not an array" })).toBe("Round r-12");
    expect(title("flowSummaries", { roundId: "r-12", summaries: [null, 5, { argument: "Plan text" }] })).toBe("Round r-12 · Plan text");
    expect(title("flowSummaries", { roundId: "  ", summaries }, "r-9")).toBe("Tool · r-9");
    expect(title("flowSummaries", { summaries }, "r-9")).toBe("Tool · r-9");
  });

  it("prefers a record's own text over the topic every record of the tool shares", () => {
    expect(title("trackedArguments", { id: "t1", topic: "NATO", argBlock: "Deterrence DA" })).toBe("Deterrence DA");
    expect(title("evidenceLibraryEntries", { id: "e1", topic: "NATO", argBlock: "Heg good", text: "card body" })).toBe("Heg good");
    expect(title("contributions", { id: "c1", argBlock: "Econ DA" })).toBe("Econ DA");
    expect(title("sprintNotes", { id: "s1", topic: "NATO", text: "Find 2AC answers" })).toBe("Find 2AC answers");
    expect(title("sprintWhiteboardNotes", { id: "s1", topic: "NATO", text: "Perms" })).toBe("Perms");
    expect(title("prepRoomChecklist", { id: "p1", topic: "NATO", text: "Update the T shell" })).toBe("Update the T shell");
    expect(title("completedResearchTasks", { id: "c1", topic: "NATO", assignment: { task: { argBlock: "Russia DA" } } })).toBe("Russia DA");
    expect(title("pendingTaskVerifications", { id: "p1", assignment: { task: { argBlock: "Cap K" } } })).toBe("Cap K");
  });

  it("falls through to the generic fields, then the id, when a builder finds nothing", () => {
    expect(title("trackedArguments", { id: "t1", topic: "NATO" })).toBe("NATO");
    expect(title("contributions", { id: "c1", argBlock: "  ", topic: "NATO" })).toBe("NATO");
    expect(title("judgeParadigmSelections", { roundId: "r1", paradigm: "tab" }, "r1")).toBe("Tool · r1");
    expect(title("opponentPersonaSelections", { persona: ["not", "an", "object"] }, "s1")).toBe("Tool · s1");
    expect(title("speechOutcomeRuns", { lens: "flow" }, "v::x")).toBe("Tool · v::x");
    expect(title("pageFlowCharts", { pageKey: "//evil.example/x" }, "k")).toBe("Tool · k");
    expect(title("dailyBestCardAnnouncements", { dayKey: "2026-12-06" }, "2026-12-06")).toBe("Tool · 2026-12-06");
    expect(toolRecordItemTitle("Tool", "not json", "d1", "spellcheckDictionary")).toBe("Tool · d1");
  });

  it("titles an opponent team profile by its team and win-loss record", () => {
    const record = { wins: 5, losses: 3, winRate: 0.63 };
    expect(title("opponentTeamProfiles", { teamId: "Westlake AB", roundsRecorded: 8, record }, "Westlake AB")).toBe("Westlake AB · 5-3");
    expect(title("opponentTeamProfiles", { teamId: " Lexington  CD ", record: { wins: 0, losses: 0 } })).toBe("Lexington CD · 0-0");
    expect(title("opponentTeamProfiles", { teamId: "Westlake AB", record: { wins: "5", losses: 3 } })).toBe("Westlake AB");
    expect(title("opponentTeamProfiles", { teamId: "Westlake AB", record: { wins: 1.5, losses: -1 } })).toBe("Westlake AB");
    expect(title("opponentTeamProfiles", { teamId: "Westlake AB", record: null })).toBe("Westlake AB");
    expect(title("opponentTeamProfiles", { teamId: "Westlake AB" })).toBe("Westlake AB");
    expect(title("opponentTeamProfiles", { teamId: "  ", record }, "t-1")).toBe("Tool · t-1");
    expect(title("opponentTeamProfiles", { record }, "t-1")).toBe("Tool · t-1");
  });

  it("titles a judge profile by the judge and the rounds judged", () => {
    const profile = { roundsJudged: 7, tournamentsJudged: 3, sideBias: { affWins: 4, negWins: 3 } };
    expect(title("judgeProfiles", { judgeId: "Jane Doe", ...profile }, "Jane Doe")).toBe("Jane Doe · 7 rounds");
    expect(title("judgeProfiles", { judgeId: " Sam   Lee ", roundsJudged: 1 })).toBe("Sam Lee · 1 round");
    expect(title("judgeProfiles", { judgeId: "Sam Lee", roundsJudged: 0 })).toBe("Sam Lee · 0 rounds");
    expect(title("judgeProfiles", { judgeId: "Sam Lee", roundsJudged: "7" })).toBe("Sam Lee");
    expect(title("judgeProfiles", { judgeId: "Sam Lee", roundsJudged: 2.5 })).toBe("Sam Lee");
    expect(title("judgeProfiles", { judgeId: "Sam Lee", roundsJudged: -1 })).toBe("Sam Lee");
    expect(title("judgeProfiles", { judgeId: "Sam Lee" })).toBe("Sam Lee");
    expect(title("judgeProfiles", { judgeId: " ", ...profile }, "j-1")).toBe("Tool · j-1");
    expect(title("judgeProfiles", profile, "j-1")).toBe("Tool · j-1");
  });

  it("titles a judge round record by the judge, tournament, date and winning side", () => {
    const round = { id: "j1", judgeId: "Jane Doe", tournamentName: "Glenbrooks", date: "2026-11-14", division: "VCX", winningSide: "aff", affSpeakerPoints: 29, negSpeakerPoints: 28.5 };
    expect(title("judgeRoundRecords", round, "j1")).toBe("Jane Doe · Glenbrooks · 2026-11-14 · Aff win");
    expect(title("judgeRoundRecords", { ...round, winningSide: "neg" })).toBe("Jane Doe · Glenbrooks · 2026-11-14 · Neg win");
    expect(title("judgeRoundRecords", { ...round, winningSide: "both", date: " " })).toBe("Jane Doe · Glenbrooks");
    // Two rounds at one tournament no longer share its name as their title.
    expect(title("judgeRoundRecords", { ...round, date: "2026-11-15" })).not.toBe(title("judgeRoundRecords", round));
    // Without a judge the generic fields take over (the tournament), then the id.
    expect(title("judgeRoundRecords", { ...round, judgeId: "  " }, "j1")).toBe("Glenbrooks");
    expect(title("judgeRoundRecords", { winningSide: "aff" }, "j1")).toBe("Tool · j1");
  });

  it("titles an opponent round record by the team, tournament, date, side and result", () => {
    const round = { id: "o1", teamId: "Westlake AB", tournamentName: "Glenbrooks", date: "2026-11-14", division: "VCX", side: "neg", won: false, caseName: "Courts CP" };
    expect(title("opponentRoundRecords", round, "o1")).toBe("Westlake AB · Glenbrooks · 2026-11-14 · Neg · Loss");
    expect(title("opponentRoundRecords", { ...round, side: "aff", won: true })).toBe("Westlake AB · Glenbrooks · 2026-11-14 · Aff · Win");
    expect(title("opponentRoundRecords", { ...round, side: "?", won: "yes" })).toBe("Westlake AB · Glenbrooks · 2026-11-14");
    expect(title("opponentRoundRecords", { teamId: " Lex  CD " })).toBe("Lex CD");
    expect(title("opponentRoundRecords", { ...round, teamId: "" }, "o1")).toBe("Glenbrooks");
    expect(title("opponentRoundRecords", { side: "neg", won: true }, "o1")).toBe("Tool · o1");
  });

  it("titles your own round by its tournament, date, side, result and opponent", () => {
    const round = { id: "h1", teamId: "Us AB", tournamentName: "Glenbrooks", date: "2026-11-14", division: "VCX", side: "aff", won: true, opponentTeamId: "Lexington CD" };
    expect(title("ownRoundHistory", round, "h1")).toBe("Glenbrooks · 2026-11-14 · Aff · Win · vs Lexington CD");
    expect(title("ownRoundHistory", { ...round, opponentTeamId: " ", won: false })).toBe("Glenbrooks · 2026-11-14 · Aff · Loss");
    expect(title("ownRoundHistory", { ...round, opponentTeamId: 7 })).toBe("Glenbrooks · 2026-11-14 · Aff · Win");
    expect(title("ownRoundHistory", { ...round, tournamentName: "" }, "h1")).toBe("Tool · h1");
  });

  it("titles a pasted-speech verdict by its judge, day and speech count", () => {
    const speech = (id: string, text: unknown) => ({ id, name: id.toUpperCase(), side: "aff", text });
    const verdict = {
      id: "speech-judge-1",
      judgeName: "Tabula Rasa",
      judgedAt: Date.UTC(2026, 11, 15, 23, 30),
      decision: "Decision: Aff. RFD: ...",
      speeches: [speech("1ac", "Plan text"), speech("1nc", " <p>DA</p> "), speech("2ac", "  "), speech("2nc", 7)],
    };
    expect(title("speechJudgeDecisions", verdict, "speech-judge-1")).toBe("Tabula Rasa · 2026-12-15 · 2 speeches");
    expect(title("speechJudgeDecisions", { ...verdict, speeches: [speech("1ac", "x")] })).toBe("Tabula Rasa · 2026-12-15 · 1 speech");
    expect(title("speechJudgeDecisions", { ...verdict, speeches: [] })).toBe("Tabula Rasa · 2026-12-15 · 0 speeches");
    expect(title("speechJudgeDecisions", { ...verdict, speeches: "lost" })).toBe("Tabula Rasa · 2026-12-15");
    expect(title("speechJudgeDecisions", { ...verdict, judgeName: " " })).toBe("2026-12-15 · 2 speeches");
    // Two verdicts by one judge no longer share its name as their title.
    expect(title("speechJudgeDecisions", { ...verdict, judgedAt: Date.UTC(2026, 11, 16) })).not.toBe(title("speechJudgeDecisions", verdict));
    // Without a usable judgedAt the generic fields take over (the judge), then the id.
    for (const judgedAt of [undefined, "2026-12-15", Number.NaN, 9e15]) {
      expect(title("speechJudgeDecisions", { ...verdict, judgedAt }, "speech-judge-1")).toBe("Tabula Rasa");
    }
    expect(title("speechJudgeDecisions", { speeches: [] }, "speech-judge-1")).toBe("Tool · speech-judge-1");
  });

  it("titles a Review Queue record by its card, status, author and comment count", () => {
    const comment = (id: string) => ({ id, reviewerId: "bob", body: "Cite the date", severity: "blocking", resolved: false });
    const review = { cardId: "card-12", status: "changes_requested", authorId: "alice", comments: [comment("c1"), comment("c2")], statusChangedAt: 1 };
    expect(title("peerReviews", review, "card-12")).toBe("card-12 · Changes requested · by alice · 2 comments");
    expect(title("peerReviews", { ...review, comments: [comment("c1")] })).toBe("card-12 · Changes requested · by alice · 1 comment");
    expect(title("peerReviews", { ...review, status: "in_review", comments: [] })).toBe("card-12 · In review · by alice · 0 comments");
    expect(title("peerReviews", { ...review, authorId: undefined, comments: "lost" })).toBe("card-12 · Changes requested");
    // An unknown or prototype-named status is left out rather than shown raw.
    for (const status of ["shipped", "toString", 3, undefined]) {
      expect(title("peerReviews", { ...review, status })).toBe("card-12 · by alice · 2 comments");
    }
    // Two reviews by one author no longer read the same once their status differs.
    expect(title("peerReviews", { ...review, status: "approved" })).not.toBe(title("peerReviews", review));
    // Without a card the generic fields take over, then the id.
    expect(title("peerReviews", { ...review, cardId: " " }, "card-12")).toBe("Tool · card-12");
  });

  it("titles a Card Score History record by its contributor, card, score and day", () => {
    const entry = { id: "csh-1", cardId: "card-12", contributorId: "alice", overallScore: 72, scoredAt: "2026-12-15T23:30:00.000Z" };
    expect(title("cardScoreHistory", entry, "csh-1")).toBe("alice · card-12 · 72/100 · 2026-12-15");
    expect(title("cardScoreHistory", { ...entry, overallScore: 0 })).toBe("alice · card-12 · 0/100 · 2026-12-15");
    expect(title("cardScoreHistory", { ...entry, contributorId: " " })).toBe("card-12 · 72/100 · 2026-12-15");
    // A score outside 0–100 or not a finite number is left out rather than shown raw.
    for (const overallScore of [-1, 101, Number.NaN, Number.POSITIVE_INFINITY, "72", undefined]) {
      expect(title("cardScoreHistory", { ...entry, overallScore })).toBe("alice · card-12 · 2026-12-15");
    }
    // An unreadable or out-of-range scoredAt leaves the day out.
    for (const scoredAt of ["not a date", 1765843200000, "+300000-01-01T00:00:00Z", undefined]) {
      expect(title("cardScoreHistory", { ...entry, scoredAt })).toBe("alice · card-12 · 72/100");
    }
    // Two scorings of one card no longer read the same.
    expect(title("cardScoreHistory", { ...entry, overallScore: 80, scoredAt: "2026-12-16T01:00:00.000Z" })).not.toBe(title("cardScoreHistory", entry));
    // Without a card the generic fields take over, then the id.
    expect(title("cardScoreHistory", { ...entry, cardId: "" }, "csh-1")).toBe("Tool · csh-1");
  });

  it("titles a Card Revision History record by its card, contributor, day and argument", () => {
    const revision = {
      id: "rev-1",
      cardId: "card-12",
      contributorId: "alice",
      revisedAt: "2026-12-15T23:30:00.000Z",
      before: { qualitySignals: [0.4], citationCompleteness: 0.5, evidenceYear: 2020, wordCount: 80 },
      after: { qualitySignals: [0.8], citationCompleteness: 0.9, evidenceYear: 2024, wordCount: 90 },
      beforeText: { argBlock: "Deterrence", text: "old", cite: "Smith 20" },
      afterText: { argBlock: "Deterrence <b>DA</b>", text: "new", cite: "Smith 24" },
    };
    expect(title("revisionHistory", revision, "rev-1")).toBe("card-12 · by alice · 2026-12-15 · Deterrence DA");
    // A record saved before the text snapshots existed, or with a blank contributor, keeps the other parts.
    expect(title("revisionHistory", { ...revision, afterText: undefined })).toBe("card-12 · by alice · 2026-12-15");
    expect(title("revisionHistory", { ...revision, afterText: "Deterrence DA" })).toBe("card-12 · by alice · 2026-12-15");
    expect(title("revisionHistory", { ...revision, contributorId: " " })).toBe("card-12 · 2026-12-15 · Deterrence DA");
    // An unreadable or out-of-range revisedAt leaves the day out.
    for (const revisedAt of ["not a date", 1765843200000, "+300000-01-01T00:00:00Z", undefined]) {
      expect(title("revisionHistory", { ...revision, revisedAt })).toBe("card-12 · by alice · Deterrence DA");
    }
    // Two revisions of one card no longer read the same.
    expect(title("revisionHistory", { ...revision, contributorId: "bob", revisedAt: "2026-12-16T01:00:00.000Z" })).not.toBe(
      title("revisionHistory", revision),
    );
    // A long argument is what the clip cuts, so the card, contributor and day stay readable.
    const long = title("revisionHistory", { ...revision, afterText: { argBlock: "x".repeat(500) } });
    expect(long.startsWith("card-12 · by alice · 2026-12-15 · x")).toBe(true);
    // Without a card the generic fields take over, then the id.
    expect(title("revisionHistory", { ...revision, cardId: "" }, "rev-1")).toBe("Tool · rev-1");
  });

  it("titles a Contributor Availability profile by its contributor, skill level and task load", () => {
    const profile = { contributorId: "alice", skillLevel: "advanced", activeTaskCount: 2, maxConcurrentTasks: 5 };
    expect(title("contributorAvailability", profile, "alice")).toBe("alice · Advanced · 2 / 5 tasks");
    expect(title("contributorAvailability", { ...profile, skillLevel: "novice", activeTaskCount: 0 })).toBe("alice · Novice · 0 / 5 tasks");
    // An unknown skill level is left out; so is an inherited key.
    for (const skillLevel of ["expert", "toString", 2, undefined]) {
      expect(title("contributorAvailability", { ...profile, skillLevel })).toBe("alice · 2 / 5 tasks");
    }
    // The load is left out unless both counts are whole numbers ≥ 0.
    for (const bad of [-1, 1.5, "2", Number.NaN, undefined]) {
      expect(title("contributorAvailability", { ...profile, activeTaskCount: bad })).toBe("alice · Advanced");
      expect(title("contributorAvailability", { ...profile, maxConcurrentTasks: bad })).toBe("alice · Advanced");
    }
    // Two profiles no longer read alike by their tool label.
    expect(title("contributorAvailability", { ...profile, contributorId: "bob" })).not.toBe(title("contributorAvailability", profile));
    // Without a contributor the generic fields take over, then the id.
    expect(title("contributorAvailability", { ...profile, contributorId: " " }, "alice")).toBe("Tool · alice");
  });

  it("titles a Debate Versus AI round by its round, format, side and speech count", () => {
    const speech = { name: "1AC", speaker: "user", text: "We affirm." };
    const round = { roundId: "r-12", styleKey: "publicForum", userSide: "primary", submittedSpeeches: [speech, speech, speech] };
    expect(title("aiVersusRounds", round, "r-12")).toBe("Round r-12 · Public Forum · as Aff · 3 speeches");
    expect(title("aiVersusRounds", { ...round, userSide: "secondary", submittedSpeeches: [speech] })).toBe("Round r-12 · Public Forum · as Neg · 1 speech");
    expect(title("aiVersusRounds", { ...round, styleKey: "worldSchools", submittedSpeeches: [] })).toBe("Round r-12 · World Schools · as Prop · 0 speeches");
    // Congress has no second side, and an unknown side is left out rather than guessed.
    expect(title("aiVersusRounds", { ...round, styleKey: "congress", userSide: "secondary" })).toBe("Round r-12 · Congress · 3 speeches");
    expect(title("aiVersusRounds", { ...round, userSide: "aff" })).toBe("Round r-12 · Public Forum · 3 speeches");
    // An unknown format leaves format and side out; a non-list of speeches leaves the count out.
    for (const styleKey of ["toString", "unknown", 3, undefined]) {
      expect(title("aiVersusRounds", { ...round, styleKey })).toBe("Round r-12 · 3 speeches");
    }
    expect(title("aiVersusRounds", { ...round, submittedSpeeches: "3" })).toBe("Round r-12 · Public Forum · as Aff");
    // Two rounds no longer read alike.
    expect(title("aiVersusRounds", { ...round, roundId: "r-13" })).not.toBe(title("aiVersusRounds", round));
    // Without a round id the generic fallback (label and id) takes over.
    expect(title("aiVersusRounds", { ...round, roundId: " " }, "r-12")).toBe("Tool · r-12");
  });

  it("titles a Practice Round Simulator round by its round, day, opponent, paradigm and outcome", () => {
    const speechOrder = [
      { index: 0, name: "1AC", secondary: false, time: 8, speaker: "user" },
      { index: 1, name: "1NC", secondary: true, time: 8, speaker: "ai" },
    ];
    const setup = { speechOrder, judgeParadigm: { id: "policymaker", name: "Policymaker" }, opponentPersona: { id: "k", name: "Kritikal Kate" } };
    const round = { roundId: "r-12", createdAt: Date.UTC(2026, 11, 15, 23, 30), setup, judgeDecision: { winner: "primary", keyVotingIssues: [], rationale: "" } };
    expect(title("practiceRounds", round, "r-12")).toBe("Round r-12 · 2026-12-15 · vs Kritikal Kate · Policymaker · Won");
    expect(title("practiceRounds", { ...round, judgeDecision: { winner: "secondary" } })).toBe("Round r-12 · 2026-12-15 · vs Kritikal Kate · Policymaker · Lost");
    // The user's side comes from their slot: speaking second turns the same winner into a loss.
    const asNeg = { ...setup, speechOrder: speechOrder.map((slot) => ({ ...slot, speaker: slot.secondary ? "user" : "ai" })) };
    expect(title("practiceRounds", { ...round, setup: asNeg })).toBe("Round r-12 · 2026-12-15 · vs Kritikal Kate · Policymaker · Lost");
    // Before an AI judge decides, the round is pending.
    for (const judgeDecision of [undefined, null]) {
      expect(title("practiceRounds", { ...round, judgeDecision })).toBe("Round r-12 · 2026-12-15 · vs Kritikal Kate · Policymaker · Pending");
    }
    // An unknown winner, or no user slot to compare it with, leaves the outcome out rather than guessing.
    expect(title("practiceRounds", { ...round, judgeDecision: { winner: "aff" } })).toBe("Round r-12 · 2026-12-15 · vs Kritikal Kate · Policymaker");
    for (const order of [[], "1AC", undefined, [{ speaker: "ai" }]]) {
      expect(title("practiceRounds", { ...round, setup: { ...setup, speechOrder: order } })).toBe("Round r-12 · 2026-12-15 · vs Kritikal Kate · Policymaker");
    }
    // No AI opponent, no paradigm and an unreadable day are each left out.
    expect(title("practiceRounds", { ...round, setup: { ...setup, opponentPersona: null } })).toBe("Round r-12 · 2026-12-15 · Policymaker · Won");
    expect(title("practiceRounds", { ...round, setup: { ...setup, judgeParadigm: "policymaker" } })).toBe("Round r-12 · 2026-12-15 · vs Kritikal Kate · Won");
    for (const createdAt of [undefined, "2026-12-15", Number.NaN, 9e15]) {
      expect(title("practiceRounds", { ...round, createdAt })).toBe("Round r-12 · vs Kritikal Kate · Policymaker · Won");
    }
    // A malformed setup still names the round.
    expect(title("practiceRounds", { roundId: "r-12", setup: "x" })).toBe("Round r-12");
    // Two attempts no longer read alike.
    expect(title("practiceRounds", { ...round, roundId: "r-13" })).not.toBe(title("practiceRounds", round));
    // Without a round id the generic fallback (label and id) takes over.
    expect(title("practiceRounds", { ...round, roundId: "" }, "r-12")).toBe("Tool · r-12");
  });

  it("titles a Vulnerability Reports round by its round, counts and most exposed argument", () => {
    const row = (argument: string, vulnerabilityScore: number, isUnanswered = false) => ({
      rowIndex: 0,
      argument,
      originSpeech: "1AC",
      sideKey: "aff",
      lastSpeech: "1NC",
      isUnanswered,
      opposingResponses: 1,
      sameSideExtensions: 0,
      vulnerabilityScore,
    });
    const report = [row("Econ advantage", 50), row("Deterrence DA", 80, true), row("Solvency", 80, true)];
    const record = { roundId: "r-12", report, sideKeys: ["aff", "neg"] };
    // The first of two equally exposed arguments wins.
    expect(title("vulnerabilityReports", record, "r-12")).toBe("Round r-12 · 3 arguments · 2 unanswered · most exposed: Deterrence DA");
    expect(title("vulnerabilityReports", { ...record, report: [row("<p>Econ</p>", 10)] })).toBe("Round r-12 · 1 argument · 0 unanswered · most exposed: Econ");
    // An empty report still counts; rows that aren't objects are not counted.
    expect(title("vulnerabilityReports", { ...record, report: [] })).toBe("Round r-12 · 0 arguments · 0 unanswered");
    expect(title("vulnerabilityReports", { ...record, report: [null, "x", [], row("Econ advantage", 50)] })).toBe(
      "Round r-12 · 1 argument · 0 unanswered · most exposed: Econ advantage",
    );
    // Rows without text or a finite score are counted but never named the most exposed.
    expect(
      title("vulnerabilityReports", { ...record, report: [row(" ", 99, true), { ...row("Kritik", 0), vulnerabilityScore: Number.NaN }, { ...row("T", 0), vulnerabilityScore: "90" }] }),
    ).toBe("Round r-12 · 3 arguments · 1 unanswered");
    // A report that isn't a list leaves the counts and argument out.
    for (const bad of [undefined, null, "report", { 0: row("Econ", 1) }]) {
      expect(title("vulnerabilityReports", { ...record, report: bad })).toBe("Round r-12");
    }
    // Two rounds no longer read alike.
    expect(title("vulnerabilityReports", { ...record, roundId: "r-13" })).not.toBe(title("vulnerabilityReports", record));
    // Without a round id the generic fallback (label and id) takes over.
    expect(title("vulnerabilityReports", { ...record, roundId: " " }, "r-12")).toBe("Tool · r-12");
  });

  it("titles a Contributor Flow by its contributor, round, side and argument count", () => {
    const box = (content: string) => ({ content, children: [] });
    const record = { contributorId: "alice", roundId: "r-12", sideKey: "A", flow: { columns: ["1AC", "1NC"], children: [box("Econ"), box("Deterrence DA")] } };
    expect(title("roundContributorFlows", record, "alice")).toBe("alice · Round r-12 · Side A · 2 arguments");
    expect(title("roundContributorFlows", { ...record, flow: { children: [box("Econ")] } })).toBe("alice · Round r-12 · Side A · 1 argument");
    // Entries that aren't boxes are not counted; an empty flow still counts.
    expect(title("roundContributorFlows", { ...record, flow: { children: [null, "x", [], box("K")] } })).toBe("alice · Round r-12 · Side A · 1 argument");
    expect(title("roundContributorFlows", { ...record, flow: { children: [] } })).toBe("alice · Round r-12 · Side A · 0 arguments");
    // A flow without a children list leaves the count out; a blank side or contributor is left out.
    for (const flow of [undefined, null, "flow", { children: { 0: box("Econ") } }]) {
      expect(title("roundContributorFlows", { ...record, flow })).toBe("alice · Round r-12 · Side A");
    }
    expect(title("roundContributorFlows", { ...record, sideKey: " ", contributorId: undefined })).toBe("Round r-12 · 2 arguments");
    // Two members' flows of different rounds no longer read alike.
    expect(title("roundContributorFlows", { ...record, roundId: "r-13" })).not.toBe(title("roundContributorFlows", record));
    // Without a round id the generic fallback (label and id) takes over.
    expect(title("roundContributorFlows", { ...record, roundId: "" }, "alice")).toBe("Tool · alice");
  });

  it("titles a Coach Workspace History snapshot by its round, side, replaced day, prompt count and AI feedback", () => {
    const prompt = (text: string) => ({ kind: "extension", prompt: text });
    const record = {
      id: "r-12-AFF-v1-0",
      roundId: "r-12",
      sideKey: "AFF",
      prompts: [prompt("Extend Econ"), prompt("Weigh scope")],
      aiFeedback: "Collapse earlier.",
      createdAt: Date.UTC(2026, 11, 14),
      replacedAt: Date.UTC(2026, 11, 15, 23, 30),
    };
    expect(title("coachingSessionHistory", record, "r-12-AFF-v1-0")).toBe("Round r-12 · AFF · Replaced 2026-12-15 · 2 prompts · with AI feedback");
    expect(title("coachingSessionHistory", { ...record, prompts: [prompt("Extend Econ")], aiFeedback: " " })).toBe("Round r-12 · AFF · Replaced 2026-12-15 · 1 prompt");
    expect(title("coachingSessionHistory", { ...record, prompts: [], aiFeedback: undefined })).toBe("Round r-12 · AFF · Replaced 2026-12-15 · 0 prompts");
    // A non-list `prompts`, blank side and unreadable `replacedAt` are left out.
    for (const prompts of [undefined, null, "x", { 0: prompt("Extend") }]) {
      expect(title("coachingSessionHistory", { ...record, prompts })).toBe("Round r-12 · AFF · Replaced 2026-12-15 · with AI feedback");
    }
    for (const replacedAt of [undefined, "2026-12-15", Number.NaN, 9e15]) {
      expect(title("coachingSessionHistory", { ...record, replacedAt, sideKey: " " })).toBe("Round r-12 · 2 prompts · with AI feedback");
    }
    // Two versions of one session replaced on different days no longer read alike.
    expect(title("coachingSessionHistory", { ...record, replacedAt: Date.UTC(2026, 11, 16) })).not.toBe(title("coachingSessionHistory", record));
    // Without a round id the generic fallback (label and id) takes over.
    expect(title("coachingSessionHistory", { ...record, roundId: "" }, "r-12-AFF-v1-0")).toBe("Tool · r-12-AFF-v1-0");
  });

  it("titles a Favorite Reference by its title, authors and year, else its citation", () => {
    const citation = "Smith, J. (2024). Nuclear deterrence. Foreign Affairs, 103(2).";
    const favorite = {
      id: "ref-abc",
      citation,
      url: "https://example.org/deterrence",
      title: "Nuclear deterrence in a multipolar world",
      authors: "Smith, J.",
      year: "2024",
      publication: "Foreign Affairs",
      page: "/docs/guides/evidence",
      savedAt: Date.UTC(2026, 11, 15),
    };
    expect(title("docsFavoriteReferences", favorite, "ref-abc")).toBe("Nuclear deterrence in a multipolar world · Smith, J. · 2024");
    // Blank or missing authors and year are left out.
    expect(title("docsFavoriteReferences", { ...favorite, authors: " ", year: undefined })).toBe("Nuclear deterrence in a multipolar world");
    // Without a parsed title the citation (previously never read) titles the source.
    expect(title("docsFavoriteReferences", { ...favorite, title: undefined }, "ref-abc")).toBe(citation);
    // A long citation is clipped like any title.
    const long = title("docsFavoriteReferences", { citation: `Smith, J. (2024). ${"Deterrence ".repeat(20)}` });
    expect(long).toHaveLength(80);
    expect(long.startsWith("Smith, J. (2024). Deterrence") && long.endsWith("…")).toBe(true);
    expect(title("docsFavoriteReferences", { id: "ref-x", citation: "  <i>Jones</i>   2023,\n Climate  report ", savedAt: 1 })).toBe("Jones 2023, Climate report");
    // Two untitled favorites no longer read alike.
    expect(title("docsFavoriteReferences", { citation: "Lee 2022" })).not.toBe(title("docsFavoriteReferences", { citation: "Kim 2021" }));
    // With neither a title nor a citation the generic fallback (label and id) takes over.
    expect(title("docsFavoriteReferences", { ...favorite, title: "", citation: " " }, "ref-abc")).toBe("Tool · ref-abc");
  });

  it("titles a Topic Coverage snapshot by its topic, day and coverage counts", () => {
    const snapshot = { id: "cs-1", topic: "Nuclear deterrence", createdAt: Date.UTC(2026, 11, 15, 23, 30), covered: 14, thin: 3, missing: 3, total: 20 };
    expect(title("topicCoverageSnapshots", snapshot, "cs-1")).toBe("Nuclear deterrence · 2026-12-15 · 14/20 covered · 3 thin · 3 missing");
    expect(title("topicCoverageSnapshots", { ...snapshot, covered: 0, thin: 0, missing: 0, total: 0 })).toBe(
      "Nuclear deterrence · 2026-12-15 · 0/0 covered · 0 thin · 0 missing",
    );
    // A count that isn't a whole number >= 0 leaves every count out rather than showing a partial tally.
    for (const bad of [-1, 1.5, Number.NaN, "3", undefined]) {
      expect(title("topicCoverageSnapshots", { ...snapshot, thin: bad })).toBe("Nuclear deterrence · 2026-12-15");
      expect(title("topicCoverageSnapshots", { ...snapshot, total: bad })).toBe("Nuclear deterrence · 2026-12-15");
    }
    // Two snapshots of one topic no longer read the same.
    expect(title("topicCoverageSnapshots", { ...snapshot, covered: 16, missing: 1, createdAt: Date.UTC(2026, 11, 16) })).not.toBe(
      title("topicCoverageSnapshots", snapshot),
    );
    // Without a readable day or a topic the generic fields take over (the topic), then the id.
    for (const createdAt of ["2026-12-15", Number.POSITIVE_INFINITY, 9e15, undefined]) {
      expect(title("topicCoverageSnapshots", { ...snapshot, createdAt })).toBe("Nuclear deterrence");
    }
    expect(title("topicCoverageSnapshots", { ...snapshot, topic: " " }, "cs-1")).toBe("Tool · cs-1");
  });

  it("titles a judge award by the award, debater, judge, tournament and day", () => {
    const award = { id: "ja-1", kind: "best_speaker", debaterId: "alice", judgeName: "Jane Doe", tournament: "Glenbrooks", awardedAt: Date.UTC(2026, 11, 15, 23, 30) };
    expect(title("judgeAwards", award, "ja-1")).toBe("Best Speaker · alice · by Jane Doe · Glenbrooks · 2026-12-15");
    expect(title("judgeAwards", { ...award, kind: "best_research" })).toBe("Best Research Award · alice · by Jane Doe · Glenbrooks · 2026-12-15");
    expect(title("judgeAwards", { ...award, judgeName: " ", tournament: "", debaterId: undefined })).toBe("Best Speaker · 2026-12-15");
    // An unreadable or out-of-range awardedAt leaves the day out.
    for (const awardedAt of ["2026-12-15", Number.NaN, 9e15, undefined]) {
      expect(title("judgeAwards", { ...award, awardedAt })).toBe("Best Speaker · alice · by Jane Doe · Glenbrooks");
    }
    // Two awards to one debater no longer read alike.
    expect(title("judgeAwards", { ...award, kind: "most_improved", tournament: "TOC" })).not.toBe(title("judgeAwards", award));
    // An unknown kind (or one only on the object prototype) falls through to the generic fields, then the id.
    for (const kind of ["best_dancer", "toString", 3, undefined]) {
      expect(title("judgeAwards", { ...award, kind }, "ja-1")).toBe("Jane Doe");
      expect(title("judgeAwards", { ...award, kind, judgeName: "" }, "ja-1")).toBe("Tool · ja-1");
    }
  });

  it("titles a Quest Streak History record by its contributor, day and result", () => {
    const result = { id: "alice::2026-12-15", contributorId: "alice", dayKey: "2026-12-15", isComplete: true };
    expect(title("dailyMissionResults", result, "alice::2026-12-15")).toBe("alice · 2026-12-15 · Quests complete");
    expect(title("dailyMissionResults", { ...result, isComplete: false })).toBe("alice · 2026-12-15 · Quests incomplete");
    // A result that isn't a boolean, or a blank contributor, is left out rather than guessed.
    for (const isComplete of ["true", 1, null, undefined]) {
      expect(title("dailyMissionResults", { ...result, isComplete })).toBe("alice · 2026-12-15");
    }
    expect(title("dailyMissionResults", { ...result, contributorId: " " })).toBe("2026-12-15 · Quests complete");
    // Two days of one contributor's streak no longer read alike.
    expect(title("dailyMissionResults", { ...result, dayKey: "2026-12-16" })).not.toBe(title("dailyMissionResults", result));
    // Without a day the record falls back to its id.
    expect(title("dailyMissionResults", { ...result, dayKey: "" }, "alice::")).toBe("Tool · alice::");
  });

  it("titles a Group Challenge Win Event by its contributor and day", () => {
    const event = { id: "challenge-win-event-1", contributorId: "alice", occurredAt: Date.UTC(2026, 11, 15, 23, 30) };
    expect(title("challengeWinEvents", event, "challenge-win-event-1")).toBe("alice · Challenge win · 2026-12-15");
    // An unreadable or out-of-range occurredAt leaves the day out.
    for (const occurredAt of ["2026-12-15", Number.NaN, 9e15, undefined]) {
      expect(title("challengeWinEvents", { ...event, occurredAt })).toBe("alice · Challenge win");
    }
    expect(title("challengeWinEvents", { ...event, contributorId: "bob" })).not.toBe(title("challengeWinEvents", event));
    // Without a contributor the record falls back to its id.
    for (const contributorId of ["", " ", 7, undefined]) {
      expect(title("challengeWinEvents", { ...event, contributorId }, "challenge-win-event-1")).toBe("Tool · challenge-win-event-1");
    }
  });

  it("titles a contributor award announcement by its day, first winner and how many more", () => {
    const award = (label: unknown, contributorId: unknown) => ({ kind: "card", label, contributorId, contributionCount: 2, totalHelpfulnessScore: 9 });
    const awards = [award("Best Evidence Finder", "alice"), award("Best Explainer", "bob"), award("Best Refutation", "cara")];
    expect(title("contributorAwardAnnouncements", { dayKey: "2026-12-06", awards }, "2026-12-06")).toBe("2026-12-06 · Best Evidence Finder: alice · +2 more");
    expect(title("contributorAwardAnnouncements", { dayKey: "2026-12-06", awards: [award(" Best  Annotator ", "dana")] })).toBe("2026-12-06 · Best Annotator: dana");
    expect(title("contributorAwardAnnouncements", { dayKey: "2026-12-06", awards: [null, award("", "x"), award("Best Explainer", 7), award("Best Explainer", "bob")] })).toBe(
      "2026-12-06 · Best Explainer: bob",
    );
    expect(title("contributorAwardAnnouncements", { dayKey: "2026-12-06", awards: [] })).toBe("2026-12-06");
    expect(title("contributorAwardAnnouncements", { dayKey: "2026-12-06", awards: "alice" })).toBe("2026-12-06");
    expect(title("contributorAwardAnnouncements", { dayKey: "2026-12-06" })).toBe("2026-12-06");
    expect(title("contributorAwardAnnouncements", { dayKey: " ", awards }, "d-1")).toBe("Tool · d-1");
    expect(title("contributorAwardAnnouncements", { awards }, "d-1")).toBe("Tool · d-1");
  });

  it("clips a built title and never reads a builder off the object prototype", () => {
    const long = title("spellcheckDictionary", { word: "w".repeat(300) });
    expect(long).toHaveLength(SQL_TOOL_TITLE_MAX);
    expect(long.endsWith("…")).toBe(true);
    expect(title("toString", { name: "Generic" })).toBe("Generic");
    expect(title("constructor", {}, "c")).toBe("Tool · c");
  });

  it("names only real catalog collections", () => {
    for (const collection of Object.keys(RECORD_TITLE_BUILDERS)) expect(findListableToolCollection(collection), collection).toBeDefined();
  });
});

describe("toolRecordItemHref", () => {
  const VIDEO = "dQw4w9WgXcQ";
  const href = (collection: string, data: unknown, clientId = "") =>
    toolRecordItemHref(collection, "/tool", typeof data === "string" ? data : JSON.stringify(data), clientId);

  it("opens each video record's video", () => {
    expect(href("debateVideosFavorites", { videoId: VIDEO, addedAt: 1 }, VIDEO)).toBe(`/videos/watch/${VIDEO}`);
    expect(href("debateVideosHidden", { videoId: VIDEO }, VIDEO)).toBe(`/videos/watch/${VIDEO}`);
    expect(href("debateVideoReports", { id: "rep-1", videoId: VIDEO, title: "Bad audio", report: "x" }, "rep-1")).toBe(`/videos/watch/${VIDEO}`);
    expect(href("speechOutcomeRuns", { id: `${VIDEO}::1AC::judge`, videoId: VIDEO }, `${VIDEO}::1AC::judge`)).toBe(`/videos/watch/${VIDEO}`);
    expect(href("videoFlowCharts", { videoId: VIDEO, chart: "{}" }, VIDEO)).toBe(`/videos/watch/${VIDEO}`);
    // Every collection in the set links somewhere other than the tool page.
    for (const collection of VIDEO_RECORD_COLLECTIONS) expect(href(collection, { videoId: VIDEO }, VIDEO)).not.toBe("/tool");
  });

  it("falls back to the client id only where it is the video id", () => {
    expect(href("debateVideosFavorites", "not json", VIDEO)).toBe(`/videos/watch/${VIDEO}`);
    expect(href("videoFlowCharts", {}, ` ${VIDEO} `)).toBe(`/videos/watch/${VIDEO}`);
    // A report's client id is the report's own id, never a video.
    expect(href("debateVideoReports", {}, VIDEO)).toBe("/tool");
  });

  it("opens the tool page for a missing or malformed video id", () => {
    expect(href("debateVideosFavorites", {}, "")).toBe("/tool");
    expect(href("debateVideosFavorites", { videoId: "short" }, "short")).toBe("/tool");
    expect(href("debateVideosFavorites", { videoId: "../../evil/x" }, "x")).toBe("/tool");
    expect(href("debateVideosFavorites", { videoId: 42 }, "abc")).toBe("/tool");
  });

  it("opens a public playlist's page, and My Playlists for a private one", () => {
    expect(href("debateVideoPlaylists", { id: "pl_abc", name: "Neg prep", isPublic: true }, "pl_abc")).toBe("/videos/playlists/pl_abc");
    expect(href("debateVideoPlaylists", { id: "pl a/b", isPublic: true }, "pl a/b")).toBe("/videos/playlists/pl%20a%2Fb");
    expect(href("debateVideoPlaylists", { id: "pl_abc", isPublic: false }, "pl_abc")).toBe("/videos/favorites?playlist=pl_abc");
    expect(href("debateVideoPlaylists", { id: "pl_abc" }, "pl_abc")).toBe("/videos/favorites?playlist=pl_abc");
    // Only a real `true` counts as public; anything else is the user's private copy.
    expect(href("debateVideoPlaylists", { isPublic: "true" }, "pl_abc")).toBe("/videos/favorites?playlist=pl_abc");
    expect(href("debateVideoPlaylists", { isPublic: true }, " ")).toBe("/tool");
  });

  it("encodes a private playlist id and falls back to the row's client id", () => {
    expect(href("debateVideoPlaylists", { id: " pl a/b&c " }, "x")).toBe("/videos/favorites?playlist=pl%20a%2Fb%26c");
    expect(href("debateVideoPlaylists", { id: 42, name: "Neg prep" }, "pl_row")).toBe("/videos/favorites?playlist=pl_row");
    expect(href("debateVideoPlaylists", { id: "" }, " pl_row ")).toBe("/videos/favorites?playlist=pl_row");
  });

  it("opens the tool page for a blank, overlong or control-character playlist id", () => {
    expect(href("debateVideoPlaylists", {}, "")).toBe("/tool");
    expect(href("debateVideoPlaylists", "garbage", "  ")).toBe("/tool");
    const long = `pl_${"a".repeat(PLAYLIST_ID_MAX)}`;
    expect(href("debateVideoPlaylists", { id: long }, long)).toBe("/tool");
    expect(href("debateVideoPlaylists", { id: "pl\nabc" }, "pl\nabc")).toBe("/tool");
    expect(href("debateVideoPlaylists", { id: "pl\u0000abc", isPublic: true }, "")).toBe("/tool");
    // A bad stored id still links through a well-formed client id.
    expect(href("debateVideoPlaylists", { id: "pl\u007fx" }, "pl_ok")).toBe("/videos/favorites?playlist=pl_ok");
    const max = "p".repeat(PLAYLIST_ID_MAX);
    expect(href("debateVideoPlaylists", { id: max }, "")).toBe(`/videos/favorites?playlist=${max}`);
  });

  it("opens a followed channel on My Playlists by its ch_ id", () => {
    expect(href("debateVideoFollowedChannels", { id: "ch_nsda", name: "NSDA", followedAt: "2026-01-01T00:00:00.000Z" }, "ch_nsda")).toBe(
      "/videos/favorites?playlist=ch_nsda",
    );
    expect(href("debateVideoFollowedChannels", { id: " ch_a-b " }, "x")).toBe("/videos/favorites?playlist=ch_a-b");
    expect(href("debateVideoFollowedChannels", { name: "NSDA" }, " ch_nsda ")).toBe("/videos/favorites?playlist=ch_nsda");
    expect(href("debateVideoFollowedChannels", { id: "pl_abc" }, "ch_row")).toBe("/videos/favorites?playlist=ch_row");
    expect(href("debateVideoFollowedChannels", { id: "ch_a&b" }, "")).toBe("/videos/favorites?playlist=ch_a%26b");
  });

  it("opens the tool page for a followed channel without a usable ch_ id", () => {
    expect(href("debateVideoFollowedChannels", {}, "")).toBe("/tool");
    expect(href("debateVideoFollowedChannels", "garbage", "NSDA")).toBe("/tool");
    expect(href("debateVideoFollowedChannels", { id: "ch_" }, "ch_")).toBe("/tool");
    expect(href("debateVideoFollowedChannels", { id: "pl_abc" }, "pl_abc")).toBe("/tool");
    expect(href("debateVideoFollowedChannels", { id: "ch_a\nb" }, "")).toBe("/tool");
    expect(href("debateVideoFollowedChannels", { id: `ch_${"a".repeat(PLAYLIST_ID_MAX)}` }, "")).toBe("/tool");
  });

  it("opens a docs page flow chart's page, but only on this site", () => {
    expect(href("pageFlowCharts", { pageKey: "/docs/features/flow" }, "/docs/features/flow")).toBe("/docs/features/flow");
    expect(href("pageFlowCharts", "garbage", "/docs/x")).toBe("/docs/x");
    for (const pageKey of ["//evil.example", "/\\evil.example", "https://evil.example/", "javascript:alert(1)", "docs/x", "/docs/x y", "/docs/\nx", ""]) {
      expect(href("pageFlowCharts", { pageKey }, pageKey)).toBe("/tool");
    }
  });

  it("opens a pinned debate's round", () => {
    expect(href("pinnedDebates", { roundId: "1733500000000", pinnedAt: 1 }, "1733500000000")).toBe("/debate?roundId=1733500000000");
    expect(href("pinnedDebates", { roundId: 42 }, "")).toBe("/debate?roundId=42");
    // Falls back to the row's client id, which is the round id.
    expect(href("pinnedDebates", "not json", " 17 ")).toBe("/debate?roundId=17");
  });

  it("opens the tool page for a pinned debate without a usable round id", () => {
    for (const roundId of ["r1", "0", "-3", "1.5", "1e3", "12abc", " ", "9007199254740993", "1&flowId=2"]) {
      expect(href("pinnedDebates", { roundId, isPublic: true }, roundId)).toBe("/tool");
    }
    expect(href("pinnedDebates", { roundId: Number.NaN }, "")).toBe("/tool");
    expect(href("pinnedDebates", { roundId: { id: 5 } }, "")).toBe("/tool");
  });

  it("opens a saved flow2 round outlined under Saved rounds", () => {
    expect(href("flow2SavedRounds", { id: "flow2-a1", title: "Pro vs Con" }, "flow2-a1")).toBe("/flow2?saved=flow2-a1");
    expect(href("flow2SavedRounds", "not json", " a/b&c ")).toBe("/flow2?saved=a%2Fb%26c");
    expect(href("flow2SavedRounds", { id: "x".repeat(201) }, "bad\u0000id")).toBe("/tool");
  });

  it("opens an AI Outcome Responses run on its round or flow, with the dialog on its speech", () => {
    const run = { id: "round-1733500000000:1AC", scope: "round-1733500000000", speechName: "1AC", side: "aff" };
    expect(href("aiOutcomeResponses", run, run.id)).toBe("/debate?roundId=1733500000000&outcomeResponses=1AC");
    expect(href("aiOutcomeResponses", { id: "flow-88:2NR", scope: "flow-88", speechName: "2nr" }, "flow-88:2NR")).toBe(
      "/debate?flowId=88&outcomeResponses=2NR",
    );
    // Falls back to the record's id, then to the row's client id (the collection's idField is id).
    expect(href("aiOutcomeResponses", { id: "round-5:1NC" }, "")).toBe("/debate?roundId=5&outcomeResponses=1NC");
    expect(href("aiOutcomeResponses", "not json", " flow-9:1AR ")).toBe("/debate?flowId=9&outcomeResponses=1AR");
    expect(href("aiOutcomeResponses", { id: "round-5:Final Focus" }, "")).toBe("/debate?roundId=5&outcomeResponses=FINAL%20FOCUS");
  });

  it("opens an AI Outcome Responses run's round or flow alone when it names no usable speech", () => {
    expect(href("aiOutcomeResponses", { scope: "round-5" }, "round-5")).toBe("/debate?roundId=5");
    expect(href("aiOutcomeResponses", { scope: "flow-9", speechName: "1AC&flowId=2" }, "flow-9:")).toBe("/debate?flowId=9");
    expect(href("aiOutcomeResponses", { scope: "flow-9", speechName: 7 }, "")).toBe("/debate?flowId=9");
  });

  it("opens the tool page for an AI Outcome Responses run without a usable scope", () => {
    for (const scope of ["", "round-0", "round-1.5", "round-12abc", "doc-5", "round-5&flowId=2", "9007199254740993"]) {
      expect(href("aiOutcomeResponses", { id: `${scope}:1AC`, scope }, `${scope}:1AC`), scope).toBe("/tool");
    }
    expect(href("aiOutcomeResponses", { scope: { kind: "round", id: 5 } }, "")).toBe("/tool");
  });

  it("opens a prep note's flow when it is attached to a flow argument", () => {
    expect(href("prepNotes", { id: "n1", flowId: 1733500000001, boxPath: [0, 1], text: "Extend" }, "n1")).toBe("/debate?flowId=1733500000001");
    expect(href("prepNotes", { id: "n1", flowId: "88", boxPath: [] }, "n1")).toBe("/debate?flowId=88");
  });

  it("opens a Flow Edit Log entry on the flow it edits", () => {
    expect(href("flowEdits", { id: "e1", flowId: 1733500000001, boxPath: [0, 2], authorId: "alice", content: "Extend", timestampMs: 1 }, "e1")).toBe(
      "/debate?flowId=1733500000001",
    );
    expect(href("flowEdits", { id: "e2", flowId: " 88 ", boxPath: [0] }, "e2")).toBe("/debate?flowId=88");
  });

  it("opens a Flow Edit Log entry without a usable flow on the Flow stage, outlined", () => {
    const outlined = (id: string) => `/research?section=workspace&stage=flow&flowEdit=${id}#panel-flow-edit-log`;
    // A missing, zero, negative, fractional or non-numeric flowId opens the entry itself; the client id is the edit's id, never a flow.
    for (const flowId of [undefined, 0, -3, 1.5, "abc", "12a", null, { id: 5 }]) {
      expect(href("flowEdits", { id: "e3", flowId, boxPath: [0] }, "123"), String(flowId)).toBe(outlined("e3"));
    }
    expect(href("flowEdits", { id: " edit 4/x ", flowId: "abc" }, "e4")).toBe(outlined("edit%204%2Fx"));
    // Falls back to the row's client id (the collection's idField is id).
    expect(href("flowEdits", { content: "No id" }, "e5")).toBe(outlined("e5"));
    expect(href("flowEdits", "not json", "e6")).toBe(outlined("e6"));
  });

  it("opens the tool page for a Flow Edit Log entry with no usable flow or edit id", () => {
    for (const id of [undefined, "", "   ", "a\u0007b", "x".repeat(201), 42]) {
      expect(href("flowEdits", { id, flowId: "abc" }, ""), String(id)).toBe("/tool");
    }
    expect(href("flowEdits", "not json", "  ")).toBe("/tool");
  });

  it("opens a round-wide prep note's flow summary", () => {
    // A round-anchored note's roundId is a Practice Rounds id, not a /debate round.
    expect(href("prepNotes", { id: "n2", roundId: "1733500000000", text: "Read the K" }, "n2")).toBe("/summaries?round=1733500000000");
    expect(href("prepNotes", { id: "n4", roundId: "  Quarters / Aff #2 " }, "n4")).toBe("/summaries?round=Quarters%20%2F%20Aff%20%232");
  });

  it("opens a prep note without a usable flow or round on the Prep stage, outlined", () => {
    const outlined = (id: string) => `/research?section=workspace&stage=prep&prepNote=${id}#panel-prep-notes`;
    // A malformed flowId never falls through to the round link.
    expect(href("prepNotes", { id: "n3", flowId: "abc", roundId: "r1" }, "123")).toBe(outlined("n3"));
    expect(href("prepNotes", { id: "n5", roundId: "   " }, "n5")).toBe(outlined("n5"));
    expect(href("prepNotes", { id: "n6", roundId: 42 }, "n6")).toBe(outlined("n6"));
    expect(href("prepNotes", { id: "n7", roundId: "a\nb" }, "n7")).toBe(outlined("n7"));
    expect(href("prepNotes", { id: "n8", roundId: "x".repeat(SUMMARY_ROUND_ID_MAX + 1) }, "n8")).toBe(outlined("n8"));
    expect(href("prepNotes", { id: " note 9/x ", text: "No anchor" }, "n9")).toBe(outlined("note%209%2Fx"));
    // Falls back to the row's client id (the collection's idField is id).
    expect(href("prepNotes", { text: "No id" }, "n10")).toBe(outlined("n10"));
    expect(href("prepNotes", "not json", "n11")).toBe(outlined("n11"));
  });

  it("opens the tool page for a prep note with no usable flow, round or note id", () => {
    for (const id of [undefined, "", "   ", "a\u0007b", "x".repeat(201), 42]) {
      expect(href("prepNotes", { id, flowId: "abc" }, ""), String(id)).toBe("/tool");
    }
    expect(href("prepNotes", "not json", "  ")).toBe("/tool");
  });

  it("opens a flow summary's card on /summaries", () => {
    expect(href("flowSummaries", { roundId: "round-1", summaries: [] }, "round-1")).toBe("/summaries?round=round-1");
    // Falls back to the row's client id (the collection's idField is roundId).
    expect(href("flowSummaries", { summaries: [] }, "Semis?x=1&y")).toBe("/summaries?round=Semis%3Fx%3D1%26y");
    expect(href("flowSummaries", { roundId: "" }, " ")).toBe("/tool");
    expect(href("flowSummaries", "not json", "r9")).toBe("/summaries?round=r9");
  });

  it("opens a saved coaching style on Settings' Coaching styles block", () => {
    expect(COACHING_STYLES_SETTINGS_HREF).toBe("/settings?category=coaching-styles");
    for (const surface of ["ai-coach-feedback", "team-coach", "practice-vs-ai", "practice-vs-ai-judge"]) {
      expect(href("coachPersonaPreferences", { id: surface, personaId: "socratic", updatedAt: 1 }, surface)).toBe(
        COACHING_STYLES_SETTINGS_HREF,
      );
    }
    // The block lists every picker, so even an unreadable record opens it.
    expect(href("coachPersonaPreferences", "not json", "")).toBe(COACHING_STYLES_SETTINGS_HREF);
    // It is the collection's own catalog entry, still filed under the hub.
    expect(findListableToolCollection("coachPersonaPreferences")?.href).toBe("/research");
  });

  it("opens a pre-round briefing's card in the Briefings tab", () => {
    expect(href("preRoundBriefings", { roundId: "r1", briefing: {} }, "r1")).toBe("/research?section=briefings&briefing=r1");
    // Falls back to the row's client id (the collection's idField is roundId).
    expect(href("preRoundBriefings", { briefing: {} }, "Semis & Finals")).toBe(
      "/research?section=briefings&briefing=Semis%20%26%20Finals",
    );
    expect(href("preRoundBriefings", "not json", "r9")).toBe("/research?section=briefings&briefing=r9");
    // A blank, overlong or control-character id opens the tool page instead.
    expect(href("preRoundBriefings", { roundId: "" }, " ")).toBe("/tool");
    expect(href("preRoundBriefings", { roundId: "x".repeat(SUMMARY_ROUND_ID_MAX + 1) }, "")).toBe("/tool");
    expect(href("preRoundBriefings", { roundId: "a\u0000b" }, "")).toBe("/tool");
  });

  it("opens a Debate Versus AI round on the Practice sidebar's Practice section", () => {
    const stage = "/practice/debates?section=practice";
    const round = { roundId: "r-12", styleKey: "publicForum", userSide: "primary", submittedSpeeches: [] };
    expect(href("aiVersusRounds", round, "r-12")).toBe(`${stage}&versusRound=r-12#panel-practice-vs-ai`);
    // Free-text ids are trimmed and encoded; the row's client id (the idField) is the fallback.
    expect(href("aiVersusRounds", { ...round, roundId: "  Semis & #2  " }, "x")).toBe(
      `${stage}&versusRound=Semis%20%26%20%232#panel-practice-vs-ai`,
    );
    expect(href("aiVersusRounds", { ...round, roundId: undefined }, "r-9")).toBe(`${stage}&versusRound=r-9#panel-practice-vs-ai`);
    expect(href("aiVersusRounds", "not json", "r-9")).toBe(`${stage}&versusRound=r-9#panel-practice-vs-ai`);
    // The catalog's own page stays the fallback for an unusable id.
    expect(href("aiVersusRounds", { ...round, roundId: "" }, " ")).toBe("/tool");
    expect(href("aiVersusRounds", { ...round, roundId: "x".repeat(SUMMARY_ROUND_ID_MAX + 1) }, "")).toBe("/tool");
    expect(href("aiVersusRounds", { ...round, roundId: "a\u0000b" }, "")).toBe("/tool");
  });

  it("opens an Argument Tree Outline on the outline page with its round outlined", () => {
    const outline = { roundId: "42", tree: [] };
    expect(href("argumentTrees", outline, "42")).toBe("/outline?outlineRound=42");
    // Free-text ids are trimmed and encoded; the row's client id (the idField) is the fallback.
    expect(href("argumentTrees", { ...outline, roundId: "  Semis & #2  " }, "x")).toBe("/outline?outlineRound=Semis%20%26%20%232");
    expect(href("argumentTrees", { ...outline, roundId: 42 }, "r-9")).toBe("/outline?outlineRound=r-9");
    expect(href("argumentTrees", "not json", "r-9")).toBe("/outline?outlineRound=r-9");
    // A blank, overlong or control-character id opens the tool page instead.
    expect(href("argumentTrees", { ...outline, roundId: "" }, " ")).toBe("/tool");
    expect(href("argumentTrees", { ...outline, roundId: "x".repeat(SUMMARY_ROUND_ID_MAX + 1) }, "")).toBe("/tool");
    expect(href("argumentTrees", { ...outline, roundId: "a\u0000b" }, "")).toBe("/tool");
  });

  it("opens a Flow-in-Speech annotation on the annotations page with it outlined", () => {
    const annotation = { id: "anno-1-abc", flowId: 3, boxPath: [0], speechId: "1AC", timestampMs: 5000, createdAt: 1 };
    expect(href("flowAnnotations", annotation, "anno-1-abc")).toBe("/annotations?annotation=anno-1-abc");
    // Ids are trimmed and encoded; the row's client id (the idField) is the fallback.
    expect(href("flowAnnotations", { ...annotation, id: "  a & #2  " }, "x")).toBe("/annotations?annotation=a%20%26%20%232");
    expect(href("flowAnnotations", { ...annotation, id: 7 }, "anno-9")).toBe("/annotations?annotation=anno-9");
    expect(href("flowAnnotations", "not json", "anno-9")).toBe("/annotations?annotation=anno-9");
    // A blank, overlong or control-character id opens the tool page instead.
    expect(href("flowAnnotations", { ...annotation, id: "" }, " ")).toBe("/tool");
    expect(href("flowAnnotations", { ...annotation, id: "x".repeat(201) }, "")).toBe("/tool");
    expect(href("flowAnnotations", { ...annotation, id: "a\u0000b" }, "")).toBe("/tool");
  });

  it("opens a Practice Round Simulator round on the practice page's Round simulator section", () => {
    const round = { roundId: "r-12", setup: {}, createdAt: 1 };
    expect(href("practiceRounds", round, "r-12")).toBe("/practice/versus-ai?simRound=r-12#round-simulator");
    // Free-text ids are trimmed and encoded; the row's client id (the idField) is the fallback.
    expect(href("practiceRounds", { ...round, roundId: "  Semis & #2  " }, "x")).toBe(
      "/practice/versus-ai?simRound=Semis%20%26%20%232#round-simulator",
    );
    expect(href("practiceRounds", { ...round, roundId: 12 }, "r-9")).toBe("/practice/versus-ai?simRound=r-9#round-simulator");
    expect(href("practiceRounds", "not json", "r-9")).toBe("/practice/versus-ai?simRound=r-9#round-simulator");
    // A blank, overlong or control-character id opens the tool page instead.
    expect(href("practiceRounds", { ...round, roundId: "" }, " ")).toBe("/tool");
    expect(href("practiceRounds", { ...round, roundId: "x".repeat(SUMMARY_ROUND_ID_MAX + 1) }, "")).toBe("/tool");
    expect(href("practiceRounds", { ...round, roundId: "a\u0000b" }, "")).toBe("/tool");
  });

  it("opens a speech document link's document", () => {
    expect(href("speechDocLinks", { docId: 314, title: "1AC", linkedAt: 1 }, "314")).toBe("/reason-editor?doc=314");
    expect(href("speechDocLinks", { docId: 0, title: "x" }, "0")).toBe("/tool");
    expect(href("speechDocLinks", { title: "x" }, "314")).toBe("/tool");
  });

  it("opens a judge award on its debater's leaderboard page at that award", () => {
    const award = { id: "ja-1", debaterId: "alice", judgeName: "Jane Doe", tournament: "Glenbrooks", kind: "best_speaker", awardedAt: 1 };
    expect(href("judgeAwards", award, "ja-1")).toBe("/coaching/leaderboard/alice?award=ja-1");
    // Typed-in names are trimmed and encoded into the one path segment.
    expect(href("judgeAwards", { ...award, debaterId: "  Sam O'Neil / Jr?#x  " }, "ja-1")).toBe(
      "/coaching/leaderboard/Sam%20O'Neil%20%2F%20Jr%3F%23x?award=ja-1",
    );
    // The record's own id wins; the row's client id (the award id the store keys by) is the fallback.
    expect(href("judgeAwards", { ...award, id: "ja 2&x" }, "ja-1")).toBe("/coaching/leaderboard/alice?award=ja%202%26x");
    expect(href("judgeAwards", { ...award, id: undefined }, " ja-3 ")).toBe("/coaching/leaderboard/alice?award=ja-3");
    // No usable award id still opens the debater's page.
    expect(href("judgeAwards", { ...award, id: 7 }, " ")).toBe("/coaching/leaderboard/alice");
    expect(href("judgeAwards", { ...award, id: "a\u0000b" }, "")).toBe("/coaching/leaderboard/alice");
    expect(href("judgeAwards", { ...award, id: "x".repeat(PLAYLIST_ID_MAX + 1) }, "")).toBe("/coaching/leaderboard/alice");
    // The row's client id is the award id, never the debater, so it is not a fallback.
    expect(href("judgeAwards", { ...award, debaterId: undefined }, "alice")).toBe("/tool");
    expect(href("judgeAwards", { ...award, debaterId: " " }, "ja-1")).toBe("/tool");
    expect(href("judgeAwards", { ...award, debaterId: 42 }, "ja-1")).toBe("/tool");
    expect(href("judgeAwards", { ...award, debaterId: "x".repeat(PLAYLIST_ID_MAX + 1) }, "ja-1")).toBe("/tool");
    expect(href("judgeAwards", { ...award, debaterId: "a\u0000b" }, "ja-1")).toBe("/tool");
    expect(href("judgeAwards", "not json", "ja-1")).toBe("/tool");
  });

  it("opens a Favorite Reference on the References tab with it outlined", () => {
    const favorite = { id: "ref-abc123", citation: "Smith 2024", savedAt: 1 };
    const linked = "/research?section=references&reference=ref-abc123#panel-favorite-references";
    expect(href("docsFavoriteReferences", favorite, "ref-abc123")).toBe(linked);
    // The record's own id wins; the row's client id is the fallback.
    expect(href("docsFavoriteReferences", { ...favorite, id: undefined }, " ref-abc123 ")).toBe(linked);
    expect(href("docsFavoriteReferences", { ...favorite, id: "ref-zzz" }, "ref-abc123")).toBe(
      "/research?section=references&reference=ref-zzz#panel-favorite-references",
    );
    // Anything that isn't a favorite id opens the tool page.
    expect(href("docsFavoriteReferences", { ...favorite, id: "../settings" }, "")).toBe("/tool");
    expect(href("docsFavoriteReferences", { ...favorite, id: 7 }, "ref-?x")).toBe("/tool");
    expect(href("docsFavoriteReferences", "not json", "")).toBe("/tool");
  });

  it("opens an opponent team profile on the Opponents tab with its roster row outlined", () => {
    const profile = { teamId: "Westlake AB", roundsRecorded: 8, record: { wins: 5, losses: 3 } };
    expect(href("opponentTeamProfiles", profile, "Westlake AB")).toBe("/research?section=opponents&opponent=Westlake%20AB");
    // The record's own team id (trimmed) wins; the row's client id is the fallback.
    expect(href("opponentTeamProfiles", { ...profile, teamId: " Lex & CD/1 " }, "Westlake AB")).toBe(
      "/research?section=opponents&opponent=Lex%20%26%20CD%2F1",
    );
    expect(href("opponentTeamProfiles", { ...profile, teamId: undefined }, " Westlake AB ")).toBe(
      "/research?section=opponents&opponent=Westlake%20AB",
    );
    expect(href("opponentTeamProfiles", "not json", "t-1")).toBe("/research?section=opponents&opponent=t-1");
    // No usable team id anywhere → the tool page.
    for (const teamId of [undefined, 42, "  ", "a\u0000b", "x".repeat(201)]) {
      expect(href("opponentTeamProfiles", { ...profile, teamId }, ""), String(teamId)).toBe("/tool");
    }
    expect(href("opponentTeamProfiles", { ...profile, teamId: "x".repeat(200) }, "")).toBe(
      `/research?section=opponents&opponent=${"x".repeat(200)}`,
    );
  });

  it("opens a judge profile on the Judges tab with its roster row outlined", () => {
    const profile = { judgeId: "Jane Smith", roundsJudged: 4 };
    expect(href("judgeProfiles", profile, "Jane Smith")).toBe("/research?section=judges&judge=Jane%20Smith");
    // The record's own judge id (trimmed) wins; the row's client id is the fallback.
    expect(href("judgeProfiles", { ...profile, judgeId: " O'Neil & Co/2 " }, "Jane Smith")).toBe(
      "/research?section=judges&judge=O'Neil%20%26%20Co%2F2",
    );
    expect(href("judgeProfiles", { ...profile, judgeId: undefined }, " Jane Smith ")).toBe(
      "/research?section=judges&judge=Jane%20Smith",
    );
    expect(href("judgeProfiles", "not json", "j-1")).toBe("/research?section=judges&judge=j-1");
    // No usable judge id anywhere → the tool page.
    for (const judgeId of [undefined, 42, "  ", "a\u0000b", "x".repeat(201)]) {
      expect(href("judgeProfiles", { ...profile, judgeId }, ""), String(judgeId)).toBe("/tool");
    }
    expect(href("judgeProfiles", { ...profile, judgeId: "x".repeat(200) }, "")).toBe(
      `/research?section=judges&judge=${"x".repeat(200)}`,
    );
  });

  it("opens a logged judged round on the Judges tab with that round outlined", () => {
    const round = { id: "r-1", judgeId: "Jane Smith", tournamentName: "Glenbrooks" };
    expect(href("judgeRoundRecords", round, "r-1")).toBe("/research?section=judges&judgeRound=r-1");
    // The record's own id (trimmed) wins over the row's client id; the client id is the fallback.
    expect(href("judgeRoundRecords", { ...round, id: " a&b/c " }, "r-1")).toBe("/research?section=judges&judgeRound=a%26b%2Fc");
    expect(href("judgeRoundRecords", { ...round, id: undefined }, " r-2 ")).toBe("/research?section=judges&judgeRound=r-2");
    expect(href("judgeRoundRecords", "not json", "r-3")).toBe("/research?section=judges&judgeRound=r-3");
    for (const id of [undefined, 42, "  ", "a\u0000b", "x".repeat(201)]) {
      expect(href("judgeRoundRecords", { ...round, id }, ""), String(id)).toBe("/tool");
    }
  });

  it("opens a vulnerability report on AI Response-Outcome Charts with that round's chart outlined", () => {
    const report = { roundId: "Quarters", vulnerabilities: [], generatedAt: "2026-12-19T00:00:00.000Z" };
    // Same link the outcome charts page builds, so the panel's ?outcomeRound= deep link outlines it.
    expect(href("vulnerabilityReports", report, "Quarters")).toBe(buildOutcomeChartOpenHref("Quarters"));
    expect(href("vulnerabilityReports", report, "Quarters")).toBe("/coaching/outcomes?outcomeRound=Quarters");
    // Free-text round ids are trimmed and encoded; the row's client id is the fallback.
    expect(href("vulnerabilityReports", { ...report, roundId: " Semis & Finals/2 " }, "x")).toBe(
      "/coaching/outcomes?outcomeRound=Semis%20%26%20Finals%2F2",
    );
    expect(href("vulnerabilityReports", { ...report, roundId: undefined }, " r-2 ")).toBe("/coaching/outcomes?outcomeRound=r-2");
    expect(href("vulnerabilityReports", "not json", "r-3")).toBe("/coaching/outcomes?outcomeRound=r-3");
    // No usable round id anywhere → the tool page.
    for (const roundId of [undefined, 42, "  ", "a\u0000b", "x".repeat(201)]) {
      expect(href("vulnerabilityReports", { ...report, roundId }, ""), String(roundId)).toBe("/tool");
    }
    expect(href("vulnerabilityReports", { ...report, roundId: "x".repeat(200) }, "")).toBe(buildOutcomeChartOpenHref("x".repeat(200)));
  });

  it("opens a saved judge paradigm on AI Judge Decision with its round filled in", () => {
    const selection = { roundId: "Quarters", paradigm: { id: "tab", name: "Tabula Rasa" } };
    // Same link the paradigm's own "Get AI judge decision →" builds, so the panel's ?roundId= fills the round.
    expect(href("judgeParadigmSelections", selection, "Quarters")).toBe(buildJudgeDecisionDeepLink("Quarters"));
    expect(href("judgeParadigmSelections", selection, "Quarters")).toBe("/practice/judge-decision?roundId=Quarters");
    // Free-text round ids are trimmed and encoded; the row's client id is the fallback.
    expect(href("judgeParadigmSelections", { ...selection, roundId: " Semis & Finals/2 " }, "x")).toBe(
      "/practice/judge-decision?roundId=Semis%20%26%20Finals%2F2",
    );
    expect(href("judgeParadigmSelections", { ...selection, roundId: undefined }, " r-2 ")).toBe("/practice/judge-decision?roundId=r-2");
    expect(href("judgeParadigmSelections", "not json", "r-3")).toBe("/practice/judge-decision?roundId=r-3");
    // No usable round id anywhere → the tool page.
    for (const roundId of [undefined, 42, "  ", "a\u0000b", "x".repeat(201)]) {
      expect(href("judgeParadigmSelections", { ...selection, roundId }, ""), String(roundId)).toBe("/tool");
    }
    expect(href("judgeParadigmSelections", { ...selection, roundId: "x".repeat(200) }, "")).toBe(buildJudgeDecisionDeepLink("x".repeat(200)));
  });

  it("opens a Pasted-speech verdict outlined under AI Judge Decision's Saved verdicts", () => {
    const verdict = { id: "speech-judge-1-ab", speeches: [], decision: "Aff wins.", judgeName: "Standard Judge", judgedAt: 1 };
    expect(href("speechJudgeDecisions", verdict, "speech-judge-1-ab")).toBe(buildSpeechJudgeVerdictOpenHref("speech-judge-1-ab"));
    expect(href("speechJudgeDecisions", verdict, "speech-judge-1-ab")).toBe("/practice/judge-decision?verdict=speech-judge-1-ab");
    // Ids are trimmed and encoded; the row's client id is the fallback.
    expect(href("speechJudgeDecisions", { ...verdict, id: " a&b c " }, "x")).toBe("/practice/judge-decision?verdict=a%26b%20c");
    expect(href("speechJudgeDecisions", { ...verdict, id: undefined }, " v-2 ")).toBe("/practice/judge-decision?verdict=v-2");
    expect(href("speechJudgeDecisions", "not json", "v-3")).toBe("/practice/judge-decision?verdict=v-3");
    // No usable id anywhere → the tool page.
    for (const id of [undefined, 42, "  ", "a\u0000b", "x".repeat(201)]) {
      expect(href("speechJudgeDecisions", { ...verdict, id }, ""), String(id)).toBe("/tool");
    }
    expect(href("speechJudgeDecisions", { ...verdict, id: "x".repeat(200) }, "")).toBe(buildSpeechJudgeVerdictOpenHref("x".repeat(200)));
  });

  it("opens a Team Calendar entry on Teamwork's Calendar tab, outlined", () => {
    const entry = { id: "cal-1", groupId: "g1", kind: "task", title: "Cut cards", date: "2026-12-21", assigneeIds: [], completedBy: [], createdAt: 1 };
    expect(href("teamCalendarItems", entry, "cal-1")).toBe(buildTeamCalendarItemOpenHref("cal-1"));
    expect(href("teamCalendarItems", entry, "cal-1")).toBe("/research?section=calendar&calendarItem=cal-1");
    // Ids are trimmed and encoded; the row's client id is the fallback.
    expect(href("teamCalendarItems", { ...entry, id: " a&b c " }, "x")).toBe("/research?section=calendar&calendarItem=a%26b%20c");
    expect(href("teamCalendarItems", { ...entry, id: undefined }, " cal-2 ")).toBe("/research?section=calendar&calendarItem=cal-2");
    expect(href("teamCalendarItems", "not json", "cal-3")).toBe("/research?section=calendar&calendarItem=cal-3");
    // No usable id anywhere → the tool page.
    for (const id of [undefined, 42, "  ", "a\u0000b", "x".repeat(201)]) {
      expect(href("teamCalendarItems", { ...entry, id }, ""), String(id)).toBe("/tool");
    }
    expect(href("teamCalendarItems", { ...entry, id: "x".repeat(200) }, "")).toBe(buildTeamCalendarItemOpenHref("x".repeat(200)));
  });

  it("declares the vulnerability-report Manage link once", () => {
    // Merging #3165 re-added the import and handler master already had; tsc
    // and the RSC build both refuse a duplicate identifier / object key.
    const source = readFileSync(fileURLToPath(new URL("../saved-tool-record-items.ts", import.meta.url)), "utf8");
    expect(source.match(/import \{ buildOutcomeChartOpenHref \}/g)).toHaveLength(1);
    const linked = source.slice(source.indexOf("export const LINKED_RECORD_COLLECTIONS"));
    expect(linked.match(/^\s+vulnerabilityReports:/gm)).toHaveLength(1);
  });

  it("opens a scouted opponent round on the Opponents tab with that round outlined", () => {
    const round = { id: "o-1", teamId: "Westlake AB", tournamentName: "Glenbrooks" };
    expect(href("opponentRoundRecords", round, "o-1")).toBe("/research?section=opponents&opponentRound=o-1");
    // The record's own id (trimmed) wins over the row's client id; the client id is the fallback.
    expect(href("opponentRoundRecords", { ...round, id: " a&b/c " }, "o-1")).toBe("/research?section=opponents&opponentRound=a%26b%2Fc");
    expect(href("opponentRoundRecords", { ...round, id: undefined }, " o-2 ")).toBe("/research?section=opponents&opponentRound=o-2");
    expect(href("opponentRoundRecords", "not json", "o-3")).toBe("/research?section=opponents&opponentRound=o-3");
    for (const id of [undefined, 42, "  ", "a\u0000b", "x".repeat(201)]) {
      expect(href("opponentRoundRecords", { ...round, id }, ""), String(id)).toBe("/tool");
    }
  });

  it("opens one of the user's own logged rounds in Debater Stats with that round outlined", () => {
    const base = "/research?section=workspace&stage=prep&ownRound=";
    const round = { id: "round-log-1-abc", tournamentName: "Glenbrooks" };
    expect(href("ownRoundHistory", round, "round-log-1-abc")).toBe(`${base}round-log-1-abc#panel-debater-stats`);
    // The record's own id (trimmed) wins over the row's client id; the client id is the fallback.
    expect(href("ownRoundHistory", { ...round, id: " a&b/c " }, "h-1")).toBe(`${base}a%26b%2Fc#panel-debater-stats`);
    expect(href("ownRoundHistory", { ...round, id: undefined }, " h-2 ")).toBe(`${base}h-2#panel-debater-stats`);
    expect(href("ownRoundHistory", "not json", "h-3")).toBe(`${base}h-3#panel-debater-stats`);
    for (const id of [undefined, 42, "  ", "a\u0000b", "x".repeat(201)]) {
      expect(href("ownRoundHistory", { ...round, id }, ""), String(id)).toBe("/tool");
    }
  });

  it("opens the tool page for every other collection", () => {
    expect(href("evidenceLibraryEntries", { id: "r1", judgeId: "j1", videoId: VIDEO, pageKey: "/x", roundId: 5, flowId: 6, docId: 7 }, "r1")).toBe("/tool");
    // Inherited object keys never count as a linked collection.
    expect(href("constructor", { roundId: 5 }, "5")).toBe("/tool");
    expect(href("__proto__", { roundId: 5 }, "5")).toBe("/tool");
  });

  it("links every collection it names to a real catalog entry", () => {
    for (const collection of Object.keys(LINKED_RECORD_COLLECTIONS)) expect(findListableToolCollection(collection)).toBeDefined();
  });

  it("declares each linked collection and the outcome-chart import once", async () => {
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const source = readFileSync(fileURLToPath(new URL("../saved-tool-record-items.ts", import.meta.url)), "utf8");
    // Object.keys keeps the last duplicate, so href tests stay green if a merge
    // copies only the handler. The duplicated import also fails typecheck and
    // the RSC build, which is how master Tests and Build failed.
    const linkedStart = source.indexOf("export const LINKED_RECORD_COLLECTIONS");
    expect(linkedStart).toBeGreaterThan(-1);
    const keys = [...source.slice(linkedStart).matchAll(/^  ([A-Za-z][A-Za-z0-9]*):/gm)].map((match) => match[1]);
    expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([]);
    expect(source.match(/import \{ buildOutcomeChartOpenHref \}/g)).toHaveLength(1);
  });
});

describe("findListableToolCollection", () => {
  it("lists catalog collections but not watch history or unknown keys", () => {
    expect(findListableToolCollection("pinnedDebates")?.href).toBe("/debate");
    expect(UNLISTED_TOOL_COLLECTIONS.has("debateVideoWatchHistory")).toBe(true);
    expect(findListableToolCollection("debateVideoWatchHistory")).toBeUndefined();
    expect(findListableToolCollection("nope")).toBeUndefined();
  });
});

describe("listOwnToolRecordItemsPage", () => {
  async function seeded() {
    const db = await freshDb();
    await db.insert(savedToolRecords).values([
      { userId: "a", collection: "judgeRoundRecords", clientId: "j1", data: JSON.stringify({ id: "j1", judgeId: "Judge Lee" }), updatedAt: new Date("2026-11-01") },
      { userId: "a", collection: "judgeRoundRecords", clientId: "j2", data: JSON.stringify({ id: "j2", judgeId: "Judge Kim" }), updatedAt: new Date("2026-11-03") },
      { userId: "a", collection: "judgeRoundRecords", clientId: "j3", data: JSON.stringify({ id: "j3" }), updatedAt: new Date("2026-11-02") },
      { userId: "a", collection: "pinnedDebates", clientId: "r1", data: JSON.stringify({ roundId: "r1" }) },
      { userId: "b", collection: "judgeRoundRecords", clientId: "j9", data: JSON.stringify({ id: "j9", judgeId: "Theirs" }) },
    ]);
    return db;
  }

  it("lists only the caller's records in that collection, newest first, linked to each round", async () => {
    const db = await seeded();
    const page = await listOwnToolRecordItemsPage(db, "a", "judgeRoundRecords");
    expect(page).toMatchObject({ hasMore: false, deletable: false });
    expect(page!.items.map((item) => [item.title, item.href])).toEqual([
      ["Judge Kim", "/research?section=judges&judgeRound=j2"],
      ["Judge round records · j3", "/research?section=judges&judgeRound=j3"],
      ["Judge Lee", "/research?section=judges&judgeRound=j1"],
    ]);
    expect(JSON.stringify(page)).not.toContain("Theirs");
  });

  it("pages with limit and offset", async () => {
    const db = await seeded();
    const first = await listOwnToolRecordItemsPage(db, "a", "judgeRoundRecords", 2, 0);
    expect(first!.items.map((item) => item.title)).toEqual(["Judge Kim", "Judge round records · j3"]);
    expect(first!.hasMore).toBe(true);
    const second = await listOwnToolRecordItemsPage(db, "a", "judgeRoundRecords", 2, 2);
    expect(second!.items.map((item) => item.title)).toEqual(["Judge Lee"]);
    expect(second!.hasMore).toBe(false);
  });

  it("filters by title, case-insensitively", async () => {
    const db = await seeded();
    const page = await listOwnToolRecordItemsPage(db, "a", "judgeRoundRecords", 25, 0, "  LEE ");
    expect(page!.items.map((item) => item.title)).toEqual(["Judge Lee"]);
    expect((await listOwnToolRecordItemsPage(db, "a", "judgeRoundRecords", 25, 0, "zzz"))!.items).toEqual([]);
  });

  it("links a record to its own page where it has one", async () => {
    const db = await freshDb();
    await db.insert(savedToolRecords).values([
      { userId: "a", collection: "debateVideosFavorites", clientId: "dQw4w9WgXcQ", data: JSON.stringify({ videoId: "dQw4w9WgXcQ" }), updatedAt: new Date("2026-11-02") },
      { userId: "a", collection: "debateVideosFavorites", clientId: "bad", data: JSON.stringify({ videoId: "bad" }), updatedAt: new Date("2026-11-01") },
    ]);
    const page = await listOwnToolRecordItemsPage(db, "a", "debateVideosFavorites");
    expect(page!.items.map((item) => item.href)).toEqual(["/videos/watch/dQw4w9WgXcQ", "/videos"]);
  });

  it("titles rows with their collection's own builder", async () => {
    const db = await freshDb();
    await db.insert(savedToolRecords).values([
      { userId: "a", collection: "spellcheckDictionary", clientId: "w1", data: JSON.stringify({ id: "w1", word: "solvency" }), updatedAt: new Date("2026-11-02") },
      { userId: "a", collection: "spellcheckDictionary", clientId: "w2", data: JSON.stringify({ id: "w2" }), updatedAt: new Date("2026-11-01") },
    ]);
    const page = await listOwnToolRecordItemsPage(db, "a", "spellcheckDictionary");
    expect(page!.items.map((item) => item.title)).toEqual(["solvency", "Personal Dictionary · w2"]);
    const searched = await listOwnToolRecordItemsPage(db, "a", "spellcheckDictionary", 25, 0, "SOLV");
    expect(searched!.items.map((item) => item.title)).toEqual(["solvency"]);
  });

  it("titles video favorites and hidden videos by the video's title", async () => {
    const db = await freshDb();
    const KNOWN = "dQw4w9WgXcQ";
    const OTHER = "aaaaaaaaaaa";
    const MISSING = "zzzzzzzzzzz";
    await db.insert(videos).values([
      { videoId: KNOWN, source: "round", title: "  2024 TOC   Finals <b>PF</b> " },
      { videoId: OTHER, source: "lecture", title: "Theory lecture" },
    ]);
    await db.insert(savedToolRecords).values([
      { userId: "a", collection: "debateVideosFavorites", clientId: KNOWN, data: JSON.stringify({ videoId: KNOWN, savedAt: "x" }), updatedAt: new Date("2026-11-03") },
      { userId: "a", collection: "debateVideosFavorites", clientId: MISSING, data: JSON.stringify({ videoId: MISSING }), updatedAt: new Date("2026-11-02") },
      { userId: "a", collection: "debateVideosFavorites", clientId: OTHER, data: "not json", updatedAt: new Date("2026-11-01") },
      { userId: "a", collection: "debateVideosHidden", clientId: OTHER, data: JSON.stringify({ videoId: OTHER, hiddenAt: "x" }) },
    ]);
    const lookup = createVideoTitleLookup(db);
    const page = await listOwnToolRecordItemsPage(db, "a", "debateVideosFavorites", 25, 0, "", lookup);
    expect(page!.items.map((item) => [item.title, item.href])).toEqual([
      ["2024 TOC Finals PF", `/videos/watch/${KNOWN}`],
      [`Video Favorites · ${MISSING}`, `/videos/watch/${MISSING}`],
      ["Theory lecture", `/videos/watch/${OTHER}`],
    ]);
    const hidden = await listOwnToolRecordItemsPage(db, "a", "debateVideosHidden", 25, 0, "", lookup);
    expect(hidden!.items.map((item) => item.title)).toEqual(["Theory lecture"]);
    const searched = await listOwnToolRecordItemsPage(db, "a", "debateVideosFavorites", 25, 0, "toc final", lookup);
    expect(searched!.items.map((item) => item.title)).toEqual(["2024 TOC Finals PF"]);
    const untitled = await listOwnToolRecordItemsPage(db, "a", "debateVideosFavorites");
    expect(untitled!.items[0].title).toBe(`Video Favorites · ${KNOWN}`);
  });

  it("only asks for video titles in the favourite and hidden collections, once per page", async () => {
    const db = await freshDb();
    await db.insert(savedToolRecords).values([
      { userId: "a", collection: "debateVideoReports", clientId: "r1", data: JSON.stringify({ id: "r1", videoId: "dQw4w9WgXcQ", title: "Report" }) },
      { userId: "a", collection: "debateVideosHidden", clientId: "bad id", data: JSON.stringify({ videoId: "bad id" }) },
      { userId: "a", collection: "debateVideosHidden", clientId: "dQw4w9WgXcQ", data: JSON.stringify({ videoId: "dQw4w9WgXcQ" }) },
    ]);
    const calls: string[][] = [];
    const lookup = async (ids: readonly string[]) => {
      calls.push([...ids]);
      return new Map([["dQw4w9WgXcQ", "Found"]]);
    };
    const reports = await listOwnToolRecordItemsPage(db, "a", "debateVideoReports", 25, 0, "", lookup);
    expect(reports!.items.map((item) => item.title)).toEqual(["Report"]);
    expect(calls).toEqual([]);
    const hidden = await listOwnToolRecordItemsPage(db, "a", "debateVideosHidden", 25, 0, "", lookup);
    expect(hidden!.items.map((item) => item.title).sort()).toEqual(["Found", "Hidden Videos · bad id"]);
    expect(calls).toEqual([["dQw4w9WgXcQ"]]);
    expect([...VIDEO_TITLED_COLLECTIONS].every((key) => VIDEO_RECORD_COLLECTIONS.has(key))).toBe(true);
  });

  it("returns null for an unknown or unlisted collection", async () => {
    const db = await seeded();
    expect(await listOwnToolRecordItemsPage(db, "a", "nope")).toBeNull();
    expect(await listOwnToolRecordItemsPage(db, "a", "debateVideoWatchHistory")).toBeNull();
  });
});

describe("exportOwnToolRecordItem", () => {
  it("downloads one of the caller's records in Export all's tool-data shape", async () => {
    const db = await freshDb();
    const [mine] = await db
      .insert(savedToolRecords)
      .values({ userId: "a", collection: "judgeProfiles", clientId: "j1", data: JSON.stringify({ judgeId: "j1", name: "Judge Lee" }) })
      .returning({ id: savedToolRecords.id });
    const file = await exportOwnToolRecordItem(db, "a", "judgeProfiles", mine.id, NOW);
    expect(file!.filename).toBe(`toolRecords-judgeprofiles-${mine.id}.json`);
    expect(JSON.parse(file!.body)).toEqual({
      exportedAt: NOW.toISOString(),
      toolRecords: { judgeProfiles: [{ judgeId: "j1", name: "Judge Lee" }] },
      toolRecordsTruncated: false,
    });
  });

  it("returns null for another user's record, another collection's id, or an unlisted collection", async () => {
    const db = await freshDb();
    const [theirs] = await db
      .insert(savedToolRecords)
      .values({ userId: "b", collection: "judgeProfiles", clientId: "j9", data: "{}" })
      .returning({ id: savedToolRecords.id });
    const [pin] = await db
      .insert(savedToolRecords)
      .values({ userId: "a", collection: "pinnedDebates", clientId: "r1", data: JSON.stringify({ roundId: "r1" }) })
      .returning({ id: savedToolRecords.id });
    expect(await exportOwnToolRecordItem(db, "a", "judgeProfiles", theirs.id)).toBeNull();
    expect(await exportOwnToolRecordItem(db, "a", "judgeProfiles", pin.id)).toBeNull();
    expect(await exportOwnToolRecordItem(db, "a", "debateVideoWatchHistory", pin.id)).toBeNull();
  });

  it("round-trips: Export one record → delete it → Restore brings it back", async () => {
    const db = await freshDb();
    const [mine] = await db
      .insert(savedToolRecords)
      .values({ userId: "a", collection: "judgeProfiles", clientId: "j1", data: JSON.stringify({ judgeId: "j1", name: "Judge Lee" }) })
      .returning({ id: savedToolRecords.id });
    const file = await exportOwnToolRecordItem(db, "a", "judgeProfiles", mine.id, NOW);
    await db.delete(savedToolRecords).where(eq(savedToolRecords.id, mine.id));

    const parsed = parseRestoreFile(JSON.parse(file!.body));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const report = await restoreOwnSavedData(db, "a", parsed.entries, { now: NOW, toolRecords: parsed.toolRecords, moreSavedWork: parsed.moreSavedWork });
    expect(report.restoredToolRecords).toBe(1);
    const rows = await db
      .select({ clientId: savedToolRecords.clientId, data: savedToolRecords.data })
      .from(savedToolRecords)
      .where(and(eq(savedToolRecords.userId, "a"), eq(savedToolRecords.collection, "judgeProfiles")));
    expect(rows).toHaveLength(1);
    expect(rows[0].clientId).toBe("j1");
    expect(JSON.parse(rows[0].data)).toMatchObject({ name: "Judge Lee" });
  });
});

describe("createVideoTitleLookup", () => {
  it("answers titles for well-formed ids the library holds, de-duplicated and whitespace-collapsed", async () => {
    const db = await freshDb();
    await db.insert(videos).values([
      { videoId: "dQw4w9WgXcQ", source: "round", title: " A   round " },
      { videoId: "bbbbbbbbbbb", source: "round", title: "   " },
    ]);
    const titles = await createVideoTitleLookup(db)(["dQw4w9WgXcQ", "dQw4w9WgXcQ", "bbbbbbbbbbb", "nope", "ccccccccccc"]);
    expect([...titles]).toEqual([["dQw4w9WgXcQ", "A round"]]);
    expect((await createVideoTitleLookup(db)([])).size).toBe(0);
  });

  it("handles more ids than D1 allows parameters in one statement", async () => {
    const db = await freshDb();
    const ids = Array.from({ length: 250 }, (_, i) => `v${String(i).padStart(10, "0")}`);
    await db.insert(videos).values(ids.map((videoId) => ({ videoId, source: "round", title: `T ${videoId}` })));
    const titles = await createVideoTitleLookup(db)(ids);
    expect(titles.size).toBe(250);
    expect(titles.get(ids[249])).toBe(`T ${ids[249]}`);
  });

  it("answers an empty map when the read fails", async () => {
    const broken = { select: () => { throw new Error("no such table: videos"); } } as unknown as Parameters<typeof createVideoTitleLookup>[0];
    expect((await createVideoTitleLookup(broken)(["dQw4w9WgXcQ"])).size).toBe(0);
  });
});
