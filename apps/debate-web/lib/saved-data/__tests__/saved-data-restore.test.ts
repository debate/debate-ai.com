/** @fileoverview Restoring saved work from an export file, against in-memory SQLite. */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { MAX_SAVED_JUDGE_DECISION_BYTES, MAX_SAVED_WORD_COUNT_ROUND_BYTES } from "@debate-ai/practice-rounds";
import { MAX_SAVED_PRACTICE_DEBATE_BYTES } from "@debate-ai/practice-vs-ai/backend";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import {
  documents,
  practiceVsAiDebates,
  savedDrillSets,
  savedFlows,
  savedJudgeDecisions,
  savedLearnCards,
  savedLearnDecks,
  savedQuickCards,
  savedRoundPairings,
  savedCounselPanelAssessments,
  savedCoachMaterials,
  savedCoachMaterialVersions,
  savedCustomOpponentPersonas,
  savedDailyBestCardComments,
  savedRounds,
  savedSprintSessions,
  savedStrategyRecommendations,
  savedSpeechSendLog,
  savedToolRecords,
  savedTournamentResults,
  savedWordCountRounds,
  user,
} from "../../database/schema";
import { MAX_SAVED_TOURNAMENT_RESULT_BYTES } from "@debate-ai/rankings/src/state/savedTournamentResults";
import { MAX_SAVED_QUICK_CARD_BYTES } from "@debate-ai/editor/engine";
import { MAX_SAVED_ROUND_PAIRING_BYTES } from "@debate-ai/round";
import { MAX_SAVED_DAILY_BEST_CARD_COMMENT_BYTES } from "@debate-ai/community";
import { MAX_SAVED_SPRINT_SESSION_BYTES } from "@debate-ai/team-collaboration";
import { MAX_SAVED_COACH_MATERIAL_BYTES, MAX_SAVED_CUSTOM_OPPONENT_PERSONA_BYTES, MAX_VERSIONS_PER_MATERIAL } from "@debate-ai/speech-writer";
import { MAX_TOOL_RECORD_BYTES } from "@debate-ai/research-evidence/src/account-sync/toolRecordCollections";
import { TOOL_RECORD_TITLE_VERSION } from "../saved-tool-record-items";
import { exportAllOwnSavedData, exportOwnSavedItem, exportOwnSqlTool, listOwnSavedItems, wordCountRoundTitle } from "../saved-data-items";
import { exportOwnSqlToolItem } from "../saved-sql-tool-items";
import { SAVED_SQL_TOOLS } from "../saved-data";
import {
  MAX_RESTORE_ITEMS,
  MAX_RESTORE_SQL_TOOL_ROWS,
  MAX_RESTORE_TOOL_RECORDS,
  parseRestoreFile,
  RESTORABLE_SQL_TOOLS,
  restoreOwnSavedData,
  restoreOwnSqlTools,
  restoreOwnToolRecords,
} from "../saved-data-restore";

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b")]);
  return db;
}

const flow = (id: number, content = "1AC") => ({ id, content, level: 0, columns: ["1AC", "1NC"], invert: false, focus: false, index: 0, lastFocus: [], children: [] });

const round = (id: number, flowIds: number[] = []) => ({
  id,
  tournamentName: "TOC",
  roundLevel: "Finals",
  debaters: { aff: ["A", "B"], neg: ["C", "D"] },
  judges: ["J"],
  flowIds,
  timestamp: 1,
  status: "completed",
});

const roundJudgeDecision = (id: string) => ({
  id,
  roundId: "round-1",
  paradigmName: "Tabula Rasa",
  sideNames: { primary: "Aff", secondary: "Neg" },
  result: { winner: "primary", keyVotingIssues: ["Impact calculus"], rationale: "Aff outweighs." },
  generatedAt: 1,
});

const speechEntry = (id: string) => ({ id, text: "Tariffs raise prices.", preview: "Tariffs raise prices.", atEnd: true, sentAt: 1 });

const wordCountRound = (roundId: string) => ({
  roundId,
  styleKey: "practicePublicForum",
  submittedSpeeches: [{ name: "AC", speaker: "aff", text: "Tariffs raise prices." }],
  createdAt: 1,
});

const drillSet = (roundId: string) => ({
  roundId,
  sideKey: "aff",
  drills: [{ kind: "frontline", rowIndex: 0, prompt: "Frontline the price turn.", difficulty: "medium" }],
  completedDrillIndexes: [0],
});

const STARTED = 1_762_000_000;

const vsBot = (over: Record<string, unknown> = {}) => ({
  id: "12",
  email: "old@example.com",
  botName: "Rookie Rick",
  botLevel: "Easy",
  topic: "Tariffs do more harm than good",
  stance: "against",
  history: [{ sender: "User", text: "Tariffs raise prices.", phase: "Opening Statements" }],
  phaseTimings: [{ name: "Opening Statements", userTime: 240, botTime: 240 }],
  outcome: "User conceded",
  createdAt: STARTED,
  ...over,
});

const NOW = new Date("2026-11-11T00:00:00Z");

describe("parseRestoreFile", () => {
  it("reads a single-item export", () => {
    const parsed = parseRestoreFile({ kind: "flows", id: 3, title: "1AC", data: flow(3) });
    expect(parsed).toMatchObject({ ok: true, entries: [{ kind: "flows", doc: { id: 3 } }] });
  });

  it("reads every kind of a bulk archive and ignores non-object entries", () => {
    const parsed = parseRestoreFile({ exportedAt: "2026-01-01", docs: [{ id: 1 }, "junk"], flows: [{ id: 2 }], rounds: [], practiceRounds: [{ id: 4 }] });
    expect(parsed.ok && parsed.entries.map((e) => e.kind)).toEqual(["docs", "flows", "practiceRounds"]);
  });

  it("rejects files that aren't exports, are malformed, empty or too big", () => {
    expect(parseRestoreFile(null)).toMatchObject({ ok: false });
    expect(parseRestoreFile([1, 2])).toMatchObject({ ok: false });
    expect(parseRestoreFile({ kind: "watchHistory", id: 1 })).toMatchObject({ ok: false });
    expect(parseRestoreFile({ exportedAt: "x", flows: "nope" })).toMatchObject({ ok: false, error: expect.stringContaining("flows") });
    expect(parseRestoreFile({ exportedAt: "x", docs: [] })).toMatchObject({ ok: false, error: expect.stringContaining("nothing") });
    const many = Array.from({ length: MAX_RESTORE_ITEMS + 1 }, (_, i) => ({ id: i }));
    expect(parseRestoreFile({ exportedAt: "x", docs: many })).toMatchObject({ ok: false, error: expect.stringContaining("smaller") });
  });
});

describe("restoreOwnSavedData", () => {
  it("brings back a deleted flow and round under their original ids", async () => {
    const db = await freshDb();
    const report = await restoreOwnSavedData(
      db,
      "a",
      [
        { kind: "flows", doc: { kind: "flows", id: 7, createdAt: "2025-01-02T00:00:00.000Z", data: flow(7, "Tariffs 1AC") } },
        { kind: "rounds", doc: { kind: "rounds", id: 9, data: round(9, [7]) } },
      ],
      { now: NOW },
    );
    expect(report).toEqual({ restored: { docs: 0, flows: 1, rounds: 1, practiceRounds: 0, wordCountRounds: 0, drills: 0, judgeDecisions: 0, speeches: 0 }, restoredToolRecords: 0, restoredMoreSavedWork: {}, restoredSettings: [], skipped: [] });
    const [savedFlow] = await db.select().from(savedFlows);
    expect(savedFlow).toMatchObject({ userId: "a", clientId: 7, label: "Tariffs 1AC", createdAt: new Date("2025-01-02T00:00:00Z"), updatedAt: NOW });
    expect(JSON.parse(savedFlow.data)).toEqual(flow(7, "Tariffs 1AC"));
    expect(await listOwnSavedItems(db, "a", "rounds")).toMatchObject([{ id: 9, href: "/debate?roundId=9" }]);
  });

  it("never overwrites an item still in the account, so restoring twice is harmless", async () => {
    const db = await freshDb();
    await db.insert(savedFlows).values({ userId: "a", clientId: 7, label: "Current", data: JSON.stringify(flow(7, "Current")) });
    const entries = [{ kind: "flows" as const, doc: { title: "Old", data: flow(7, "Old") } }];
    const report = await restoreOwnSavedData(db, "a", entries, { now: NOW });
    expect(report.skipped).toEqual([{ kind: "flows", title: "Old", reason: "Already in your account." }]);
    expect((await db.select().from(savedFlows))[0].label).toBe("Current");
  });

  it("restores into the caller's account even when another user has the same local id", async () => {
    const db = await freshDb();
    await db.insert(savedRounds).values({ userId: "b", clientId: 9, data: JSON.stringify(round(9)) });
    const report = await restoreOwnSavedData(db, "a", [{ kind: "rounds", doc: { data: round(9) } }], { now: NOW });
    expect(report.restored.rounds).toBe(1);
    expect(await listOwnSavedItems(db, "b", "rounds")).toHaveLength(1);
  });

  it("skips invalid flows and rounds with a reason instead of failing the whole file", async () => {
    const db = await freshDb();
    const report = await restoreOwnSavedData(
      db,
      "a",
      [
        { kind: "flows", doc: { title: "Broken", data: { id: 1 } } },
        { kind: "rounds", doc: { data: "not a round" } },
        { kind: "practiceRounds", doc: { title: "Vs bot" } },
        { kind: "flows", doc: { data: flow(2) } },
      ],
      { now: NOW },
    );
    expect(report.restored).toEqual({ docs: 0, flows: 1, rounds: 0, practiceRounds: 0, wordCountRounds: 0, drills: 0, judgeDecisions: 0, speeches: 0 });
    expect(report.skipped).toEqual([
      { kind: "flows", title: "Broken", reason: "Not a valid flow." },
      { kind: "rounds", title: "Untitled round", reason: "Not a valid round." },
      { kind: "practiceRounds", title: "Vs bot", reason: "Not a valid practice debate." },
    ]);
  });

  it("brings back a deleted practice debate as the caller's, without trusting its result", async () => {
    const db = await freshDb();
    const report = await restoreOwnSavedData(
      db,
      "a",
      [
        { kind: "practiceRounds", doc: { id: 12, title: "Tariffs", result: "win", data: vsBot() } },
        { kind: "practiceRounds", doc: { id: 13, data: vsBot({ topic: "Ban TikTok", outcome: undefined, createdAt: STARTED + 60 }) } },
      ],
      { now: NOW, email: "a@example.com" },
    );
    expect(report).toEqual({ restored: { docs: 0, flows: 0, rounds: 0, practiceRounds: 2, wordCountRounds: 0, drills: 0, judgeDecisions: 0, speeches: 0 }, restoredToolRecords: 0, restoredMoreSavedWork: {}, restoredSettings: [], skipped: [] });
    const rows = await db.select().from(practiceVsAiDebates);
    const conceded = rows.find((r) => r.topic === "Tariffs do more harm than good")!;
    expect(conceded).toMatchObject({ userId: "a", email: "a@example.com", botName: "Rookie Rick", outcome: "User conceded", result: "loss" });
    expect(conceded.createdAt.getTime()).toBe(STARTED * 1000);
    expect(JSON.parse(conceded.data)).toMatchObject({ email: "a@example.com", history: [{ text: "Tariffs raise prices." }] });
    expect(rows.find((r) => r.topic === "Ban TikTok")).toMatchObject({ outcome: "", result: "pending" });
    expect((await listOwnSavedItems(db, "a", "practiceRounds")).map((r) => r.title).sort()).toEqual(["Ban TikTok", "Tariffs do more harm than good"]);
  });

  it("keeps a practice debate's saved Coach debrief through Export and Restore", async () => {
    const db = await freshDb();
    const debrief = { personaId: "socratic", text: "Why did your link hold?", savedAt: STARTED + 600 };
    const [row] = await db
      .insert(practiceVsAiDebates)
      .values({ userId: "a", botName: "Rookie Rick", topic: "Tariffs do more harm than good", data: JSON.stringify(vsBot({ debrief })), createdAt: new Date(STARTED * 1000) })
      .returning({ id: practiceVsAiDebates.id });
    const exported = await exportOwnSavedItem(db, "a", "practiceRounds", row.id);
    await db.delete(practiceVsAiDebates);

    const doc = JSON.parse(exported!.body) as Record<string, unknown>;
    const report = await restoreOwnSavedData(db, "a", [{ kind: "practiceRounds", doc }], { now: NOW });
    expect(report.restored.practiceRounds).toBe(1);
    const [restored] = await db.select().from(practiceVsAiDebates);
    expect(JSON.parse(restored.data).debrief).toEqual(debrief);

    // A malformed debrief makes the whole record invalid, like any other bad field.
    const bad = await restoreOwnSavedData(db, "a", [{ kind: "practiceRounds", doc: { data: vsBot({ topic: "Other", debrief: { text: 1 } }) } }], { now: NOW });
    expect(bad.skipped.map((s) => s.reason)).toEqual(["Not a valid practice debate."]);
  });

  it("keeps a practice debate's Judge feedback style through Export and Restore", async () => {
    const db = await freshDb();
    const [row] = await db
      .insert(practiceVsAiDebates)
      .values({ userId: "a", botName: "Rookie Rick", topic: "Tariffs do more harm than good", data: JSON.stringify(vsBot({ judgeFeedbackStyle: "fact-checker" })), createdAt: new Date(STARTED * 1000) })
      .returning({ id: practiceVsAiDebates.id });
    const exported = await exportOwnSavedItem(db, "a", "practiceRounds", row.id);
    await db.delete(practiceVsAiDebates);

    const doc = JSON.parse(exported!.body) as Record<string, unknown>;
    const report = await restoreOwnSavedData(db, "a", [{ kind: "practiceRounds", doc }], { now: NOW });
    expect(report.restored.practiceRounds).toBe(1);
    const [restored] = await db.select().from(practiceVsAiDebates);
    expect(JSON.parse(restored.data).judgeFeedbackStyle).toBe("fact-checker");

    const bad = await restoreOwnSavedData(db, "a", [{ kind: "practiceRounds", doc: { data: vsBot({ topic: "Other", judgeFeedbackStyle: 7 }) } }], { now: NOW });
    expect(bad.skipped.map((s) => s.reason)).toEqual(["Not a valid practice debate."]);
  });

  it("keeps a practice debate's chosen arguments through Export and Restore", async () => {
    const plan = { evidence: "without", userArguments: [{ title: "Uninsured Deaths advantage" }], botArguments: [{ title: "Spending DA" }] };
    const db = await freshDb();
    const [row] = await db
      .insert(practiceVsAiDebates)
      .values({ userId: "a", botName: "Rookie Rick", topic: "Tariffs do more harm than good", data: JSON.stringify(vsBot({ plan })), createdAt: new Date(STARTED * 1000) })
      .returning({ id: practiceVsAiDebates.id });
    const exported = await exportOwnSavedItem(db, "a", "practiceRounds", row.id);
    await db.delete(practiceVsAiDebates);

    const doc = JSON.parse(exported!.body) as Record<string, unknown>;
    const report = await restoreOwnSavedData(db, "a", [{ kind: "practiceRounds", doc }], { now: NOW });
    expect(report.restored.practiceRounds).toBe(1);
    const [restored] = await db.select().from(practiceVsAiDebates);
    expect(JSON.parse(restored.data).plan).toEqual(plan);

    const bad = await restoreOwnSavedData(db, "a", [{ kind: "practiceRounds", doc: { data: vsBot({ topic: "Other", plan: { evidence: "maybe" } }) } }], { now: NOW });
    expect(bad.skipped.map((s) => s.reason)).toEqual(["Not a valid practice debate."]);
  });

  it("drops a practice debate's linked doc id on Restore, since it names a file in the exporting account", async () => {
    const db = await freshDb();
    const report = await restoreOwnSavedData(db, "a", [{ kind: "practiceRounds", doc: { data: vsBot({ savedDocId: 42 }) } }], { now: NOW });
    expect(report.restored.practiceRounds).toBe(1);
    const [restored] = await db.select().from(practiceVsAiDebates);
    const data = JSON.parse(restored.data);
    expect(data).not.toHaveProperty("savedDocId");
    expect(data.topic).toBe("Tariffs do more harm than good");
  });

  it("skips a practice debate still in the account, by id or by topic, opponent and start time", async () => {
    const db = await freshDb();
    const [kept] = await db
      .insert(practiceVsAiDebates)
      .values({ userId: "a", botName: "Rookie Rick", topic: "Kept", data: JSON.stringify(vsBot({ topic: "Kept" })) })
      .returning({ id: practiceVsAiDebates.id });
    // Another user's row with the same id, topic and start doesn't count as the caller's.
    await db.insert(practiceVsAiDebates).values({ userId: "b", botName: "Rookie Rick", topic: "Tariffs do more harm than good", data: "{}", createdAt: new Date(STARTED * 1000) });
    const file = [{ kind: "practiceRounds" as const, doc: { id: 999, data: vsBot() } }];
    const first = await restoreOwnSavedData(db, "a", [{ kind: "practiceRounds", doc: { id: kept.id, title: "Kept", data: vsBot({ topic: "Kept", createdAt: STARTED + 5 }) } }, ...file], { now: NOW });
    expect(first.restored.practiceRounds).toBe(1);
    expect(first.skipped).toEqual([{ kind: "practiceRounds", title: "Kept", reason: "Already in your account." }]);
    // Restoring the same file again finds the copy it just wrote.
    const again = await restoreOwnSavedData(db, "a", file, { now: NOW });
    expect(again.skipped.map((s) => s.reason)).toEqual(["Already in your account."]);
    expect(await db.select().from(practiceVsAiDebates).where(eq(practiceVsAiDebates.userId, "a"))).toHaveLength(2);
  });

  it("skips invalid or oversized practice debates with a reason", async () => {
    const db = await freshDb();
    const report = await restoreOwnSavedData(
      db,
      "a",
      [
        { kind: "practiceRounds", doc: { title: "No topic", data: vsBot({ topic: "" }) } },
        { kind: "practiceRounds", doc: { data: vsBot({ history: [{ sender: "User", text: "x".repeat(MAX_SAVED_PRACTICE_DEBATE_BYTES) }] }) } },
      ],
      { now: NOW },
    );
    expect(report.skipped).toEqual([
      { kind: "practiceRounds", title: "No topic", reason: "Not a valid practice debate." },
      { kind: "practiceRounds", title: "Practice debate", reason: "Too large to save to your account." },
    ]);
    expect(await db.select().from(practiceVsAiDebates)).toHaveLength(0);
  });

  it("brings back word-count rounds and drill sets under their own roundId", async () => {
    const db = await freshDb();
    const parsed = parseRestoreFile({
      exportedAt: "2026-01-01",
      wordCountRounds: [{ kind: "wordCountRounds", id: 1, roundId: "round-1", createdAt: "2025-03-04T00:00:00.000Z", data: wordCountRound("round-1") }],
      drills: [{ kind: "drills", id: 2, roundId: "7", data: drillSet("7") }],
    });
    if (!parsed.ok) throw new Error(parsed.error);
    const report = await restoreOwnSavedData(db, "a", parsed.entries, { now: NOW });
    expect(report).toEqual({ restored: { docs: 0, flows: 0, rounds: 0, practiceRounds: 0, wordCountRounds: 1, drills: 1, judgeDecisions: 0, speeches: 0 }, restoredToolRecords: 0, restoredMoreSavedWork: {}, restoredSettings: [], skipped: [] });
    const [wc] = await db.select().from(savedWordCountRounds);
    expect(wc).toMatchObject({ userId: "a", clientId: "round-1", createdAt: new Date("2025-03-04T00:00:00Z"), updatedAt: NOW });
    expect(JSON.parse(wc.data)).toEqual(wordCountRound("round-1"));
    const [drills] = await db.select().from(savedDrillSets);
    expect(drills).toMatchObject({ userId: "a", clientId: "7", createdAt: NOW, updatedAt: NOW });
    expect(JSON.parse(drills.data)).toEqual(drillSet("7"));
  });

  it("skips a word-count round or drill set still in the account, and never overwrites it", async () => {
    const db = await freshDb();
    await db.insert(savedWordCountRounds).values({ userId: "a", clientId: "round-1", data: JSON.stringify({ ...wordCountRound("round-1"), submittedSpeeches: [] }) });
    await db.insert(savedDrillSets).values({ userId: "a", clientId: "7", data: JSON.stringify({ ...drillSet("7"), drills: [] }) });
    // Same roundIds under another user don't count as the caller's.
    await db.insert(savedWordCountRounds).values({ userId: "b", clientId: "round-2", data: JSON.stringify(wordCountRound("round-2")) });
    const report = await restoreOwnSavedData(
      db,
      "a",
      [
        { kind: "wordCountRounds", doc: { title: "Word-count round · 1 speech", data: wordCountRound("round-1") } },
        { kind: "drills", doc: { title: "Round 7 · 1 drill", data: drillSet("7") } },
        { kind: "wordCountRounds", doc: { data: wordCountRound("round-2") } },
      ],
      { now: NOW },
    );
    expect(report.restored.wordCountRounds).toBe(1);
    expect(report.skipped).toEqual([
      { kind: "wordCountRounds", title: "Word-count round · 1 speech", reason: "Already in your account." },
      { kind: "drills", title: "Round 7 · 1 drill", reason: "Already in your account." },
    ]);
    const mine = await db.select().from(savedWordCountRounds).where(eq(savedWordCountRounds.userId, "a"));
    expect(mine.map((r) => r.clientId).sort()).toEqual(["round-1", "round-2"]);
    expect(JSON.parse(mine.find((r) => r.clientId === "round-1")!.data).submittedSpeeches).toEqual([]);
    expect(JSON.parse((await db.select().from(savedDrillSets))[0].data).drills).toEqual([]);
  });

  it("skips invalid or oversized word-count rounds and drill sets with a reason", async () => {
    const db = await freshDb();
    const report = await restoreOwnSavedData(
      db,
      "a",
      [
        { kind: "wordCountRounds", doc: { data: { ...wordCountRound("r"), styleKey: "noSuchStyle" } } },
        { kind: "wordCountRounds", doc: { data: { ...wordCountRound("big"), submittedSpeeches: [{ name: "AC", speaker: "aff", text: "x".repeat(MAX_SAVED_WORD_COUNT_ROUND_BYTES) }] } } },
        { kind: "drills", doc: { data: { ...drillSet("7"), drills: [{ kind: "nope" }] } } },
        { kind: "drills", doc: { title: "No data" } },
      ],
      { now: NOW },
    );
    expect(report.restored).toEqual({ docs: 0, flows: 0, rounds: 0, practiceRounds: 0, wordCountRounds: 0, drills: 0, judgeDecisions: 0, speeches: 0 });
    expect(report.skipped.map((s) => s.reason)).toEqual([
      "Not a valid word-count round.",
      "Too large to save to your account.",
      "Not a valid drill set.",
      "Not a valid drill set.",
    ]);
    expect(await db.select().from(savedWordCountRounds)).toHaveLength(0);
    expect(await db.select().from(savedDrillSets)).toHaveLength(0);
  });

  it("restores a deleted document as a new top-level row with a narrowed format", async () => {
    const db = await freshDb();
    const report = await restoreOwnSavedData(
      db,
      "a",
      [{ kind: "docs", doc: { kind: "docs", id: 4242, title: "  Aff file ", format: "exe", content: "<p>Card</p>", createdAt: "garbage" } }],
      { now: NOW, author: "Ada" },
    );
    expect(report.restored.docs).toBe(1);
    const [doc] = await db.select().from(documents);
    expect(doc).toMatchObject({ userId: "a", title: "Aff file", format: "html", content: "<p>Card</p>", parentId: null, isFolder: false, author: "Ada", createdAt: NOW });
    expect(doc.id).not.toBe(4242);
  });

  it("skips a document that is still the caller's, but restores one whose id belongs to someone else", async () => {
    const db = await freshDb();
    const [mine] = await db.insert(documents).values({ title: "Mine", userId: "a" }).returning();
    const [theirs] = await db.insert(documents).values({ title: "Theirs", userId: "b" }).returning();
    const report = await restoreOwnSavedData(
      db,
      "a",
      [
        { kind: "docs", doc: { id: mine.id, title: "Mine", content: "x" } },
        { kind: "docs", doc: { id: theirs.id, title: "Copy", content: "y" } },
        { kind: "docs", doc: { title: "No content" } },
      ],
      { now: NOW },
    );
    expect(report.restored.docs).toBe(1);
    expect(report.skipped.map((s) => s.reason)).toEqual(["Already in your account.", "Not a valid document."]);
    expect((await db.select().from(documents)).find((d) => d.title === "Theirs")?.userId).toBe("b");
  });

  it("brings back judge decisions and sent speeches under their own ids", async () => {
    const db = await freshDb();
    const report = await restoreOwnSavedData(
      db,
      "a",
      [
        { kind: "judgeDecisions", doc: { kind: "judgeDecisions", title: "Aff wins", createdAt: "2026-02-01T00:00:00.000Z", data: roundJudgeDecision("d1") } },
        { kind: "speeches", doc: { kind: "speeches", title: "Tariffs", data: speechEntry("s1") } },
      ],
      { now: NOW },
    );
    expect(report.restored).toMatchObject({ judgeDecisions: 1, speeches: 1 });
    expect(report.skipped).toEqual([]);
    const [decisionRow] = await db.select().from(savedJudgeDecisions);
    expect(decisionRow).toMatchObject({ userId: "a", clientId: "d1", roundId: "round-1" });
    expect(decisionRow.createdAt.toISOString()).toBe("2026-02-01T00:00:00.000Z");
    expect(await db.select().from(savedSpeechSendLog)).toMatchObject([{ userId: "a", clientId: "s1" }]);
  });

  it("skips a judge decision or sent speech still in the account, but not one only another user has", async () => {
    const db = await freshDb();
    await db.insert(savedJudgeDecisions).values([
      { userId: "a", clientId: "d1", roundId: "round-1", data: "{}" },
      { userId: "b", clientId: "d2", roundId: "round-1", data: "{}" },
    ]);
    await db.insert(savedSpeechSendLog).values({ userId: "a", clientId: "s1", data: "{}" });
    const report = await restoreOwnSavedData(
      db,
      "a",
      [
        { kind: "judgeDecisions", doc: { data: roundJudgeDecision("d1") } },
        { kind: "judgeDecisions", doc: { data: roundJudgeDecision("d2") } },
        { kind: "speeches", doc: { data: speechEntry("s1") } },
      ],
      { now: NOW },
    );
    expect(report.restored).toMatchObject({ judgeDecisions: 1, speeches: 0 });
    expect(report.skipped).toEqual([
      { kind: "judgeDecisions", title: "Judge decision", reason: "Already in your account." },
      { kind: "speeches", title: "Sent speech", reason: "Already in your account." },
    ]);
    // The existing row is never overwritten.
    expect((await db.select().from(savedJudgeDecisions).where(eq(savedJudgeDecisions.clientId, "d1")))[0].data).toBe("{}");
  });

  it("skips invalid or oversized judge decisions and sent speeches with a reason", async () => {
    const db = await freshDb();
    const huge = { ...roundJudgeDecision("d9"), result: { winner: "primary", keyVotingIssues: [], rationale: "x".repeat(MAX_SAVED_JUDGE_DECISION_BYTES) } };
    const report = await restoreOwnSavedData(
      db,
      "a",
      [
        { kind: "judgeDecisions", doc: { title: "Bad", data: { ...roundJudgeDecision("d1"), result: { winner: "tie" } } } },
        { kind: "judgeDecisions", doc: { title: "Huge", data: huge } },
        { kind: "speeches", doc: { title: "Bad speech", data: { id: "s1", text: "t" } } },
      ],
      { now: NOW },
    );
    expect(report.restored).toMatchObject({ judgeDecisions: 0, speeches: 0 });
    expect(report.skipped.map((s) => [s.title, s.reason])).toEqual([
      ["Bad", "Not a valid judge decision."],
      ["Huge", "Too large to save to your account."],
      ["Bad speech", "Not a valid sent speech."],
    ]);
    expect(await db.select().from(savedJudgeDecisions)).toEqual([]);
  });

  it("round-trips Export all: delete everything, restore the archive, get it back", async () => {
    const db = await freshDb();
    await db.insert(savedFlows).values({ userId: "a", clientId: 1, label: "1AC", data: JSON.stringify(flow(1)) });
    await db.insert(savedRounds).values({ userId: "a", clientId: 2, label: "TOC Finals", data: JSON.stringify(round(2, [1])) });
    await db.insert(documents).values({ title: "Blocks", content: "<p>b</p>", userId: "a" });
    await db.insert(savedWordCountRounds).values({ userId: "a", clientId: "round-1", data: JSON.stringify(wordCountRound("round-1")) });
    await db.insert(savedDrillSets).values({ userId: "a", clientId: "7", data: JSON.stringify(drillSet("7")) });
    await db.insert(practiceVsAiDebates).values({ userId: "a", botName: "Rookie Rick", topic: "Tariffs do more harm than good", outcome: "User conceded", result: "loss", data: JSON.stringify(vsBot()), createdAt: new Date(STARTED * 1000) });
    await db.insert(savedJudgeDecisions).values({ userId: "a", clientId: "d1", roundId: "round-1", data: JSON.stringify(roundJudgeDecision("d1")) });
    await db.insert(savedSpeechSendLog).values({ userId: "a", clientId: "s1", data: JSON.stringify(speechEntry("s1")) });
    const single = await exportOwnSavedItem(db, "a", "flows", 1);
    const archive = await exportAllOwnSavedData(db, "a", NOW);
    await db.delete(savedFlows);
    await db.delete(savedRounds);
    await db.delete(documents);
    await db.delete(savedWordCountRounds);
    await db.delete(savedDrillSets);
    await db.delete(practiceVsAiDebates);
    await db.delete(savedJudgeDecisions);
    await db.delete(savedSpeechSendLog);

    const parsed = parseRestoreFile(JSON.parse(archive.body));
    if (!parsed.ok) throw new Error(parsed.error);
    const report = await restoreOwnSavedData(db, "a", parsed.entries, { now: NOW });
    expect(report).toEqual({ restored: { docs: 1, flows: 1, rounds: 1, practiceRounds: 1, wordCountRounds: 1, drills: 1, judgeDecisions: 1, speeches: 1 }, restoredToolRecords: 0, restoredMoreSavedWork: {}, restoredSettings: [], skipped: [] });
    expect((await listOwnSavedItems(db, "a", "docs")).map((d) => d.title)).toEqual(["Blocks"]);
    expect((await listOwnSavedItems(db, "a", "practiceRounds")).map((d) => d.title)).toEqual(["Tariffs do more harm than good"]);
    expect((await listOwnSavedItems(db, "a", "wordCountRounds")).map((d) => d.title)).toEqual([wordCountRoundTitle(JSON.stringify(wordCountRound("round-1")))]);
    expect((await listOwnSavedItems(db, "a", "drills")).map((d) => d.title)).toEqual(["Round 7 · 1 drill"]);
    expect((await listOwnSavedItems(db, "a", "judgeDecisions")).map((d) => d.title)).toEqual(["Aff wins · Tabula Rasa"]);
    expect((await listOwnSavedItems(db, "a", "speeches")).map((d) => d.title)).toEqual(["Tariffs raise prices."]);

    // The single-item file of the same flow is now a no-op.
    const again = parseRestoreFile(JSON.parse(single!.body));
    if (!again.ok) throw new Error(again.error);
    expect((await restoreOwnSavedData(db, "a", again.entries, { now: NOW })).skipped).toHaveLength(1);
  });
});

describe("tool data in an export file", () => {
  const pin = (roundId: string) => ({ roundId, pinnedAt: 1 });

  it("reads the archive's toolRecords per collection, and a file holding only tool data", () => {
    const parsed = parseRestoreFile({ exportedAt: "x", flows: [], toolRecords: { pinnedDebates: [pin("r1"), pin("r2")], flowKeymap: [] } });
    expect(parsed).toEqual({ ok: true, entries: [], toolRecords: [{ collection: "pinnedDebates", records: [pin("r1"), pin("r2")] }], moreSavedWork: [], settings: null });
    expect(parseRestoreFile({ kind: "flows", id: 3, data: flow(3) })).toMatchObject({ ok: true, toolRecords: [] });
  });

  it("rejects malformed or oversized tool data, and a file whose tool data is empty", () => {
    expect(parseRestoreFile({ exportedAt: "x", toolRecords: [] })).toMatchObject({ ok: false, error: expect.stringContaining("toolRecords") });
    expect(parseRestoreFile({ exportedAt: "x", toolRecords: { pinnedDebates: "nope" } })).toMatchObject({ ok: false, error: expect.stringContaining("toolRecords.pinnedDebates") });
    expect(parseRestoreFile({ exportedAt: "x", toolRecords: { pinnedDebates: [] } })).toMatchObject({ ok: false, error: expect.stringContaining("nothing") });
    const many = Array.from({ length: MAX_RESTORE_TOOL_RECORDS + 1 }, (_, i) => pin(`r${i}`));
    expect(parseRestoreFile({ exportedAt: "x", toolRecords: { pinnedDebates: many } })).toMatchObject({ ok: false, error: expect.stringContaining("smaller") });
  });

  it("adds records the account lacks under their own id, for the caller only", async () => {
    const db = await freshDb();
    const report = await restoreOwnSavedData(db, "a", [], { now: NOW, toolRecords: [{ collection: "pinnedDebates", records: [pin("r1"), pin("r2")] }] });
    expect(report.restoredToolRecords).toBe(2);
    expect(report.skipped).toEqual([]);
    const rows = await db.select().from(savedToolRecords);
    expect(rows.map((r) => [r.userId, r.collection, r.clientId])).toEqual([
      ["a", "pinnedDebates", "r1"],
      ["a", "pinnedDebates", "r2"],
    ]);
    expect(JSON.parse(rows[0].data)).toEqual(pin("r1"));
    expect(rows[0].createdAt).toEqual(NOW);
    // The display title is stored too, so Tool data search can narrow older rows on it.
    expect(rows[0].title).toBe("Pinned Debates · r1");
    expect(rows[0].titleVersion).toBe(TOOL_RECORD_TITLE_VERSION);
  });

  it("never overwrites a record still in the account, and sums skips into one line per tool and reason", async () => {
    const db = await freshDb();
    await db.insert(savedToolRecords).values({ userId: "a", collection: "pinnedDebates", clientId: "r1", data: JSON.stringify({ roundId: "r1", pinnedAt: 99 }) });
    // Another user's record under the same id doesn't count as the caller's.
    await db.insert(savedToolRecords).values({ userId: "b", collection: "pinnedDebates", clientId: "r2", data: "{}" });
    const huge = { roundId: "big", note: "x".repeat(MAX_TOOL_RECORD_BYTES) };
    const { restored, skipped } = await restoreOwnToolRecords(
      db,
      "a",
      [
        { collection: "pinnedDebates", records: [pin("r1"), pin("r2"), pin("r2"), { pinnedAt: 1 }, "junk", huge] },
        { collection: "retiredTool", records: [{ id: "1" }] },
      ],
      NOW,
    );
    expect(restored).toBe(1);
    expect(skipped).toEqual([
      { kind: "toolRecords", title: "Pinned Debates · 2 records", reason: "Already in your account." },
      { kind: "toolRecords", title: "Pinned Debates · 2 records", reason: "Not valid Pinned Debates records." },
      { kind: "toolRecords", title: "Pinned Debates · 1 record", reason: "Too large to save to your account." },
      { kind: "toolRecords", title: "retiredTool · 1 record", reason: "This tool no longer saves to your account." },
    ]);
    const mine = await db.select().from(savedToolRecords).where(eq(savedToolRecords.userId, "a"));
    expect(mine.map((r) => r.clientId).sort()).toEqual(["r1", "r2"]);
    expect(JSON.parse(mine.find((r) => r.clientId === "r1")!.data).pinnedAt).toBe(99);
  });

  it("strips what the collection's redact holds back before saving", async () => {
    const db = await freshDb();
    const source = { id: "s1", type: "s3", name: "Bucket", credentials: { bucket: "b", region: "us", secretAccessKey: "shh", accessKeyId: "id" } };
    const { restored } = await restoreOwnToolRecords(db, "a", [{ collection: "fileSources", records: [source] }], NOW);
    expect(restored).toBe(1);
    const [row] = await db.select().from(savedToolRecords);
    expect(JSON.parse(row.data).credentials).toEqual({ bucket: "b", region: "us" });
  });

  it("writes hundreds of records in batches", async () => {
    const db = await freshDb();
    const records = Array.from({ length: 250 }, (_, i) => pin(`r${i}`));
    const { restored } = await restoreOwnToolRecords(db, "a", [{ collection: "pinnedDebates", records }], NOW);
    expect(restored).toBe(250);
    expect(await db.select().from(savedToolRecords)).toHaveLength(250);
  });

  it("round-trips Export all: tool data deleted from the account comes back, and a second restore adds nothing", async () => {
    const db = await freshDb();
    await db.insert(savedToolRecords).values([
      { userId: "a", collection: "pinnedDebates", clientId: "r1", data: JSON.stringify(pin("r1")) },
      { userId: "a", collection: "flowKeymap", clientId: "next", data: JSON.stringify({ id: "next", keys: ["Tab"] }) },
    ]);
    const archive = JSON.parse((await exportAllOwnSavedData(db, "a")).body);
    await db.delete(savedToolRecords);
    const parsed = parseRestoreFile(archive);
    if (!parsed.ok) throw new Error(parsed.error);
    const first = await restoreOwnSavedData(db, "a", parsed.entries, { now: NOW, toolRecords: parsed.toolRecords });
    expect(first.restoredToolRecords).toBe(2);
    const again = await restoreOwnSavedData(db, "a", parsed.entries, { now: NOW, toolRecords: parsed.toolRecords });
    expect(again.restoredToolRecords).toBe(0);
    expect(again.skipped.map((s) => s.title).sort()).toEqual(["Flow Editor Shortcuts · 1 record", "Pinned Debates · 1 record"]);
  });
});

describe("More saved work in an export file", () => {
  const quickCard = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    name: `Card ${id}`,
    tags: ["econ"],
    nameLower: `card ${id}`,
    tagsLower: ["econ"],
    textLower: "tariffs raise prices",
    sourceName: "Smith 24",
    createdAt: 1,
    updatedAt: 2,
    ...over,
  });
  const deck = (deckId: string) => ({ deckId, name: "Econ", cardIds: ["c1"], createdAt: "2026-01-01T00:00:00.000Z" });
  const learnCard = (id: string) => ({ id, type: "qa", front: "Q?", back: "A." });
  const pairing = (roundId: string, over: Record<string, unknown> = {}) => ({
    roundId,
    tournamentName: "Glenbrooks",
    division: "Varsity PF",
    roundLabel: "Round 3",
    side: "aff",
    opponentLabel: "Lex AB",
    updatedAt: 5,
    ...over,
  });
  const exported = (data: unknown, createdAt = "2025-03-04T05:06:07.000Z") => ({ id: 1, clientId: "ignored", data, createdAt, updatedAt: createdAt });

  it("restores exactly the tables Settings marks restorable", () => {
    // Settings' Export tooltip reads `restorable`, so the two lists must agree.
    expect(Object.keys(RESTORABLE_SQL_TOOLS).sort()).toEqual(SAVED_SQL_TOOLS.filter((tool) => tool.restorable).map((tool) => tool.key).sort());
  });

  it("reads moreSavedWork per table, alone or beside other kinds, dropping empty tables", () => {
    const parsed = parseRestoreFile({ exportedAt: "x", moreSavedWork: { quickCards: [exported(quickCard("q1"))], roundPairings: [] } });
    expect(parsed).toEqual({ ok: true, entries: [], toolRecords: [], moreSavedWork: [{ key: "quickCards", rows: [exported(quickCard("q1"))] }], settings: null });
    expect(parseRestoreFile({ kind: "flows", id: 3, data: flow(3) })).toMatchObject({ ok: true, moreSavedWork: [] });
  });

  it("rejects malformed, empty or oversized moreSavedWork", () => {
    expect(parseRestoreFile({ exportedAt: "x", moreSavedWork: [] })).toMatchObject({ ok: false, error: expect.stringContaining("moreSavedWork") });
    expect(parseRestoreFile({ exportedAt: "x", moreSavedWork: { quickCards: "nope" } })).toMatchObject({ ok: false, error: expect.stringContaining("moreSavedWork.quickCards") });
    expect(parseRestoreFile({ exportedAt: "x", moreSavedWork: { quickCards: [] } })).toMatchObject({ ok: false, error: expect.stringContaining("nothing") });
    const many = Array.from({ length: MAX_RESTORE_SQL_TOOL_ROWS + 1 }, () => ({}));
    expect(parseRestoreFile({ exportedAt: "x", moreSavedWork: { quickCards: many } })).toMatchObject({ ok: false, error: expect.stringContaining("smaller") });
  });

  it("brings back quick cards, flashcard decks and flashcards under their own ids, for the caller only", async () => {
    const db = await freshDb();
    const report = await restoreOwnSavedData(db, "a", [], {
      now: NOW,
      moreSavedWork: [
        { key: "quickCards", rows: [exported(quickCard("q1"))] },
        { key: "learnDecks", rows: [exported(deck("d1")), exported(deck("d2"))] },
        { key: "learnCards", rows: [exported(learnCard("c1"))] },
      ],
    });
    expect(report.restoredMoreSavedWork).toEqual({ quickCards: 1, learnDecks: 2, learnCards: 1 });
    expect(report.skipped).toEqual([]);
    const [card] = await db.select().from(savedQuickCards);
    expect([card.userId, card.clientId]).toEqual(["a", "q1"]);
    expect(JSON.parse(card.data)).toEqual(quickCard("q1"));
    // The export's createdAt is kept; updatedAt is the restore.
    expect(card.createdAt).toEqual(new Date("2025-03-04T05:06:07.000Z"));
    expect(card.updatedAt).toEqual(NOW);
    expect((await db.select().from(savedLearnDecks)).map((r) => [r.userId, r.clientId])).toEqual([
      ["a", "d1"],
      ["a", "d2"],
    ]);
    expect((await db.select().from(savedLearnCards)).map((r) => [r.userId, r.clientId])).toEqual([["a", "c1"]]);
  });

  it("never overwrites a row still in the account, and sums skips into one line per table and reason", async () => {
    const db = await freshDb();
    await db.insert(savedQuickCards).values({ userId: "a", clientId: "q1", data: JSON.stringify(quickCard("q1", { name: "Kept" })) });
    // Another user's card with the same id isn't the caller's.
    await db.insert(savedQuickCards).values({ userId: "b", clientId: "q2", data: "{}" });
    const huge = quickCard("big", { textLower: "x".repeat(MAX_SAVED_QUICK_CARD_BYTES) });
    const { restored, skipped } = await restoreOwnSqlTools(
      db,
      "a",
      [
        { key: "quickCards", rows: [exported(quickCard("q1")), exported(quickCard("q2")), exported(quickCard("q2")), exported({ id: "q3" }), "junk", exported(quickCard("")), exported(huge)] },
        { key: "retiredTable", rows: [{}, {}] },
      ],
      NOW,
    );
    expect(restored).toEqual({ quickCards: 1 });
    expect(skipped).toEqual([
      { kind: "moreSavedWork", title: "Quick cards · 2 rows", reason: "Already in your account." },
      { kind: "moreSavedWork", title: "Quick cards · 3 rows", reason: "Not valid quick cards." },
      { kind: "moreSavedWork", title: "Quick cards · 1 row", reason: "Too large to save to your account." },
      { kind: "moreSavedWork", title: "retiredTable · 2 rows", reason: "This kind of saved work isn't in your account anymore." },
    ]);
    const mine = await db.select().from(savedQuickCards).where(eq(savedQuickCards.userId, "a"));
    expect(mine.map((r) => r.clientId).sort()).toEqual(["q1", "q2"]);
    expect(JSON.parse(mine.find((r) => r.clientId === "q1")!.data).name).toBe("Kept");
  });

  const material = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    kind: "lecture_transcript",
    title: `Lecture ${id}`,
    topic: "Tariffs",
    tags: ["econ"],
    text: "Tariffs raise consumer prices.",
    ...over,
  });
  const version = (id: string, materialId: string, replacedAt: number, over: Record<string, unknown> = {}) => ({
    id,
    materialId,
    kind: "lecture_transcript",
    title: `Old ${id}`,
    tags: [],
    text: "An earlier draft.",
    replacedAt,
    ...over,
  });
  const exportedMaterial = (data: unknown, versions: unknown[] = []) => ({ ...exported(data), versions });
  const materialRow = (userId: string, id: string, over: Record<string, unknown> = {}) => ({ userId, clientId: id, data: JSON.stringify(material(id, over)) });
  const versionRow = (userId: string, id: string, materialId: string, replacedAt = 1) => ({
    userId,
    clientId: id,
    materialId,
    data: JSON.stringify(version(id, materialId, replacedAt)),
  });

  it("exports each coach material with its own earlier versions, oldest first, and never another user's", async () => {
    const db = await freshDb();
    await db.insert(savedCoachMaterials).values([materialRow("a", "m1"), materialRow("a", "m2"), materialRow("b", "m3")]);
    await db.insert(savedCoachMaterialVersions).values([
      versionRow("a", "v1", "m1", 10),
      versionRow("a", "v2", "m1", 20),
      versionRow("b", "v3", "m1", 30),
      versionRow("a", "v4", "gone", 40),
    ]);
    const table = JSON.parse((await exportOwnSqlTool(db, "a", "coachMaterials", NOW))!.body);
    expect(table.moreSavedWork.coachMaterials.map((row: { clientId: string; versions: Array<{ id: string }> }) => [row.clientId, row.versions.map((v) => v.id)])).toEqual([
      ["m1", ["v1", "v2"]],
      ["m2", []],
    ]);
    expect(table.moreSavedWork.coachMaterials[0].versions[0]).toEqual(version("v1", "m1", 10));
    const all = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(all.moreSavedWork.coachMaterials[0].versions.map((v: { id: string }) => v.id)).toEqual(["v1", "v2"]);
    // Other tables don't grow a versions field.
    expect(Object.keys(all.moreSavedWork.quickCards)).toEqual([]);
    const [m1] = await db.select().from(savedCoachMaterials).where(eq(savedCoachMaterials.clientId, "m1"));
    const one = JSON.parse((await exportOwnSqlToolItem(db, "a", "coachMaterials", m1.id, NOW))!.body);
    expect(one.moreSavedWork.coachMaterials[0].versions.map((v: { id: string }) => v.id)).toEqual(["v1", "v2"]);
  });

  it("brings back coach materials with their earlier versions, under their own ids", async () => {
    const db = await freshDb();
    const { restored, skipped } = await restoreOwnSqlTools(
      db,
      "a",
      [{ key: "coachMaterials", rows: [exportedMaterial(material("m1"), [version("v1", "m1", 1_762_000_000_000), version("v2", "m1", 1_762_000_100_000)]), exportedMaterial(material("m2"))] }],
      NOW,
    );
    expect(restored).toEqual({ coachMaterials: 2, coachMaterialVersions: 2 });
    expect(skipped).toEqual([]);
    const materials = await db.select().from(savedCoachMaterials).orderBy(savedCoachMaterials.clientId);
    expect(materials.map((r) => [r.userId, r.clientId])).toEqual([
      ["a", "m1"],
      ["a", "m2"],
    ]);
    expect(JSON.parse(materials[0].data)).toEqual(material("m1"));
    expect(materials[0].createdAt).toEqual(new Date("2025-03-04T05:06:07.000Z"));
    const versions = await db.select().from(savedCoachMaterialVersions).orderBy(savedCoachMaterialVersions.clientId);
    expect(versions.map((r) => [r.userId, r.clientId, r.materialId])).toEqual([
      ["a", "v1", "m1"],
      ["a", "v2", "m1"],
    ]);
    expect(JSON.parse(versions[0].data)).toEqual(version("v1", "m1", 1_762_000_000_000));
    // A version's createdAt is when it was replaced (whole seconds in D1); updatedAt is the restore.
    expect(versions[0].createdAt).toEqual(new Date(1_762_000_000_000));
    expect(versions[0].updatedAt).toEqual(NOW);
  });

  it("never overwrites a material or version still in the account, fills a kept material's missing versions, and skips bad ones with a reason", async () => {
    const db = await freshDb();
    await db.insert(savedCoachMaterials).values(materialRow("a", "m1", { title: "Kept" }));
    await db.insert(savedCoachMaterialVersions).values(versionRow("a", "v1", "m1"));
    // Another user's material and version with the same ids aren't the caller's.
    await db.insert(savedCoachMaterials).values(materialRow("b", "m2"));
    await db.insert(savedCoachMaterialVersions).values(versionRow("b", "v9", "m2"));
    const huge = material("big", { text: "x".repeat(MAX_SAVED_COACH_MATERIAL_BYTES) });
    const many = Array.from({ length: MAX_VERSIONS_PER_MATERIAL + 2 }, (_, i) => version(`n${i}`, "m3", 1000 + i));
    const { restored, skipped } = await restoreOwnSqlTools(
      db,
      "a",
      [
        {
          key: "coachMaterials",
          rows: [
            // Kept material: v1 is already there, v2 fills a gap, v3 belongs to another material, "junk" isn't a version.
            exportedMaterial(material("m1"), [version("v1", "m1", 1), version("v2", "m1", 2), version("v3", "other", 3), "junk"]),
            exportedMaterial(material("m2"), [version("v9", "m2", 1)]),
            exportedMaterial(material("m3"), many),
            exportedMaterial(material("bad", { title: " " }), [version("v5", "bad", 1)]),
            exportedMaterial(huge, [version("v6", "big", 1), version("v7", "big", 2)]),
          ],
        },
      ],
      NOW,
    );
    expect(restored).toEqual({ coachMaterials: 2, coachMaterialVersions: 1 + 1 + MAX_VERSIONS_PER_MATERIAL });
    expect(skipped).toEqual([
      { kind: "moreSavedWork", title: "Coach materials · 1 row", reason: "Already in your account." },
      { kind: "moreSavedWork", title: "Coach materials · 1 row", reason: "Not valid coach materials." },
      { kind: "moreSavedWork", title: "Coach materials · 1 row", reason: "Too large to save to your account." },
      { kind: "moreSavedWork", title: "Coach material versions · 1 row", reason: "Already in your account." },
      { kind: "moreSavedWork", title: "Coach material versions · 2 rows", reason: "Not valid coach material versions." },
      { kind: "moreSavedWork", title: "Coach material versions · 2 rows", reason: `Older than the ${MAX_VERSIONS_PER_MATERIAL} versions a coach material keeps.` },
      { kind: "moreSavedWork", title: "Coach material versions · 3 rows", reason: "Their coach material wasn't restored." },
    ]);
    const mine = await db.select().from(savedCoachMaterials).where(eq(savedCoachMaterials.userId, "a"));
    expect(mine.map((r) => r.clientId).sort()).toEqual(["m1", "m2", "m3"]);
    expect(JSON.parse(mine.find((r) => r.clientId === "m1")!.data).title).toBe("Kept");
    const myVersions = await db.select().from(savedCoachMaterialVersions).where(eq(savedCoachMaterialVersions.userId, "a"));
    const ids = myVersions.map((r) => r.clientId);
    expect(ids).toEqual(expect.arrayContaining(["v1", "v2", "v9"]));
    // The newest versions are kept; the two oldest of m3 are dropped.
    expect(ids).not.toEqual(expect.arrayContaining(["n0"]));
    expect(ids).not.toContain("n1");
    expect(ids).toContain(`n${MAX_VERSIONS_PER_MATERIAL + 1}`);
    expect(ids).not.toContain("v3");
    expect(ids).not.toContain("v5");
    expect(ids).not.toContain("v6");
    expect(myVersions.find((r) => r.clientId === "v9")!.materialId).toBe("m2");
  });

  it("round-trips a coach material through one row's Export: a deleted one comes back once, with its versions", async () => {
    const db = await freshDb();
    await db.insert(savedCoachMaterials).values(materialRow("a", "m1"));
    await db.insert(savedCoachMaterialVersions).values([versionRow("a", "v1", "m1", 1_000), versionRow("a", "v2", "m1", 2_000)]);
    const [row] = await db.select().from(savedCoachMaterials);
    const file = parseRestoreFile(JSON.parse((await exportOwnSqlToolItem(db, "a", "coachMaterials", row.id, NOW))!.body));
    if (!file.ok) throw new Error(file.error);
    // Deleting a material deletes its versions too, as DELETE /api/coach-materials/[materialId] does.
    await db.delete(savedCoachMaterials);
    await db.delete(savedCoachMaterialVersions);
    const first = await restoreOwnSavedData(db, "a", file.entries, { now: NOW, moreSavedWork: file.moreSavedWork });
    expect(first.restoredMoreSavedWork).toEqual({ coachMaterials: 1, coachMaterialVersions: 2 });
    expect(JSON.parse((await db.select().from(savedCoachMaterials))[0].data)).toEqual(material("m1"));
    expect((await db.select().from(savedCoachMaterialVersions)).map((r) => r.clientId).sort()).toEqual(["v1", "v2"]);
    const again = await restoreOwnSavedData(db, "a", file.entries, { now: NOW, moreSavedWork: file.moreSavedWork });
    expect(again.restoredMoreSavedWork).toEqual({});
    expect(again.skipped).toEqual([
      { kind: "moreSavedWork", title: "Coach materials · 1 row", reason: "Already in your account." },
      { kind: "moreSavedWork", title: "Coach material versions · 2 rows", reason: "Already in your account." },
    ]);
  });

  const persona = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    name: `Persona ${id}`,
    notes: "Fast, aggressive, runs a K.",
    shared: false,
    createdAt: 1_762_000_000_000,
    updatedAt: 1_762_000_000_500,
    ...over,
  });

  const tournamentResult = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    teamId: "Lexington AB",
    tournamentName: "Glenbrooks",
    date: "2026-11-21",
    division: "Varsity",
    bidLevel: 2,
    finish: "quarterfinalist",
    prelimWins: 5,
    prelimLosses: 2,
    ...over,
  });

  it("brings back tournament results under their own ids, never overwriting one still in the account", async () => {
    const db = await freshDb();
    await db.insert(savedTournamentResults).values({ userId: "a", clientId: "t1", data: JSON.stringify(tournamentResult("t1", { teamId: "Kept" })) });
    // Another user's result with the same id isn't the caller's.
    await db.insert(savedTournamentResults).values({ userId: "b", clientId: "t2", data: JSON.stringify(tournamentResult("t2")) });
    const huge = tournamentResult("big", { tournamentName: "x".repeat(MAX_SAVED_TOURNAMENT_RESULT_BYTES) });
    const { restored, skipped } = await restoreOwnSqlTools(
      db,
      "a",
      [
        {
          key: "tournamentResults",
          rows: [exported(tournamentResult("t1")), exported(tournamentResult("t2")), exported(tournamentResult("t3", { finish: "winner" })), exported(huge)],
        },
      ],
      NOW,
    );
    expect(restored).toEqual({ tournamentResults: 1 });
    expect(skipped).toEqual([
      { kind: "moreSavedWork", title: "Tournament results · 1 row", reason: "Already in your account." },
      { kind: "moreSavedWork", title: "Tournament results · 1 row", reason: "Not valid tournament results." },
      { kind: "moreSavedWork", title: "Tournament results · 1 row", reason: "Too large to save to your account." },
    ]);
    const mine = await db.select().from(savedTournamentResults).where(eq(savedTournamentResults.userId, "a")).orderBy(savedTournamentResults.clientId);
    expect(mine.map((r) => [r.clientId, JSON.parse(r.data).teamId])).toEqual([
      ["t1", "Kept"],
      ["t2", "Lexington AB"],
    ]);
    expect(mine[1].createdAt).toEqual(new Date("2025-03-04T05:06:07.000Z"));
  });

  it("round-trips a tournament result through one row's Export: a deleted one comes back once", async () => {
    const db = await freshDb();
    const [row] = await db.insert(savedTournamentResults).values({ userId: "a", clientId: "t1", data: JSON.stringify(tournamentResult("t1")) }).returning();
    const file = parseRestoreFile(JSON.parse((await exportOwnSqlToolItem(db, "a", "tournamentResults", row.id, NOW))!.body));
    if (!file.ok) throw new Error(file.error);
    await db.delete(savedTournamentResults);
    const first = await restoreOwnSavedData(db, "a", file.entries, { now: NOW, moreSavedWork: file.moreSavedWork });
    expect(first.restoredMoreSavedWork).toEqual({ tournamentResults: 1 });
    const [back] = await db.select().from(savedTournamentResults);
    expect(JSON.parse(back.data)).toEqual(tournamentResult("t1"));
    const again = await restoreOwnSavedData(db, "a", file.entries, { now: NOW, moreSavedWork: file.moreSavedWork });
    expect(again.restoredMoreSavedWork).toEqual({});
    expect(again.skipped).toEqual([{ kind: "moreSavedWork", title: "Tournament results · 1 row", reason: "Already in your account." }]);
  });

  it("brings back opponent personas under their own ids, always private so a restore never republishes one", async () => {
    const db = await freshDb();
    const { restored, skipped } = await restoreOwnSqlTools(
      db,
      "a",
      [{ key: "customOpponentPersonas", rows: [exported(persona("p1", { shared: true })), exported(persona("p2"))] }],
      NOW,
    );
    expect(restored).toEqual({ customOpponentPersonas: 2 });
    expect(skipped).toEqual([]);
    const rows = await db.select().from(savedCustomOpponentPersonas).orderBy(savedCustomOpponentPersonas.clientId);
    expect(rows.map((r) => [r.userId, r.clientId, r.shared])).toEqual([
      ["a", "p1", false],
      ["a", "p2", false],
    ]);
    // The record's own flag is cleared too, so the device that adopts it doesn't push it back as shared.
    expect(JSON.parse(rows[0].data)).toEqual(persona("p1", { shared: false }));
    expect(rows[0].createdAt).toEqual(new Date("2025-03-04T05:06:07.000Z"));
    expect(rows[0].updatedAt).toEqual(NOW);
  });

  it("never overwrites a persona still in the account, and skips invalid or oversized ones with a reason", async () => {
    const db = await freshDb();
    await db.insert(savedCustomOpponentPersonas).values({ userId: "a", clientId: "p1", shared: true, data: JSON.stringify(persona("p1", { name: "Kept", shared: true })) });
    // Another user's persona with the same id isn't the caller's.
    await db.insert(savedCustomOpponentPersonas).values({ userId: "b", clientId: "p2", shared: true, data: JSON.stringify(persona("p2", { shared: true })) });
    const huge = persona("big", { notes: "x".repeat(MAX_SAVED_CUSTOM_OPPONENT_PERSONA_BYTES) });
    const { restored, skipped } = await restoreOwnSqlTools(
      db,
      "a",
      [
        {
          key: "customOpponentPersonas",
          rows: [exported(persona("p1")), exported(persona("p2")), exported(persona("p2")), exported(persona("p3", { notes: "" })), exported({ id: "p4" }), exported(huge)],
        },
      ],
      NOW,
    );
    expect(restored).toEqual({ customOpponentPersonas: 1 });
    expect(skipped).toEqual([
      { kind: "moreSavedWork", title: "Opponent personas · 2 rows", reason: "Already in your account." },
      { kind: "moreSavedWork", title: "Opponent personas · 2 rows", reason: "Not valid opponent personas." },
      { kind: "moreSavedWork", title: "Opponent personas · 1 row", reason: "Too large to save to your account." },
    ]);
    const kept = (await db.select().from(savedCustomOpponentPersonas).where(eq(savedCustomOpponentPersonas.userId, "a"))).find((r) => r.clientId === "p1")!;
    // The row still in the account keeps its name and its shared flag.
    expect([JSON.parse(kept.data).name, kept.shared]).toEqual(["Kept", true]);
    const theirs = (await db.select().from(savedCustomOpponentPersonas).where(eq(savedCustomOpponentPersonas.userId, "b")))[0];
    expect(theirs.shared).toBe(true);
  });

  it("round-trips a persona through the table's own Export: a deleted one comes back once, unshared", async () => {
    const db = await freshDb();
    await db.insert(savedCustomOpponentPersonas).values({ userId: "a", clientId: "p1", shared: true, data: JSON.stringify(persona("p1", { shared: true })) });
    const file = parseRestoreFile(JSON.parse((await exportOwnSqlTool(db, "a", "customOpponentPersonas", NOW))!.body));
    if (!file.ok) throw new Error(file.error);
    await db.delete(savedCustomOpponentPersonas);
    const first = await restoreOwnSavedData(db, "a", file.entries, { now: NOW, moreSavedWork: file.moreSavedWork });
    expect(first.restoredMoreSavedWork).toEqual({ customOpponentPersonas: 1 });
    const [back] = await db.select().from(savedCustomOpponentPersonas);
    expect(back.shared).toBe(false);
    expect(JSON.parse(back.data)).toEqual(persona("p1", { shared: false }));
    const again = await restoreOwnSavedData(db, "a", file.entries, { now: NOW, moreSavedWork: file.moreSavedWork });
    expect(again.restoredMoreSavedWork).toEqual({});
    expect(again.skipped).toEqual([{ kind: "moreSavedWork", title: "Opponent personas · 1 row", reason: "Already in your account." }]);
  });

  const strategy = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    matchupId: "m-7",
    recommendation: { recommendedCase: null, caseRankings: [], judgeAdaptationNotes: ["Slow down"], riskLevel: "low", riskFactors: [] },
    generatedAt: 1_762_000_000_000,
    ...over,
  });
  const outcomeChart = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    roundId: "12",
    result: {
      argumentAssessments: [{ rowIndex: 0, counselRole: "Policy Counsel", likelyResponsePath: "Turn", clashEstimate: "High" }],
      overallClashSummary: "Close round.",
    },
    generatedAt: 1_762_000_000_000,
    ...over,
  });

  it("brings back strategies and outcome charts under their own ids, filling matchup_id and round_id from the record", async () => {
    const db = await freshDb();
    await db.insert(savedStrategyRecommendations).values({ userId: "a", clientId: "s1", matchupId: "m-kept", data: JSON.stringify(strategy("s1", { matchupId: "m-kept" })) });
    // Another user's rows with the same ids aren't the caller's.
    await db.insert(savedStrategyRecommendations).values({ userId: "b", clientId: "s2", matchupId: "m-b", data: "{}" });
    await db.insert(savedCounselPanelAssessments).values({ userId: "b", clientId: "o1", roundId: "9", data: "{}" });
    const { restored, skipped } = await restoreOwnSqlTools(
      db,
      "a",
      [
        {
          key: "strategyRecommendations",
          rows: [
            exported(strategy("s1")),
            exported(strategy("s2")),
            exported(strategy("s3", { matchupId: " " })),
            exported(strategy("s4", { generatedAt: "today" })),
            exported(strategy("big", { recommendation: { ...strategy("x").recommendation, riskFactors: ["x".repeat(200_000)] } })),
          ],
        },
        { key: "counselPanelAssessments", rows: [exported(outcomeChart("o1")), exported(outcomeChart("o2", { result: { argumentAssessments: [], overallClashSummary: "" } }))] },
      ],
      NOW,
    );
    expect(restored).toEqual({ strategyRecommendations: 1, counselPanelAssessments: 1 });
    expect(skipped).toEqual([
      { kind: "moreSavedWork", title: "Strategies · 1 row", reason: "Already in your account." },
      { kind: "moreSavedWork", title: "Strategies · 2 rows", reason: "Not valid strategies." },
      { kind: "moreSavedWork", title: "Strategies · 1 row", reason: "Too large to save to your account." },
      { kind: "moreSavedWork", title: "Outcome charts · 1 row", reason: "Not valid outcome charts." },
    ]);
    const strategies = await db.select().from(savedStrategyRecommendations).where(eq(savedStrategyRecommendations.userId, "a"));
    expect(strategies.map((r) => [r.clientId, r.matchupId]).sort()).toEqual([
      ["s1", "m-kept"],
      ["s2", "m-7"],
    ]);
    const back = strategies.find((r) => r.clientId === "s2")!;
    expect(JSON.parse(back.data)).toEqual(strategy("s2"));
    expect(back.createdAt).toEqual(new Date("2025-03-04T05:06:07.000Z"));
    expect(back.updatedAt).toEqual(NOW);
    const charts = await db.select().from(savedCounselPanelAssessments).where(eq(savedCounselPanelAssessments.userId, "a"));
    expect(charts.map((r) => [r.clientId, r.roundId])).toEqual([["o1", "12"]]);
    expect(JSON.parse(charts[0].data)).toEqual(outcomeChart("o1"));
  });

  it("round-trips strategies and outcome charts through Export all: deleted rows come back once", async () => {
    const db = await freshDb();
    await db.insert(savedStrategyRecommendations).values({ userId: "a", clientId: "s1", matchupId: "m-7", data: JSON.stringify(strategy("s1")) });
    await db.insert(savedCounselPanelAssessments).values({ userId: "a", clientId: "o1", roundId: "12", data: JSON.stringify(outcomeChart("o1")) });
    const file = parseRestoreFile(JSON.parse((await exportAllOwnSavedData(db, "a")).body));
    if (!file.ok) throw new Error(file.error);
    await db.delete(savedStrategyRecommendations);
    await db.delete(savedCounselPanelAssessments);
    const first = await restoreOwnSavedData(db, "a", file.entries, { now: NOW, moreSavedWork: file.moreSavedWork });
    expect(first.restoredMoreSavedWork).toEqual({ strategyRecommendations: 1, counselPanelAssessments: 1 });
    expect((await db.select().from(savedStrategyRecommendations)).map((r) => [r.userId, r.clientId, r.matchupId])).toEqual([["a", "s1", "m-7"]]);
    expect((await db.select().from(savedCounselPanelAssessments)).map((r) => [r.userId, r.clientId, r.roundId])).toEqual([["a", "o1", "12"]]);
    const again = await restoreOwnSavedData(db, "a", file.entries, { now: NOW, moreSavedWork: file.moreSavedWork });
    expect(again.restoredMoreSavedWork).toEqual({});
    expect(again.skipped).toEqual([
      { kind: "moreSavedWork", title: "Strategies · 1 row", reason: "Already in your account." },
      { kind: "moreSavedWork", title: "Outcome charts · 1 row", reason: "Already in your account." },
    ]);
  });

  const sprint = (id: string, over: Record<string, unknown> = {}) => ({ id, topic: "Tariffs", title: "Neg prep", scheduledDayKey: "2026-12-01", createdAt: 1_762_000_000_000, ...over });
  const comment = (id: string, over: Record<string, unknown> = {}) => ({ id, dayKey: "2026-11-27", authorId: "contrib-a", text: "Great warrant.", postedAt: 1_762_000_000_000, ...over });

  it("brings back topic sprints and best-card comments under their own ids, filling topic and day_key from the record", async () => {
    const db = await freshDb();
    await db.insert(savedSprintSessions).values({ userId: "a", clientId: "s1", topic: "Kept", data: JSON.stringify(sprint("s1", { topic: "Kept" })) });
    // Another user's rows with the same ids aren't the caller's.
    await db.insert(savedSprintSessions).values({ userId: "b", clientId: "s2", topic: "Other", data: "{}" });
    await db.insert(savedDailyBestCardComments).values({ userId: "b", clientId: "c1", dayKey: "2026-01-01", data: "{}" });
    const { restored, skipped } = await restoreOwnSqlTools(
      db,
      "a",
      [
        {
          key: "sprintSessions",
          rows: [
            exported(sprint("s1")),
            exported(sprint("s2")),
            exported(sprint("s2")),
            exported(sprint("s3", { scheduledDayKey: "tomorrow" })),
            exported(sprint("s4", { topic: " " })),
            exported(sprint("big", { extra: "x".repeat(MAX_SAVED_SPRINT_SESSION_BYTES) })),
          ],
        },
        {
          key: "dailyBestCardComments",
          rows: [
            exported(comment("c1")),
            exported(comment("c2", { postedAt: "now" })),
            exported(comment("big", { extra: "x".repeat(MAX_SAVED_DAILY_BEST_CARD_COMMENT_BYTES) })),
          ],
        },
      ],
      NOW,
    );
    expect(restored).toEqual({ sprintSessions: 1, dailyBestCardComments: 1 });
    expect(skipped).toEqual([
      { kind: "moreSavedWork", title: "Topic sprints · 2 rows", reason: "Already in your account." },
      { kind: "moreSavedWork", title: "Topic sprints · 2 rows", reason: "Not valid topic sprints." },
      { kind: "moreSavedWork", title: "Topic sprints · 1 row", reason: "Too large to save to your account." },
      { kind: "moreSavedWork", title: "Best-card comments · 1 row", reason: "Not valid best-card comments." },
      { kind: "moreSavedWork", title: "Best-card comments · 1 row", reason: "Too large to save to your account." },
    ]);
    const sprints = await db.select().from(savedSprintSessions).where(eq(savedSprintSessions.userId, "a"));
    expect(sprints.map((r) => [r.clientId, r.topic]).sort()).toEqual([
      ["s1", "Kept"],
      ["s2", "Tariffs"],
    ]);
    const back = sprints.find((r) => r.clientId === "s2")!;
    expect(JSON.parse(back.data)).toEqual(sprint("s2"));
    expect(back.createdAt).toEqual(new Date("2025-03-04T05:06:07.000Z"));
    expect(back.updatedAt).toEqual(NOW);
    const comments = await db.select().from(savedDailyBestCardComments).where(eq(savedDailyBestCardComments.userId, "a"));
    expect(comments.map((r) => [r.clientId, r.dayKey])).toEqual([["c1", "2026-11-27"]]);
    expect(JSON.parse(comments[0].data)).toEqual(comment("c1"));
  });

  it("round-trips topic sprints and best-card comments through Export all: deleted rows come back once", async () => {
    const db = await freshDb();
    await db.insert(savedSprintSessions).values({ userId: "a", clientId: "s1", topic: "Tariffs", data: JSON.stringify(sprint("s1")) });
    await db.insert(savedDailyBestCardComments).values({ userId: "a", clientId: "c1", dayKey: "2026-11-27", data: JSON.stringify(comment("c1")) });
    const file = parseRestoreFile(JSON.parse((await exportAllOwnSavedData(db, "a")).body));
    if (!file.ok) throw new Error(file.error);
    await db.delete(savedSprintSessions);
    await db.delete(savedDailyBestCardComments);
    const first = await restoreOwnSavedData(db, "a", file.entries, { now: NOW, moreSavedWork: file.moreSavedWork });
    expect(first.restoredMoreSavedWork).toEqual({ sprintSessions: 1, dailyBestCardComments: 1 });
    expect((await db.select().from(savedSprintSessions)).map((r) => [r.userId, r.clientId, r.topic])).toEqual([["a", "s1", "Tariffs"]]);
    expect((await db.select().from(savedDailyBestCardComments)).map((r) => [r.userId, r.clientId, r.dayKey])).toEqual([["a", "c1", "2026-11-27"]]);
    const again = await restoreOwnSavedData(db, "a", file.entries, { now: NOW, moreSavedWork: file.moreSavedWork });
    expect(again.restoredMoreSavedWork).toEqual({});
    expect(again.skipped.map((s) => s.title).sort()).toEqual(["Best-card comments · 1 row", "Topic sprints · 1 row"]);
  });

  it("brings back briefings under their roundId, never overwriting one still in the account", async () => {
    const db = await freshDb();
    await db.insert(savedRoundPairings).values({ userId: "a", clientId: "r1", data: JSON.stringify(pairing("r1", { room: "Kept" })) });
    // Another user's pairing with the same id isn't the caller's.
    await db.insert(savedRoundPairings).values({ userId: "b", clientId: "r2", data: "{}" });
    const huge = pairing("big", { room: "x".repeat(MAX_SAVED_ROUND_PAIRING_BYTES) });
    const { restored, skipped } = await restoreOwnSqlTools(
      db,
      "a",
      [
        {
          key: "roundPairings",
          rows: [
            exported(pairing("r1")),
            exported(pairing("r2")),
            exported(pairing("r3", { side: "both" })),
            exported({ roundId: "r4" }),
            exported(pairing(" ")),
            exported(huge),
          ],
        },
      ],
      NOW,
    );
    expect(restored).toEqual({ roundPairings: 1 });
    expect(skipped).toEqual([
      { kind: "moreSavedWork", title: "Briefings · 1 row", reason: "Already in your account." },
      { kind: "moreSavedWork", title: "Briefings · 3 rows", reason: "Not valid briefings." },
      { kind: "moreSavedWork", title: "Briefings · 1 row", reason: "Too large to save to your account." },
    ]);
    const mine = await db.select().from(savedRoundPairings).where(eq(savedRoundPairings.userId, "a"));
    expect(mine.map((r) => r.clientId).sort()).toEqual(["r1", "r2"]);
    expect(JSON.parse(mine.find((r) => r.clientId === "r1")!.data).room).toBe("Kept");
    const back = mine.find((r) => r.clientId === "r2")!;
    expect(JSON.parse(back.data)).toEqual(pairing("r2"));
    expect(back.createdAt).toEqual(new Date("2025-03-04T05:06:07.000Z"));
    expect(back.updatedAt).toEqual(NOW);
  });

  it("round-trips a briefing through the table's own Export", async () => {
    const db = await freshDb();
    await db.insert(savedRoundPairings).values({ userId: "a", clientId: "r1", data: JSON.stringify(pairing("r1")) });
    const file = parseRestoreFile(JSON.parse((await exportOwnSqlTool(db, "a", "roundPairings", NOW))!.body));
    if (!file.ok) throw new Error(file.error);
    await db.delete(savedRoundPairings);
    const first = await restoreOwnSavedData(db, "a", file.entries, { now: NOW, moreSavedWork: file.moreSavedWork });
    expect(first.restoredMoreSavedWork).toEqual({ roundPairings: 1 });
    expect(JSON.parse((await db.select().from(savedRoundPairings))[0].data)).toEqual(pairing("r1"));
    const again = await restoreOwnSavedData(db, "a", file.entries, { now: NOW, moreSavedWork: file.moreSavedWork });
    expect(again.restoredMoreSavedWork).toEqual({});
    expect(again.skipped).toEqual([{ kind: "moreSavedWork", title: "Briefings · 1 row", reason: "Already in your account." }]);
  });

  it("doesn't treat an inherited key such as toString as a restorable table", async () => {
    const db = await freshDb();
    const { restored, skipped } = await restoreOwnSqlTools(db, "a", [{ key: "toString", rows: [{}] }], NOW);
    expect(restored).toEqual({});
    expect(skipped).toEqual([{ kind: "moreSavedWork", title: "toString · 1 row", reason: "This kind of saved work isn't in your account anymore." }]);
  });

  it("writes hundreds of rows in batches", async () => {
    const db = await freshDb();
    const rows = Array.from({ length: 250 }, (_, i) => exported(learnCard(`c${i}`)));
    const { restored } = await restoreOwnSqlTools(db, "a", [{ key: "learnCards", rows }], NOW);
    expect(restored).toEqual({ learnCards: 250 });
    expect(await db.select().from(savedLearnCards)).toHaveLength(250);
  });

  it("round-trips Export all and one row's Export: deleted cards come back, and a second restore adds nothing", async () => {
    const db = await freshDb();
    await db.insert(savedQuickCards).values({ userId: "a", clientId: "q1", data: JSON.stringify(quickCard("q1")) });
    await db.insert(savedLearnCards).values({ userId: "a", clientId: "c1", data: JSON.stringify(learnCard("c1")) });
    const archive = JSON.parse((await exportAllOwnSavedData(db, "a")).body);
    const single = JSON.parse((await exportOwnSqlTool(db, "a", "learnCards", NOW))!.body);
    await db.delete(savedQuickCards);
    await db.delete(savedLearnCards);

    const parsed = parseRestoreFile(archive);
    if (!parsed.ok) throw new Error(parsed.error);
    const first = await restoreOwnSavedData(db, "a", parsed.entries, { now: NOW, toolRecords: parsed.toolRecords, moreSavedWork: parsed.moreSavedWork });
    expect(first.restoredMoreSavedWork).toEqual({ quickCards: 1, learnCards: 1 });
    expect(JSON.parse((await db.select().from(savedQuickCards))[0].data)).toEqual(quickCard("q1"));

    const again = await restoreOwnSavedData(db, "a", parsed.entries, { now: NOW, toolRecords: parsed.toolRecords, moreSavedWork: parsed.moreSavedWork });
    expect(again.restoredMoreSavedWork).toEqual({});
    expect(again.skipped.map((s) => s.title).sort()).toEqual(["Flashcards · 1 row", "Quick cards · 1 row"]);

    await db.delete(savedLearnCards);
    const one = parseRestoreFile(single);
    if (!one.ok) throw new Error(one.error);
    const report = await restoreOwnSavedData(db, "a", one.entries, { now: NOW, moreSavedWork: one.moreSavedWork });
    expect(report.restoredMoreSavedWork).toEqual({ learnCards: 1 });
  });
});
