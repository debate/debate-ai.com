/** @fileoverview Settings → More saved work → Manage: per-row titles, owner-scoped pages and one-row export, against in-memory SQLite. */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { savedCoachMaterials, savedCounselPanelAssessments, savedCustomOpponentPersonas, savedDailyBestCardComments, savedLearnCards, savedLearnDecks, savedQuickCards, savedRoundPairings, savedSprintSessions, savedStrategyRecommendations, user } from "../../database/schema";
import { SAVED_SQL_TOOLS } from "../saved-data";
import { SQL_TOOL_TITLE_MAX, exportOwnSqlToolItem, findSqlTool, listOwnSqlToolItemsPage, sqlToolItemHref, sqlToolItemLinkId, sqlToolItemTitle } from "../saved-sql-tool-items";
import { buildRoundPairingOpenHref } from "@debate-ai/round/src/state/savedRoundPairings";
import { buildStrategyRecommendationOpenHref } from "@debate-ai/round/src/state/savedStrategyRecommendations";
import { buildCoachMaterialOpenHref } from "@debate-ai/speech-writer/src/state/savedCoachMaterials";
import { buildOutcomeChartOpenHref } from "@debate-ai/practice-rounds/src/state/savedCounselPanelAssessments";
import { buildDailyBestCardCommentOpenHref } from "@debate-ai/community/src/state/dailyBestCardComments";
import { buildOpponentPersonaOpenHref } from "@debate-ai/practice-rounds/src/state/customOpponentPersonaLibrary";
import { buildSprintSessionOpenHref } from "@debate-ai/team-collaboration/src/state/sprintSessions";
import { buildQuickCardOpenHref } from "@debate-ai/editor/quick-card-link";
import { buildFlashcardDeckOpenHref } from "@debate-ai/editor/flashcard-deck-link";
import { buildFlashcardOpenHref } from "@debate-ai/editor/flashcard-link";
import { buildTournamentResultOpenHref } from "@debate-ai/rankings/leaderboard";

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b")]);
  return db;
}

const NOW = new Date("2026-11-28T12:00:00.000Z");

describe("sqlToolItemTitle", () => {
  it("reads the name each tool shows from its stored record", () => {
    const cases: Array<[string, unknown, Record<string, string>, string]> = [
      ["roundPairings", { tournamentName: "Glenbrooks", roundLabel: "Round 3", opponentLabel: "Lex AB" }, {}, "Glenbrooks · Round 3 · vs Lex AB"],
      ["strategyRecommendations", { recommendation: { recommendedCase: { name: "Econ DA" } } }, { matchupId: "m-1" }, "Run Econ DA · m-1"],
      ["counselPanelAssessments", { result: {} }, { roundId: "12" }, "Outcome chart · Round 12"],
      ["customOpponentPersonas", { name: "Coach Amy's K bot" }, {}, "Coach Amy's K bot"],
      ["coachMaterials", { title: "Aff blocks", topic: "Tariffs" }, {}, "Aff blocks"],
      ["sprintSessions", { title: "Neg prep" }, { topic: "Tariffs" }, "Neg prep · Tariffs"],
      ["quickCards", { name: "Heg good" }, {}, "Heg good"],
      ["learnDecks", { name: "Econ terms" }, {}, "Econ terms"],
      ["learnCards", { front: "<p>What is <b>fiat</b>?</p>" }, {}, "What is fiat ?"],
      ["dailyBestCardComments", { text: "Great  warrant." }, { dayKey: "2026-11-27" }, "2026-11-27 · Great warrant."],
      ["tournamentResults", { teamId: "Lex AB", tournamentName: "Glenbrooks", date: "2026-11-21" }, {}, "Lex AB · Glenbrooks · 2026-11-21"],
    ];
    for (const [key, data, meta, title] of cases) expect(sqlToolItemTitle(key, JSON.stringify(data), { clientId: "c1", ...meta })).toBe(title);
  });

  it("falls back to the singular label and the row's own id for blank or malformed data", () => {
    expect(sqlToolItemTitle("quickCards", "not json", { clientId: "q-12" })).toBe("Quick card q-12");
    expect(sqlToolItemTitle("strategyRecommendations", "{}", { clientId: "s1" })).toBe("Strategy s1");
    expect(sqlToolItemTitle("roundPairings", "[]", { clientId: "" })).toBe("Briefing");
    expect(sqlToolItemTitle("learnCards", JSON.stringify({ front: "  " }), { clientId: "f1" })).toBe("Flashcard f1");
    expect(sqlToolItemTitle("tournamentResults", JSON.stringify({ teamId: "Lex AB" }), { clientId: "t1" })).toBe("Tournament result t1");
  });

  it("clips long titles", () => {
    const title = sqlToolItemTitle("quickCards", JSON.stringify({ name: "x".repeat(300) }), { clientId: "q" });
    expect(title).toHaveLength(SQL_TOOL_TITLE_MAX);
    expect(title.endsWith("…")).toBe(true);
  });

  it("titles every More saved work table", () => {
    for (const tool of SAVED_SQL_TOOLS) expect(findSqlTool(tool.key)).toBe(tool);
    expect(findSqlTool("docs")).toBeUndefined();
  });
});

describe("sqlToolItemHref", () => {
  it("links a briefing to its own pairing, like the pairing schedule's buildRoundPairingOpenHref", () => {
    const tool = findSqlTool("roundPairings")!;
    for (const id of ["3", "Quarters & Semis", "r/1?x=#"]) expect(sqlToolItemHref("roundPairings", tool.href, id)).toBe(buildRoundPairingOpenHref(id));
    expect(sqlToolItemHref("roundPairings", tool.href, "3")).toBe("/research?section=briefings&pairing=3");
  });

  it("links a strategy to its own recommendation, like the strategy panel's buildStrategyRecommendationOpenHref", () => {
    const tool = findSqlTool("strategyRecommendations")!;
    for (const id of ["rec-1", "id with spaces & symbols", "r/1?x=#"]) expect(sqlToolItemHref("strategyRecommendations", tool.href, id)).toBe(buildStrategyRecommendationOpenHref(id));
    expect(sqlToolItemHref("strategyRecommendations", tool.href, "rec-1")).toBe("/research?section=strategy&strategy=rec-1");
  });

  it("links a coach material to its own material, like the Coaching page's buildCoachMaterialOpenHref", () => {
    const tool = findSqlTool("coachMaterials")!;
    for (const id of ["lecture_transcript-1", "id with spaces & symbols", "m/1?x=#"]) expect(sqlToolItemHref("coachMaterials", tool.href, id)).toBe(buildCoachMaterialOpenHref(id));
    expect(sqlToolItemHref("coachMaterials", tool.href, "m-1")).toBe("/research?section=materials&material=m-1");
  });

  it("links an outcome chart to its round, like the outcome charts page's buildOutcomeChartOpenHref", () => {
    const tool = findSqlTool("counselPanelAssessments")!;
    for (const id of ["7", "Quarters & Semis", "r/1?x=#"]) expect(sqlToolItemHref("counselPanelAssessments", tool.href, id)).toBe(buildOutcomeChartOpenHref(id));
    expect(sqlToolItemHref("counselPanelAssessments", tool.href, "7")).toBe("/coaching/outcomes?outcomeRound=7");
  });

  it("links a best-card comment to its own comment, like the Daily Best Card page's buildDailyBestCardCommentOpenHref", () => {
    const tool = findSqlTool("dailyBestCardComments")!;
    for (const id of ["dbc-comment-1-abc", "id with spaces & symbols", "c/1?x=#"]) expect(sqlToolItemHref("dailyBestCardComments", tool.href, id)).toBe(buildDailyBestCardCommentOpenHref(id));
    expect(sqlToolItemHref("dailyBestCardComments", tool.href, "c-1")).toBe("/research/cards/best-card?comment=c-1");
    expect(sqlToolItemLinkId("dailyBestCardComments", { clientId: "c-1", dayKey: "2026-11-27" })).toBe("c-1");
  });

  it("links an opponent persona to its library entry, like the practice page's buildOpponentPersonaOpenHref", () => {
    const tool = findSqlTool("customOpponentPersonas")!;
    for (const id of ["p-1", "custom persona & co", "x/1?y=#"]) expect(sqlToolItemHref("customOpponentPersonas", tool.href, id)).toBe(buildOpponentPersonaOpenHref(id));
    expect(sqlToolItemHref("customOpponentPersonas", tool.href, "p-1")).toBe("/practice/versus-ai?personaEntry=p-1#round-simulator");
    expect(sqlToolItemHref("customOpponentPersonas", tool.href, null)).toBe(tool.href);
    expect(sqlToolItemLinkId("customOpponentPersonas", { clientId: "p-1" })).toBe("p-1");
  });

  it("links a topic sprint to its scheduled session, like the research page's buildSprintSessionOpenHref", () => {
    const tool = findSqlTool("sprintSessions")!;
    for (const id of ["session-1700000000000", "neg prep & co", "s/1?x=#"]) expect(sqlToolItemHref("sprintSessions", tool.href, id)).toBe(buildSprintSessionOpenHref(id));
    expect(sqlToolItemHref("sprintSessions", tool.href, "s-1")).toBe("/research?section=sprint&sprintSession=s-1");
    expect(sqlToolItemHref("sprintSessions", tool.href, "")).toBe(tool.href);
    expect(sqlToolItemLinkId("sprintSessions", { clientId: "s-1", topic: "Tariffs" })).toBe("s-1");
  });

  it("links a quick card to its own card, like the editor's buildQuickCardOpenHref", () => {
    const tool = findSqlTool("quickCards")!;
    for (const id of ["qc-1700000000000", "my card & co", "q/1?x=#"]) expect(sqlToolItemHref("quickCards", tool.href, id)).toBe(buildQuickCardOpenHref(id));
    expect(sqlToolItemHref("quickCards", tool.href, "qc-1")).toBe("/reason-editor?quickCard=qc-1");
    expect(sqlToolItemHref("quickCards", tool.href, "")).toBe(tool.href);
    expect(sqlToolItemLinkId("quickCards", { clientId: "qc-1" })).toBe("qc-1");
  });

  it("links a flashcard deck to its own deck, like the editor's buildFlashcardDeckOpenHref", () => {
    const tool = findSqlTool("learnDecks")!;
    for (const id of ["0b9c6a1e-6f1d-4c3a-9a43-1f2e3d4c5b6a", "deck & co", "d/1?x=#"]) expect(sqlToolItemHref("learnDecks", tool.href, id)).toBe(buildFlashcardDeckOpenHref(id));
    expect(sqlToolItemHref("learnDecks", tool.href, "deck-1")).toBe("/reason-editor?flashcardDeck=deck-1");
    expect(sqlToolItemHref("learnDecks", tool.href, "")).toBe(tool.href);
    expect(sqlToolItemLinkId("learnDecks", { clientId: "deck-1" })).toBe("deck-1");
  });

  it("links a flashcard to its own card, like the editor's buildFlashcardOpenHref", () => {
    const tool = findSqlTool("learnCards")!;
    for (const id of ["0b9c6a1e-6f1d-4c3a-9a43-1f2e3d4c5b6a", "card & co", "c/1?x=#"]) expect(sqlToolItemHref("learnCards", tool.href, id)).toBe(buildFlashcardOpenHref(id));
    expect(sqlToolItemHref("learnCards", tool.href, "f1")).toBe("/reason-editor?flashcard=f1");
    expect(sqlToolItemHref("learnCards", tool.href, "")).toBe(tool.href);
    expect(sqlToolItemHref("learnCards", tool.href, null)).toBe(tool.href);
    expect(sqlToolItemLinkId("learnCards", { clientId: "f1" })).toBe("f1");
  });

  it("links an outcome chart by its round id and every other table by its client id", () => {
    expect(sqlToolItemLinkId("counselPanelAssessments", { clientId: "a-1", roundId: " 7 " })).toBe("7");
    expect(sqlToolItemLinkId("counselPanelAssessments", { clientId: "a-1", roundId: "  " })).toBeNull();
    expect(sqlToolItemLinkId("counselPanelAssessments", { clientId: "a-1" })).toBeNull();
    expect(sqlToolItemLinkId("coachMaterials", { clientId: "m-1", roundId: "7" })).toBe("m-1");
  });

  it("opens the tool's page for a blank id and for tables with no per-row link", () => {
    expect(sqlToolItemHref("roundPairings", "/research?section=briefings", "")).toBe("/research?section=briefings");
    expect(sqlToolItemHref("roundPairings", "/research?section=briefings", null)).toBe("/research?section=briefings");
    expect(sqlToolItemHref("strategyRecommendations", "/research?section=strategy", "")).toBe("/research?section=strategy");
    expect(sqlToolItemHref("strategyRecommendations", "/research?section=strategy", undefined)).toBe("/research?section=strategy");
    expect(sqlToolItemHref("coachMaterials", "/research?section=materials", null)).toBe("/research?section=materials");
    expect(sqlToolItemHref("counselPanelAssessments", "/coaching/outcomes", null)).toBe("/coaching/outcomes");
    expect(sqlToolItemHref("dailyBestCardComments", "/research/cards/best-card", "")).toBe("/research/cards/best-card");
    expect(sqlToolItemHref("tournamentResults", "/coaching/standings", null)).toBe("/coaching/standings");
    const tool = findSqlTool("tournamentResults")!;
    for (const id of ["t-1", "Lex AB-Glenbrooks-2026-11-21-1", "x/1?y=#"]) expect(sqlToolItemHref("tournamentResults", tool.href, id)).toBe(buildTournamentResultOpenHref(id));
    const linked = new Set(["roundPairings", "strategyRecommendations", "coachMaterials", "counselPanelAssessments", "dailyBestCardComments", "customOpponentPersonas", "sprintSessions", "quickCards", "learnDecks", "learnCards", "tournamentResults"]);
    // Every More saved work table now links a row to its own item.
    for (const tool of SAVED_SQL_TOOLS) expect(linked.has(tool.key)).toBe(true);
    for (const tool of SAVED_SQL_TOOLS) expect(sqlToolItemHref(tool.key, tool.href, "c1")).not.toBe(tool.href);
  });
});

describe("listOwnSqlToolItemsPage", () => {
  it("links each briefing row to its pairing", async () => {
    const db = await freshDb();
    await db.insert(savedRoundPairings).values([
      { userId: "a", clientId: "Round 2", data: JSON.stringify({ tournamentName: "TOC", roundLabel: "Round 2" }), updatedAt: new Date("2025-02-01") },
      { userId: "a", clientId: "1", data: JSON.stringify({ tournamentName: "Blake", roundLabel: "Round 1" }), updatedAt: new Date("2025-01-01") },
    ]);
    const page = await listOwnSqlToolItemsPage(db, "a", "roundPairings");
    expect(page!.items.map((i) => [i.title, i.href])).toEqual([
      ["TOC · Round 2", "/research?section=briefings&pairing=Round%202"],
      ["Blake · Round 1", "/research?section=briefings&pairing=1"],
    ]);
  });

  it("links each strategy row to its recommendation", async () => {
    const db = await freshDb();
    await db.insert(savedStrategyRecommendations).values([
      { userId: "a", clientId: "rec 2", matchupId: "round-4", data: JSON.stringify({ recommendation: { recommendedCase: { name: "Critique" } } }), updatedAt: new Date("2025-02-01") },
      { userId: "a", clientId: "rec-1", matchupId: "round-3", data: JSON.stringify({ recommendation: { recommendedCase: null } }), updatedAt: new Date("2025-01-01") },
    ]);
    const page = await listOwnSqlToolItemsPage(db, "a", "strategyRecommendations");
    expect(page!.items.map((i) => [i.title, i.href])).toEqual([
      ["Run Critique · round-4", "/research?section=strategy&strategy=rec%202"],
      ["Strategy rec-1", "/research?section=strategy&strategy=rec-1"],
    ]);
  });

  it("links each coach material row to its material", async () => {
    const db = await freshDb();
    await db.insert(savedCoachMaterials).values([
      { userId: "a", clientId: "camp doc 2", data: JSON.stringify({ title: "Camp file" }), updatedAt: new Date("2025-02-01") },
      { userId: "a", clientId: "m-1", data: JSON.stringify({ title: "Topicality lecture" }), updatedAt: new Date("2025-01-01") },
    ]);
    const page = await listOwnSqlToolItemsPage(db, "a", "coachMaterials");
    expect(page!.items.map((i) => [i.title, i.href])).toEqual([
      ["Camp file", "/research?section=materials&material=camp%20doc%202"],
      ["Topicality lecture", "/research?section=materials&material=m-1"],
    ]);
  });

  it("links each opponent persona row to its library entry and never lists another user's", async () => {
    const db = await freshDb();
    await db.insert(savedCustomOpponentPersonas).values([
      { userId: "a", clientId: "p-2", shared: false, data: JSON.stringify({ name: "Fast K bot" }), updatedAt: new Date("2025-02-01") },
      { userId: "a", clientId: "p-1", shared: true, data: JSON.stringify({ name: "Framework judge" }), updatedAt: new Date("2025-01-01") },
      { userId: "b", clientId: "p-9", shared: true, data: JSON.stringify({ name: "Not mine" }), updatedAt: new Date("2025-03-01") },
    ]);
    const page = await listOwnSqlToolItemsPage(db, "a", "customOpponentPersonas");
    expect(page!.items.map((i) => [i.title, i.href])).toEqual([
      ["Fast K bot", "/practice/versus-ai?personaEntry=p-2#round-simulator"],
      ["Framework judge", "/practice/versus-ai?personaEntry=p-1#round-simulator"],
    ]);
  });

  it("links each topic sprint row to its scheduled session and never lists another user's", async () => {
    const db = await freshDb();
    await db.insert(savedSprintSessions).values([
      { userId: "a", clientId: "session 2", topic: "Tariffs", data: JSON.stringify({ title: "Neg prep" }), updatedAt: new Date("2025-02-01") },
      { userId: "a", clientId: "session-1", topic: "AI", data: JSON.stringify({ title: "Aff blocks" }), updatedAt: new Date("2025-01-01") },
      { userId: "b", clientId: "session-9", topic: "AI", data: JSON.stringify({ title: "Not mine" }), updatedAt: new Date("2025-03-01") },
    ]);
    const page = await listOwnSqlToolItemsPage(db, "a", "sprintSessions");
    expect(page!.items.map((i) => [i.title, i.href])).toEqual([
      ["Neg prep · Tariffs", "/research?section=sprint&sprintSession=session%202"],
      ["Aff blocks · AI", "/research?section=sprint&sprintSession=session-1"],
    ]);
  });

  it("links each quick card row to its card and never lists another user's", async () => {
    const db = await freshDb();
    await db.insert(savedQuickCards).values([
      { userId: "a", clientId: "qc 2", data: JSON.stringify({ name: "Econ impact" }), updatedAt: new Date("2025-02-01") },
      { userId: "a", clientId: "qc-1", data: JSON.stringify({ name: "Heg good" }), updatedAt: new Date("2025-01-01") },
      { userId: "b", clientId: "qc-9", data: JSON.stringify({ name: "Not mine" }), updatedAt: new Date("2025-03-01") },
    ]);
    const page = await listOwnSqlToolItemsPage(db, "a", "quickCards");
    expect(page!.items.map((i) => [i.title, i.href])).toEqual([
      ["Econ impact", "/reason-editor?quickCard=qc%202"],
      ["Heg good", "/reason-editor?quickCard=qc-1"],
    ]);
  });

  it("links each flashcard deck row to its deck and never lists another user's", async () => {
    const db = await freshDb();
    await db.insert(savedLearnDecks).values([
      { userId: "a", clientId: "deck 2", data: JSON.stringify({ name: "Econ terms" }), updatedAt: new Date("2025-02-01") },
      { userId: "a", clientId: "deck-1", data: JSON.stringify({ name: "Topicality" }), updatedAt: new Date("2025-01-01") },
      { userId: "b", clientId: "deck-9", data: JSON.stringify({ name: "Not mine" }), updatedAt: new Date("2025-03-01") },
    ]);
    const page = await listOwnSqlToolItemsPage(db, "a", "learnDecks");
    expect(page!.items.map((i) => [i.title, i.href])).toEqual([
      ["Econ terms", "/reason-editor?flashcardDeck=deck%202"],
      ["Topicality", "/reason-editor?flashcardDeck=deck-1"],
    ]);
  });

  it("links each outcome chart row to its round, not to the assessment's own id", async () => {
    const db = await freshDb();
    await db.insert(savedCounselPanelAssessments).values([
      { userId: "a", clientId: "assess-2", roundId: "Quarters 1", data: JSON.stringify({ roundId: "Quarters 1" }), updatedAt: new Date("2025-02-01") },
      { userId: "a", clientId: "assess-1", roundId: "7", data: JSON.stringify({ roundId: "7" }), updatedAt: new Date("2025-01-01") },
    ]);
    const page = await listOwnSqlToolItemsPage(db, "a", "counselPanelAssessments");
    expect(page!.items.map((i) => [i.title, i.href])).toEqual([
      ["Outcome chart · Round Quarters 1", "/coaching/outcomes?outcomeRound=Quarters%201"],
      ["Outcome chart · Round 7", "/coaching/outcomes?outcomeRound=7"],
    ]);
  });

  it("links each best-card comment row to its comment", async () => {
    const db = await freshDb();
    await db.insert(savedDailyBestCardComments).values([
      { userId: "a", clientId: "dbc comment 2", dayKey: "2026-11-27", data: JSON.stringify({ text: "Strong link chain" }), updatedAt: new Date("2025-02-01") },
      { userId: "a", clientId: "dbc-1", dayKey: "2026-11-26", data: JSON.stringify({ text: "Nice warrant" }), updatedAt: new Date("2025-01-01") },
    ]);
    const page = await listOwnSqlToolItemsPage(db, "a", "dailyBestCardComments");
    expect(page!.items.map((i) => [i.title, i.href])).toEqual([
      ["2026-11-27 · Strong link chain", "/research/cards/best-card?comment=dbc%20comment%202"],
      ["2026-11-26 · Nice warrant", "/research/cards/best-card?comment=dbc-1"],
    ]);
  });

  it("returns null for a key that isn't a More saved work table", async () => {
    const db = await freshDb();
    for (const key of ["", "docs", "pinnedDebates", "learnReviewLog"]) expect(await listOwnSqlToolItemsPage(db, "a", key)).toBeNull();
  });

  it("lists only the caller's rows, newest first, read-only and linked to each card", async () => {
    const db = await freshDb();
    await db.insert(savedLearnCards).values([
      { userId: "a", clientId: "f1", data: JSON.stringify({ front: "Old card" }), updatedAt: new Date("2025-01-01") },
      { userId: "a", clientId: "f2", data: JSON.stringify({ front: "New card" }), updatedAt: new Date("2025-02-01") },
      { userId: "b", clientId: "f9", data: JSON.stringify({ front: "Theirs" }) },
    ]);
    const page = await listOwnSqlToolItemsPage(db, "a", "learnCards");
    expect(page).toMatchObject({ hasMore: false, deletable: false });
    expect(page!.items.map((i) => [i.title, i.href, i.updatedAt])).toEqual([
      ["New card", "/reason-editor?flashcard=f2", "2025-02-01T00:00:00.000Z"],
      ["Old card", "/reason-editor?flashcard=f1", "2025-01-01T00:00:00.000Z"],
    ]);
    expect(JSON.stringify(page)).not.toContain("Theirs");
  });

  it("uses the table's extra columns for titles", async () => {
    const db = await freshDb();
    await db.insert(savedSprintSessions).values({ userId: "a", clientId: "s1", topic: "Tariffs", data: JSON.stringify({ title: "Neg prep" }) });
    await db.insert(savedDailyBestCardComments).values({ userId: "a", clientId: "c1", dayKey: "2026-11-27", data: JSON.stringify({ text: "Nice" }) });
    expect((await listOwnSqlToolItemsPage(db, "a", "sprintSessions"))!.items[0].title).toBe("Neg prep · Tariffs");
    expect((await listOwnSqlToolItemsPage(db, "a", "dailyBestCardComments"))!.items[0].title).toBe("2026-11-27 · Nice");
  });

  it("pages with offset and says whether more follow", async () => {
    const db = await freshDb();
    await db.insert(savedQuickCards).values([1, 2, 3, 4, 5].map((n) => ({ userId: "a", clientId: `q${n}`, data: JSON.stringify({ name: `Card ${n}` }), updatedAt: new Date(2025, 0, n) })));
    const first = await listOwnSqlToolItemsPage(db, "a", "quickCards", 2, 0);
    expect(first!.items.map((i) => i.title)).toEqual(["Card 5", "Card 4"]);
    expect(first!.hasMore).toBe(true);
    const last = await listOwnSqlToolItemsPage(db, "a", "quickCards", 2, 4);
    expect(last!.items.map((i) => i.title)).toEqual(["Card 1"]);
    expect(last!.hasMore).toBe(false);
  });

  it("searches titles case-insensitively, paging the matches", async () => {
    const db = await freshDb();
    await db.insert(savedLearnCards).values([
      { userId: "a", clientId: "f1", data: JSON.stringify({ front: "What is FIAT?" }), updatedAt: new Date(2025, 0, 1) },
      { userId: "a", clientId: "f2", data: JSON.stringify({ front: "Define topicality" }), updatedAt: new Date(2025, 0, 2) },
      { userId: "a", clientId: "f3", data: JSON.stringify({ front: "Fiat abuse" }), updatedAt: new Date(2025, 0, 3) },
      { userId: "b", clientId: "f9", data: JSON.stringify({ front: "fiat theirs" }) },
    ]);
    const page = await listOwnSqlToolItemsPage(db, "a", "learnCards", 1, 0, " fiat ");
    expect(page!.items.map((i) => i.title)).toEqual(["Fiat abuse"]);
    expect(page!.hasMore).toBe(true);
    const next = await listOwnSqlToolItemsPage(db, "a", "learnCards", 1, 1, "fiat");
    expect(next!.items.map((i) => i.title)).toEqual(["What is FIAT?"]);
    expect(next!.hasMore).toBe(false);
    expect((await listOwnSqlToolItemsPage(db, "a", "learnCards", 25, 0, "nothing"))!.items).toEqual([]);
  });
});

describe("exportOwnSqlToolItem", () => {
  it("downloads one of the caller's rows in the moreSavedWork shape", async () => {
    const db = await freshDb();
    const [mine] = await db.insert(savedRoundPairings).values({ userId: "a", clientId: "r1", data: JSON.stringify({ tournamentName: "TOC" }) }).returning({ id: savedRoundPairings.id });
    const file = await exportOwnSqlToolItem(db, "a", "roundPairings", mine.id, NOW);
    expect(file!.filename).toBe(`moreSavedWork-roundpairings-${mine.id}.json`);
    const body = JSON.parse(file!.body);
    expect(body.exportedAt).toBe(NOW.toISOString());
    expect(body.moreSavedWorkTruncated).toEqual([]);
    expect(Object.keys(body.moreSavedWork)).toEqual(["roundPairings"]);
    expect(body.moreSavedWork.roundPairings).toMatchObject([{ id: mine.id, clientId: "r1", data: { tournamentName: "TOC" } }]);
    expect(body.moreSavedWork.roundPairings[0]).not.toHaveProperty("userId");
  });

  it("returns null for another user's row, a missing row or an unknown key", async () => {
    const db = await freshDb();
    const [theirs] = await db.insert(savedRoundPairings).values({ userId: "b", clientId: "r9", data: "{}" }).returning({ id: savedRoundPairings.id });
    expect(await exportOwnSqlToolItem(db, "a", "roundPairings", theirs.id)).toBeNull();
    expect(await exportOwnSqlToolItem(db, "a", "roundPairings", 9999)).toBeNull();
    expect(await exportOwnSqlToolItem(db, "a", "docs", theirs.id)).toBeNull();
  });
});
