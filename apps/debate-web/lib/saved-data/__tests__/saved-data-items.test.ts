/** @fileoverview Per-item list/delete of saved work, against in-memory SQLite. */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { documents, practiceVsAiDebates, savedCustomOpponentPersonas, savedLearnCards, savedQuickCards, savedStrategyRecommendations, savedDrillSets, savedFlows, savedJudgeDecisions, savedRounds, savedSpeechSendLog, savedToolRecords, savedWordCountRounds, user } from "../../database/schema";
import { SAVED_SQL_TOOLS } from "../saved-data";
import { derivedTitleRowFilter, derivedTitleRowWords, exportOwnSavedKind, exportOwnSqlTool, exportOwnSqlTools, DRILL_SETS_HREF, EXPORT_MAX_ITEMS, exportOwnToolBundle, exportOwnToolCollection, exportOwnToolCollections, exportOwnToolRecords, TOOL_RECORD_EXPORT_PAGE_SIZE, JUDGE_DECISIONS_HREF, SPEECHES_HREF, WORD_COUNT_HREF, judgeDecisionTitle, speechSendTitle, EXPORT_PAGE_SIZE, MAX_ITEMS, deleteOwnSavedItem, drillSetTitle, exportAllOwnSavedData, exportOwnSavedItem, isDeletableItemKind, isItemKind, listOwnSavedItems, listOwnSavedItemsPage, MAX_TITLE_QUERY_WORDS, titleContains, titleMatchesQuery, titleQueryWords, wordCountRoundTitle, WORD_COUNT_TITLE_ROUND_ID_MAX } from "../saved-data-items";

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b")]);
  return db;
}

describe("saved item management", () => {
  it("lists only the caller's rows, newest first, skipping folders", async () => {
    const db = await freshDb();
    await db.insert(documents).values([
      { title: "Old", userId: "a", updatedAt: new Date("2024-01-01") },
      { title: "New", userId: "a", updatedAt: new Date("2024-02-01") },
      { title: "Folder", userId: "a", isFolder: true },
      { title: "Theirs", userId: "b" },
    ]);
    const items = await listOwnSavedItems(db, "a", "docs");
    expect(items.map((i) => i.title)).toEqual(["New", "Old"]);
    expect(items[0].href).toBe(`/reason-editor?doc=${items[0].id}`);
  });

  it("falls back to a placeholder title for unlabeled flows", async () => {
    const db = await freshDb();
    await db.insert(savedFlows).values({ userId: "a", clientId: 7, data: "{}" });
    expect(await listOwnSavedItems(db, "a", "flows")).toMatchObject([{ id: 7, title: "Untitled flow", href: "/debate?flowId=7" }]);
  });

  it("links rounds to the ?roundId= deep link", async () => {
    const db = await freshDb();
    await db.insert(savedRounds).values([
      { userId: "a", clientId: 9, label: "Finals", data: "{}" },
      { userId: "a", clientId: 11, data: "{}", updatedAt: new Date(2020, 0, 1) },
      { userId: "b", clientId: 10, data: "{}" },
    ]);
    expect(await listOwnSavedItems(db, "a", "rounds")).toMatchObject([
      { id: 9, title: "Finals", href: "/debate?roundId=9" },
      { id: 11, title: "Untitled round", href: "/debate?roundId=11" },
    ]);
  });

  it("links practice debates to the Debate History deep link", async () => {
    const db = await freshDb();
    await db.insert(practiceVsAiDebates).values({ userId: "a", topic: "Tariffs", botName: "Bot", data: "{}" });
    const [item] = await listOwnSavedItems(db, "a", "practiceRounds");
    expect(item.href).toBe(`/practice/versus-ai?debate=${item.id}`);
  });

  it("links saved rounds to the debate page by their local id", async () => {
    const db = await freshDb();
    await db.insert(savedRounds).values({ userId: "a", clientId: 9, data: "{}" });
    expect(await listOwnSavedItems(db, "a", "rounds")).toMatchObject([{ id: 9, title: "Untitled round", href: "/debate?roundId=9" }]);
  });

  it("deletes own rows and refuses another user's or a missing row", async () => {
    const db = await freshDb();
    await db.insert(savedFlows).values([
      { userId: "a", clientId: 1, data: "{}" },
      { userId: "b", clientId: 1, data: "{}" },
    ]);
    expect(await deleteOwnSavedItem(db, "a", "flows", 1)).toBe(true);
    expect(await deleteOwnSavedItem(db, "a", "flows", 1)).toBe(false);
    expect(await listOwnSavedItems(db, "b", "flows")).toHaveLength(1);
  });

  it("pages through a kind with offset and reports whether more follow", async () => {
    const db = await freshDb();
    await db.insert(savedFlows).values([1, 2, 3, 4, 5].map((n) => ({ userId: "a", clientId: n, label: `F${n}`, data: "{}", updatedAt: new Date(2024, 0, n) })));
    const first = await listOwnSavedItemsPage(db, "a", "flows", 2, 0);
    expect(first.items.map((i) => i.title)).toEqual(["F5", "F4"]);
    expect(first.hasMore).toBe(true);
    const last = await listOwnSavedItemsPage(db, "a", "flows", 2, 4);
    expect(last).toMatchObject({ items: [{ title: "F1" }], hasMore: false });
    expect((await listOwnSavedItemsPage(db, "a", "flows", 5, 0)).hasMore).toBe(false);
    expect((await listOwnSavedItemsPage(db, "a", "flows", 2, 10)).items).toEqual([]);
  });

  it("filters by a case-insensitive title substring, only within the caller's rows", async () => {
    const db = await freshDb();
    await db.insert(documents).values([
      { title: "Aff Case", userId: "a" },
      { title: "Neg blocks", userId: "a" },
      { title: "aff frontlines", userId: "a" },
      { title: "AFF theirs", userId: "b" },
    ]);
    expect((await listOwnSavedItems(db, "a", "docs", MAX_ITEMS, 0, "AFF")).map((i) => i.title).sort()).toEqual(["Aff Case", "aff frontlines"]);
    expect(await listOwnSavedItems(db, "a", "docs", MAX_ITEMS, 0, "   ")).toHaveLength(3);
    expect(await listOwnSavedItems(db, "a", "docs", MAX_ITEMS, 0, "nothing")).toEqual([]);
  });

  it("matches %, _ and backslash in a search literally", async () => {
    const db = await freshDb();
    await db.insert(savedFlows).values([
      { userId: "a", clientId: 1, label: "50% tariffs", data: "{}" },
      { userId: "a", clientId: 2, label: "500 tariffs", data: "{}" },
      { userId: "a", clientId: 3, label: "a_b", data: "{}" },
      { userId: "a", clientId: 4, label: "axb", data: "{}" },
      { userId: "a", clientId: 5, label: "C:\\flows", data: "{}" },
    ]);
    const titles = async (q: string) => (await listOwnSavedItems(db, "a", "flows", MAX_ITEMS, 0, q)).map((i) => i.title);
    expect(await titles("0%")).toEqual(["50% tariffs"]);
    expect(await titles("a_b")).toEqual(["a_b"]);
    expect(await titles("\\")).toEqual(["C:\\flows"]);
    expect(titleContains(savedFlows.label, "")).toBeUndefined();
  });

  it("matches every word of a search, in any order, not the phrase", async () => {
    const db = await freshDb();
    await db.insert(documents).values([
      { title: "Aff Case Lexington", userId: "a", updatedAt: new Date(2024, 0, 3) },
      { title: "Lexington neg blocks", userId: "a", updatedAt: new Date(2024, 0, 2) },
      { title: "Case list", userId: "a", updatedAt: new Date(2024, 0, 1) },
    ]);
    const titles = async (q: string) => (await listOwnSavedItems(db, "a", "docs", MAX_ITEMS, 0, q)).map((i) => i.title);
    // "lexington aff" is not a substring of any title, but both words are in the first.
    expect(await titles("lexington aff")).toEqual(["Aff Case Lexington"]);
    expect(await titles("  CASE   aff ")).toEqual(["Aff Case Lexington"]);
    expect(await titles("lexington")).toEqual(["Aff Case Lexington", "Lexington neg blocks"]);
    expect(await titles("lexington zzz")).toEqual([]);
    // Literal wildcards per word.
    expect(await titles("aff %")).toEqual([]);
  });

  it("matches each word of a practice debate search in its topic or its opponent", async () => {
    const db = await freshDb();
    await db.insert(practiceVsAiDebates).values([
      { userId: "a", topic: "Tariffs", botName: "Lincoln", data: "{}", updatedAt: new Date(2024, 0, 2) },
      { userId: "a", topic: "Tariffs on steel", botName: "Socrates", data: "{}", updatedAt: new Date(2024, 0, 1) },
    ]);
    const titles = async (q: string) => (await listOwnSavedItems(db, "a", "practiceRounds", MAX_ITEMS, 0, q)).map((i) => i.title);
    expect(await titles("lincoln tariffs")).toEqual(["Tariffs"]);
    expect(await titles("steel socrates")).toEqual(["Tariffs on steel"]);
    expect(await titles("lincoln steel")).toEqual([]);
  });

  it("matches every word of a search in derived titles too", async () => {
    const db = await freshDb();
    await db.insert(savedWordCountRounds).values({ userId: "a", clientId: "lex-12", data: JSON.stringify({ roundId: "Lex 12", submittedSpeeches: [{}, {}] }) });
    await db.insert(savedSpeechSendLog).values({ userId: "a", clientId: "s-1", data: JSON.stringify({ preview: "1AC vs Lexington" }) });
    expect((await listOwnSavedItems(db, "a", "wordCountRounds", MAX_ITEMS, 0, "speeches lex")).map((i) => i.title)).toEqual(["Round Lex 12 · 2 speeches"]);
    expect(await listOwnSavedItems(db, "a", "wordCountRounds", MAX_ITEMS, 0, "lex 13")).toEqual([]);
    expect((await listOwnSavedItems(db, "a", "speeches", MAX_ITEMS, 0, "lexington 1ac")).map((i) => i.title)).toEqual(["1AC vs Lexington"]);
  });

  it("splits a search into lowercased, de-duplicated words, capped at MAX_TITLE_QUERY_WORDS", () => {
    expect(titleQueryWords("  Aff  case\tAFF ")).toEqual(["aff", "case"]);
    expect(titleQueryWords("   ")).toEqual([]);
    const many = Array.from({ length: MAX_TITLE_QUERY_WORDS + 3 }, (_, i) => `w${i}`);
    expect(titleQueryWords(many.join(" "))).toEqual(many.slice(0, MAX_TITLE_QUERY_WORDS));
    expect(titleMatchesQuery("Aff Case Lexington", "lexington AFF")).toBe(true);
    expect(titleMatchesQuery("Aff Case", "aff neg")).toBe(false);
    expect(titleMatchesQuery("anything", "")).toBe(true);
    expect(titleContains([savedFlows.label, savedFlows.label], " ")).toBeUndefined();
  });

  it("narrows a many-word search by its first MAX_TITLE_QUERY_WORDS words only", async () => {
    const db = await freshDb();
    await db.insert(practiceVsAiDebates).values({ userId: "a", topic: "a b c d e f g h", botName: "Bot", data: "{}" });
    // 50 one-letter words: only the first MAX_TITLE_QUERY_WORDS narrow the read.
    const query = Array.from({ length: 50 }, (_, i) => String.fromCharCode(97 + (i % 26)) + (i >= 26 ? "z" : "")).join(" ");
    expect((await listOwnSavedItems(db, "a", "practiceRounds", MAX_ITEMS, 0, query)).map((i) => i.title)).toEqual(["a b c d e f g h"]);
  });

  it("searches rounds by label and practice debates by topic or opponent", async () => {
    const db = await freshDb();
    await db.insert(savedRounds).values([
      { userId: "a", clientId: 1, label: "Octas vs Lincoln", data: "{}" },
      { userId: "a", clientId: 2, label: "Quarters", data: "{}" },
    ]);
    await db.insert(practiceVsAiDebates).values([
      { userId: "a", topic: "Tariffs", botName: "Socrates", data: "{}" },
      { userId: "a", topic: "Nuclear power", botName: "Lincoln", data: "{}" },
      { userId: "b", topic: "Lincoln", botName: "Bot", data: "{}" },
    ]);
    expect((await listOwnSavedItems(db, "a", "rounds", MAX_ITEMS, 0, "lincoln")).map((i) => i.id)).toEqual([1]);
    expect((await listOwnSavedItems(db, "a", "practiceRounds", MAX_ITEMS, 0, "lincoln")).map((i) => i.title)).toEqual(["Nuclear power"]);
    expect((await listOwnSavedItems(db, "a", "practiceRounds", MAX_ITEMS, 0, "tariff")).map((i) => i.title)).toEqual(["Tariffs"]);
  });

  it("pages through search results with hasMore", async () => {
    const db = await freshDb();
    await db.insert(savedFlows).values([1, 2, 3, 4].map((n) => ({ userId: "a", clientId: n, label: n % 2 ? `Aff ${n}` : `Neg ${n}`, data: "{}", updatedAt: new Date(2024, 0, n) })));
    await db.insert(savedFlows).values({ userId: "a", clientId: 5, label: "Aff 5", data: "{}", updatedAt: new Date(2024, 0, 5) });
    const first = await listOwnSavedItemsPage(db, "a", "flows", 2, 0, "aff");
    expect(first).toMatchObject({ hasMore: true });
    expect(first.items.map((i) => i.title)).toEqual(["Aff 5", "Aff 3"]);
    const second = await listOwnSavedItemsPage(db, "a", "flows", 2, 2, "aff");
    expect(second.items.map((i) => i.title)).toEqual(["Aff 1"]);
    expect(second.hasMore).toBe(false);
  });

  it("validates kinds", () => {
    expect(isItemKind("docs")).toBe(true);
    expect(isItemKind("drills")).toBe(true);
    expect(isItemKind("judgeDecisions")).toBe(true);
    expect(isItemKind("speeches")).toBe(true);
    expect(isItemKind("watchHistory")).toBe(false);
  });

  it("marks drill sets, word-count rounds, judge decisions and sent speeches read-only and every other kind deletable", () => {
    for (const kind of ["drills", "wordCountRounds", "judgeDecisions", "speeches"] as const) expect(isDeletableItemKind(kind)).toBe(false);
    for (const kind of ["docs", "flows", "rounds", "practiceRounds"] as const) expect(isDeletableItemKind(kind)).toBe(true);
  });
});

describe("derived-title search narrowing", () => {
  it("keeps only words the title can get from the stored row alone", () => {
    expect(derivedTitleRowWords("speeches", "Lexington 1AC tariffs")).toEqual(["lexington", "1ac", "tariffs"]);
    // Fixed title text ("Round", "drills", "wins", "Sent speech") and its fragments never narrow the read.
    expect(derivedTitleRowWords("drills", "round 3 drills aff s")).toEqual(["aff"]);
    expect(derivedTitleRowWords("judgeDecisions", "neg WINS first side tabula")).toEqual(["neg", "tabula"]);
    expect(derivedTitleRowWords("speeches", "sent speech")).toEqual([]);
    expect(derivedTitleRowWords("wordCountRounds", "word-count round speeches lex")).toEqual(["lex"]);
    // An all-digit word may be the count in "3 speeches" / "2 drills", but not in a judge decision or sent speech.
    expect(derivedTitleRowWords("wordCountRounds", "12 lex")).toEqual(["lex"]);
    expect(derivedTitleRowWords("drills", "12")).toEqual([]);
    expect(derivedTitleRowWords("speeches", "2024")).toEqual(["2024"]);
    // Words JSON writes differently ("quote", back\slash, non-ASCII, the clipping "…") are matched only in memory.
    expect(derivedTitleRowWords("speeches", '"quote" back\\slash café naïve clip… plain')).toEqual(["plain"]);
    expect(derivedTitleRowWords("speeches", "   ")).toEqual([]);
    expect(derivedTitleRowFilter("speeches", savedSpeechSendLog.data, "sent speech")).toBeUndefined();
    expect(derivedTitleRowFilter("speeches", savedSpeechSendLog.data, "tariffs")).toBeDefined();
  });

  it("finds the same rows as the in-memory match, reading only rows that hold every narrowing word", async () => {
    const db = await freshDb();
    const entry = (id: string, preview: string, text = preview) => JSON.stringify({ id, text, preview, atEnd: true, sentAt: 1 });
    await db.insert(savedSpeechSendLog).values([
      { userId: "a", clientId: "s1", data: entry("s1", "Tariffs raise prices"), updatedAt: new Date("2024-01-01") },
      { userId: "a", clientId: "s2", data: entry("s2", "Café \"quoted\" tariffs"), updatedAt: new Date("2024-02-01") },
      { userId: "a", clientId: "s3", data: entry("s3", "Unrelated 1AR"), updatedAt: new Date("2024-03-01") },
      { userId: "a", clientId: "s4", data: entry("s4", "", "   "), updatedAt: new Date("2024-04-01") },
      { userId: "b", clientId: "s5", data: entry("s5", "Tariffs theirs") },
    ]);
    const titles = async (q: string) => (await listOwnSavedItems(db, "a", "speeches", MAX_ITEMS, 0, q)).map((i) => i.title);
    expect(await titles("TARIFFS")).toEqual(['Café "quoted" tariffs', "Tariffs raise prices"]);
    // Words matched only in memory still find their rows.
    expect(await titles("café tariffs")).toEqual(['Café "quoted" tariffs']);
    expect(await titles('"quoted"')).toEqual(['Café "quoted" tariffs']);
    expect(await titles("sent")).toEqual(["Sent speech"]);
    expect(await titles("tariffs 1ar")).toEqual([]);
    // The narrowing is a SQL condition on the stored JSON.
    const narrowed = db.select({ id: savedSpeechSendLog.id }).from(savedSpeechSendLog).where(derivedTitleRowFilter("speeches", savedSpeechSendLog.data, "tariffs café")).toSQL();
    expect(narrowed.sql).toMatch(/like/i);
    expect(narrowed.params).toEqual(["%tariffs%"]);
  });

  it("narrows drill sets by their round id as well as the stored JSON", async () => {
    const db = await freshDb();
    const drills = (n: number) => JSON.stringify({ drills: Array.from({ length: n }, (_, i) => ({ id: `d${i}` })) });
    await db.insert(savedDrillSets).values([
      { userId: "a", clientId: "lex-quarters", data: drills(2), updatedAt: new Date("2024-01-01") },
      { userId: "a", clientId: "glenbrooks", data: drills(1), updatedAt: new Date("2024-02-01") },
    ]);
    const titles = async (q: string) => (await listOwnSavedItems(db, "a", "drills", MAX_ITEMS, 0, q)).map((i) => i.title);
    expect(await titles("LEX")).toEqual(["Round lex-quarters · 2 drills"]);
    expect(await titles("2 drills")).toEqual(["Round lex-quarters · 2 drills"]);
    expect(await titles("drill")).toEqual(["Round glenbrooks · 1 drill", "Round lex-quarters · 2 drills"]);
  });

  it("pages word-count rounds from SQL without a search, as the other derived kinds do", async () => {
    const db = await freshDb();
    await db.insert(savedWordCountRounds).values(
      [1, 2, 3].map((n) => ({ userId: "a", clientId: `r${n}`, data: JSON.stringify({ roundId: `R${n}`, submittedSpeeches: [] }), updatedAt: new Date(2024, 0, n) })),
    );
    const first = await listOwnSavedItemsPage(db, "a", "wordCountRounds", 2, 0);
    expect(first.items.map((i) => i.title)).toEqual(["Round R3 · 0 speeches", "Round R2 · 0 speeches"]);
    expect(first.hasMore).toBe(true);
    const second = await listOwnSavedItemsPage(db, "a", "wordCountRounds", 2, 2);
    expect(second.items.map((i) => i.title)).toEqual(["Round R1 · 0 speeches"]);
    expect(second.hasMore).toBe(false);
    expect((await listOwnSavedItems(db, "a", "wordCountRounds", MAX_ITEMS, 0, "r2 0")).map((i) => i.title)).toEqual(["Round R2 · 0 speeches"]);
  });
});

describe("saved drill sets", () => {
  const drillSet = (roundId: string, drills: number) => JSON.stringify({ roundId, sideKey: "aff", drills: Array.from({ length: drills }, (_, i) => ({ kind: "overview", prompt: `d${i}` })) });

  it("titles a drill set by its round and drill count, tolerating bad data", () => {
    expect(drillSetTitle("12", drillSet("12", 3))).toBe("Round 12 · 3 drills");
    expect(drillSetTitle("12", drillSet("12", 1))).toBe("Round 12 · 1 drill");
    expect(drillSetTitle("12", "not json")).toBe("Round 12");
    expect(drillSetTitle("12", "null")).toBe("Round 12");
    expect(drillSetTitle("", "{}")).toBe("Drill set");
  });

  it("lists only the caller's drill sets, newest first, opening the Drill Sets page", async () => {
    const db = await freshDb();
    await db.insert(savedDrillSets).values([
      { userId: "a", clientId: "1", data: drillSet("1", 2), updatedAt: new Date("2024-01-01") },
      { userId: "a", clientId: "2", data: drillSet("2", 4), updatedAt: new Date("2024-02-01") },
      { userId: "b", clientId: "3", data: drillSet("3", 1) },
    ]);
    const page = await listOwnSavedItemsPage(db, "a", "drills");
    expect(page.deletable).toBe(false);
    expect(page.hasMore).toBe(false);
    expect(page.items.map((i) => i.title)).toEqual(["Round 2 · 4 drills", "Round 1 · 2 drills"]);
    expect(page.items.map((i) => i.href)).toEqual(["/practice/debates?section=drills&drillSet=2", "/practice/debates?section=drills&drillSet=1"]);
    expect((await listOwnSavedItemsPage(db, "a", "flows")).deletable).toBe(true);
  });

  it("searches drill sets by the derived title and pages the matches", async () => {
    const db = await freshDb();
    await db.insert(savedDrillSets).values([
      { userId: "a", clientId: "10", data: drillSet("10", 2), updatedAt: new Date("2024-01-01") },
      { userId: "a", clientId: "11", data: drillSet("11", 1), updatedAt: new Date("2024-02-01") },
      { userId: "a", clientId: "12", data: drillSet("12", 3), updatedAt: new Date("2024-03-01") },
      { userId: "a", clientId: "20", data: drillSet("20", 2), updatedAt: new Date("2024-04-01") },
      { userId: "b", clientId: "13", data: drillSet("13", 1) },
    ]);
    // Regression: the query used to be ignored, so every drill set came back.
    const matches = await listOwnSavedItemsPage(db, "a", "drills", 50, 0, "round 1");
    expect(matches.items.map((i) => i.title)).toEqual(["Round 12 · 3 drills", "Round 11 · 1 drill", "Round 10 · 2 drills"]);
    expect((await listOwnSavedItemsPage(db, "a", "drills", 50, 0, "3 DRILLS")).items.map((i) => i.title)).toEqual(["Round 12 · 3 drills"]);
    expect((await listOwnSavedItemsPage(db, "a", "drills", 50, 0, "Round 13")).items).toEqual([]);
    const first = await listOwnSavedItemsPage(db, "a", "drills", 2, 0, "round 1");
    expect(first.items.map((i) => i.title)).toEqual(["Round 12 · 3 drills", "Round 11 · 1 drill"]);
    expect(first.hasMore).toBe(true);
    const second = await listOwnSavedItemsPage(db, "a", "drills", 2, 2, "round 1");
    expect(second.items.map((i) => i.title)).toEqual(["Round 10 · 2 drills"]);
    expect(second.hasMore).toBe(false);
    // A blank query still pages from SQL.
    expect((await listOwnSavedItemsPage(db, "a", "drills", 2, 0, "  ")).items.map((i) => i.title)).toEqual(["Round 20 · 2 drills", "Round 12 · 3 drills"]);
  });

  it("exports a drill set's parsed record by row id, and refuses another user's", async () => {
    const db = await freshDb();
    await db.insert(savedDrillSets).values([
      { userId: "a", clientId: "7", data: drillSet("7", 2) },
      { userId: "b", clientId: "8", data: drillSet("8", 1) },
    ]);
    const [mine] = await listOwnSavedItems(db, "a", "drills");
    const file = await exportOwnSavedItem(db, "a", "drills", mine.id);
    expect(file?.filename).toBe(`drills-${mine.id}-round-7-2-drills.json`);
    expect(JSON.parse(file!.body)).toMatchObject({ kind: "drills", roundId: "7", data: { roundId: "7", sideKey: "aff" } });
    const [theirs] = await listOwnSavedItems(db, "b", "drills");
    expect(await exportOwnSavedItem(db, "a", "drills", theirs.id)).toBeNull();
  });

  it("includes drill sets in the bulk export", async () => {
    const db = await freshDb();
    await db.insert(savedDrillSets).values({ userId: "a", clientId: "5", data: drillSet("5", 1) });
    const body = JSON.parse((await exportAllOwnSavedData(db, "a")).body);
    expect(body.drills).toMatchObject([{ roundId: "5", title: "Round 5 · 1 drill" }]);
  });
});

describe("saved word-count rounds", () => {
  const wcRound = (roundId: string, speeches: number) => JSON.stringify({ roundId, submittedSpeeches: Array.from({ length: speeches }, (_, i) => ({ id: `s${i}` })) });

  it("titles a round by its round id and speech count, tolerating bad data", () => {
    expect(wordCountRoundTitle(wcRound("r", 3))).toBe("Round r · 3 speeches");
    expect(wordCountRoundTitle(wcRound("12", 1))).toBe("Round 12 · 1 speech");
    expect(wordCountRoundTitle("not json")).toBe("Word-count round");
    expect(wordCountRoundTitle("null")).toBe("Word-count round");
  });

  it("falls back to the generic label when the round id is missing, blank or not a string", () => {
    expect(wordCountRoundTitle('{"submittedSpeeches":[{}]}')).toBe("Word-count round · 1 speech");
    expect(wordCountRoundTitle(wcRound("   ", 2))).toBe("Word-count round · 2 speeches");
    expect(wordCountRoundTitle('{"roundId":7,"submittedSpeeches":[]}')).toBe("Word-count round · 0 speeches");
    expect(wordCountRoundTitle('{"roundId":"Quarters"}')).toBe("Round Quarters");
  });

  it("collapses whitespace in the round id and clips a long one", () => {
    expect(wordCountRoundTitle(wcRound("  Semis\n  vs  Lincoln ", 2))).toBe("Round Semis vs Lincoln · 2 speeches");
    const title = wordCountRoundTitle(wcRound("x".repeat(200), 1));
    expect(title).toBe(`Round ${"x".repeat(WORD_COUNT_TITLE_ROUND_ID_MAX - 1)}… · 1 speech`);
    expect(wordCountRoundTitle(wcRound("x".repeat(WORD_COUNT_TITLE_ROUND_ID_MAX), 1))).toBe(`Round ${"x".repeat(WORD_COUNT_TITLE_ROUND_ID_MAX)} · 1 speech`);
  });

  it("tells same-sized rounds apart and finds one by its round id", async () => {
    const db = await freshDb();
    await db.insert(savedWordCountRounds).values([
      { userId: "a", clientId: "Octas", data: wcRound("Octas", 2), updatedAt: new Date("2024-01-01") },
      { userId: "a", clientId: "Quarters", data: wcRound("Quarters", 2), updatedAt: new Date("2024-02-01") },
    ]);
    expect((await listOwnSavedItems(db, "a", "wordCountRounds")).map((i) => i.title)).toEqual(["Round Quarters · 2 speeches", "Round Octas · 2 speeches"]);
    expect((await listOwnSavedItems(db, "a", "wordCountRounds", 10, 0, "octas")).map((i) => i.title)).toEqual(["Round Octas · 2 speeches"]);
  });

  it("lists only the caller's rounds, newest first, read-only and linking to each round", async () => {
    const db = await freshDb();
    await db.insert(savedWordCountRounds).values([
      { userId: "a", clientId: "1", data: wcRound("1", 2), updatedAt: new Date("2024-01-01") },
      { userId: "a", clientId: "2", data: wcRound("2", 1), updatedAt: new Date("2024-02-01") },
      { userId: "b", clientId: "3", data: wcRound("3", 5) },
    ]);
    const page = await listOwnSavedItemsPage(db, "a", "wordCountRounds");
    expect(page.deletable).toBe(false);
    expect(page.hasMore).toBe(false);
    expect(page.items.map((i) => i.title)).toEqual(["Round 2 · 1 speech", "Round 1 · 2 speeches"]);
    expect(page.items.map((i) => i.href)).toEqual(["/word-count?round=2", "/word-count?round=1"]);
  });

  it("searches by the derived title and pages the matches", async () => {
    const db = await freshDb();
    await db.insert(savedWordCountRounds).values([
      { userId: "a", clientId: "1", data: wcRound("1", 1), updatedAt: new Date("2024-01-01") },
      { userId: "a", clientId: "2", data: wcRound("2", 2), updatedAt: new Date("2024-02-01") },
      { userId: "a", clientId: "3", data: wcRound("3", 3), updatedAt: new Date("2024-03-01") },
    ]);
    expect((await listOwnSavedItems(db, "a", "wordCountRounds", 10, 0, "SPEECHES")).map((i) => i.title)).toEqual(["Round 3 · 3 speeches", "Round 2 · 2 speeches"]);
    const first = await listOwnSavedItemsPage(db, "a", "wordCountRounds", 1, 0, "speeches");
    expect(first.items.map((i) => i.title)).toEqual(["Round 3 · 3 speeches"]);
    expect(first.hasMore).toBe(true);
    expect((await listOwnSavedItemsPage(db, "a", "wordCountRounds", 1, 1, "speeches")).hasMore).toBe(false);
  });

  it("exports a round's parsed record by row id, and refuses another user's", async () => {
    const db = await freshDb();
    await db.insert(savedWordCountRounds).values([
      { userId: "a", clientId: "7", data: wcRound("7", 2) },
      { userId: "b", clientId: "8", data: wcRound("8", 1) },
    ]);
    const [mine] = await listOwnSavedItems(db, "a", "wordCountRounds");
    const file = await exportOwnSavedItem(db, "a", "wordCountRounds", mine.id);
    expect(file?.filename).toBe(`wordCountRounds-${mine.id}-round-7-2-speeches.json`);
    expect(JSON.parse(file!.body)).toMatchObject({ kind: "wordCountRounds", roundId: "7", data: { roundId: "7" } });
    const [theirs] = await listOwnSavedItems(db, "b", "wordCountRounds");
    expect(await exportOwnSavedItem(db, "a", "wordCountRounds", theirs.id)).toBeNull();
  });
});

describe("saved judge decisions", () => {
  const decision = (id: string, winner: "primary" | "secondary", paradigmName = "Tabula Rasa", sideNames = { primary: "Aff", secondary: "Neg" }) =>
    JSON.stringify({ id, roundId: "round-1", paradigmName, sideNames, result: { winner, keyVotingIssues: ["Impact calculus"], rationale: "Aff outweighs." }, generatedAt: 1 });

  it("titles a decision by its winner and paradigm, tolerating bad data", () => {
    expect(judgeDecisionTitle(decision("d1", "primary"))).toBe("Aff wins · Tabula Rasa");
    expect(judgeDecisionTitle(decision("d1", "secondary", ""))).toBe("Neg wins");
    expect(judgeDecisionTitle(decision("d1", "secondary", "Policymaker", { primary: "", secondary: " " }))).toBe("Second side wins · Policymaker");
    expect(judgeDecisionTitle(JSON.stringify({ result: { winner: "tie" } }))).toBe("Judge decision");
    expect(judgeDecisionTitle("not json")).toBe("Judge decision");
    expect(judgeDecisionTitle("null")).toBe("Judge decision");
  });

  it("lists only the caller's decisions, newest first, read-only and opening the AI Judge Decision page", async () => {
    const db = await freshDb();
    await db.insert(savedJudgeDecisions).values([
      { userId: "a", clientId: "d1", roundId: "round-1", data: decision("d1", "primary"), updatedAt: new Date("2024-01-01") },
      { userId: "a", clientId: "d2", roundId: "round-1", data: decision("d2", "secondary", "Policymaker"), updatedAt: new Date("2024-02-01") },
      { userId: "b", clientId: "d3", roundId: "round-9", data: decision("d3", "primary") },
    ]);
    const page = await listOwnSavedItemsPage(db, "a", "judgeDecisions");
    expect(page).toMatchObject({ deletable: false, hasMore: false });
    expect(page.items.map((i) => i.title)).toEqual(["Neg wins · Policymaker", "Aff wins · Tabula Rasa"]);
    expect(page.items.map((i) => i.href)).toEqual(["/practice/judge-decision?decision=d2", "/practice/judge-decision?decision=d1"]);
  });

  it("pages without a search and searches by the derived title", async () => {
    const db = await freshDb();
    await db.insert(savedJudgeDecisions).values(
      [1, 2, 3].map((n) => ({ userId: "a", clientId: `d${n}`, roundId: "r", data: decision(`d${n}`, n === 2 ? "secondary" : "primary"), updatedAt: new Date(2024, 0, n) })),
    );
    const first = await listOwnSavedItemsPage(db, "a", "judgeDecisions", 2, 0);
    expect(first.items).toHaveLength(2);
    expect(first.hasMore).toBe(true);
    expect((await listOwnSavedItemsPage(db, "a", "judgeDecisions", 2, 2)).hasMore).toBe(false);
    expect((await listOwnSavedItems(db, "a", "judgeDecisions", 10, 0, "neg WINS")).map((i) => i.title)).toEqual(["Neg wins · Tabula Rasa"]);
    const aff = await listOwnSavedItemsPage(db, "a", "judgeDecisions", 1, 0, "aff");
    expect(aff.items).toHaveLength(1);
    expect(aff.hasMore).toBe(true);
  });

  it("exports a decision's parsed record with its round id, and refuses another user's", async () => {
    const db = await freshDb();
    await db.insert(savedJudgeDecisions).values([
      { userId: "a", clientId: "d1", roundId: "round-1", data: decision("d1", "primary") },
      { userId: "b", clientId: "d2", roundId: "round-2", data: decision("d2", "primary") },
    ]);
    const [mine] = await listOwnSavedItems(db, "a", "judgeDecisions");
    const file = await exportOwnSavedItem(db, "a", "judgeDecisions", mine.id);
    expect(file?.filename).toBe(`judgeDecisions-${mine.id}-aff-wins-tabula-rasa.json`);
    expect(JSON.parse(file!.body)).toMatchObject({ kind: "judgeDecisions", roundId: "round-1", data: { id: "d1", result: { winner: "primary" } } });
    const [theirs] = await listOwnSavedItems(db, "b", "judgeDecisions");
    expect(await exportOwnSavedItem(db, "a", "judgeDecisions", theirs.id)).toBeNull();
  });
});

describe("saved sent speeches", () => {
  const entry = (id: string, text: string, preview = text) => JSON.stringify({ id, text, preview, atEnd: true, sentAt: 1 });

  it("titles an entry by its preview, clipped, tolerating bad data", () => {
    expect(speechSendTitle(entry("s1", "Tariffs raise prices."))).toBe("Tariffs raise prices.");
    expect(speechSendTitle(entry("s1", "Full  text\nhere", ""))).toBe("Full text here");
    const long = speechSendTitle(entry("s1", "x".repeat(200)));
    expect(long).toHaveLength(80);
    expect(long.endsWith("…")).toBe(true);
    expect(speechSendTitle(entry("s1", "   ", "  "))).toBe("Sent speech");
    expect(speechSendTitle("not json")).toBe("Sent speech");
  });

  it("lists only the caller's entries, newest first, read-only and opening Speech Documents", async () => {
    const db = await freshDb();
    await db.insert(savedSpeechSendLog).values([
      { userId: "a", clientId: "s1", data: entry("s1", "First card"), updatedAt: new Date("2024-01-01") },
      { userId: "a", clientId: "s2", data: entry("s2", "Second card"), updatedAt: new Date("2024-02-01") },
      { userId: "b", clientId: "s3", data: entry("s3", "Theirs") },
    ]);
    const page = await listOwnSavedItemsPage(db, "a", "speeches");
    expect(page).toMatchObject({ deletable: false, hasMore: false });
    expect(page.items.map((i) => i.title)).toEqual(["Second card", "First card"]);
    expect(page.items.map((i) => i.href)).toEqual(["/speech-documents?entry=s2", "/speech-documents?entry=s1"]);
    expect((await listOwnSavedItems(db, "a", "speeches", 10, 0, "FIRST")).map((i) => i.title)).toEqual(["First card"]);
  });

  it("exports an entry's full text by row id, and refuses another user's", async () => {
    const db = await freshDb();
    await db.insert(savedSpeechSendLog).values([
      { userId: "a", clientId: "s1", data: entry("s1", "Tariffs raise prices.") },
      { userId: "b", clientId: "s2", data: entry("s2", "Theirs") },
    ]);
    const [mine] = await listOwnSavedItems(db, "a", "speeches");
    const file = await exportOwnSavedItem(db, "a", "speeches", mine.id);
    expect(JSON.parse(file!.body)).toMatchObject({ kind: "speeches", title: "Tariffs raise prices.", data: { id: "s1", text: "Tariffs raise prices." } });
    const [theirs] = await listOwnSavedItems(db, "b", "speeches");
    expect(await exportOwnSavedItem(db, "a", "speeches", theirs.id)).toBeNull();
  });
});

describe("saved item export", () => {
  it("exports a doc's content as JSON with a safe filename", async () => {
    const db = await freshDb();
    await db.insert(documents).values({ title: "NC Case / v2!", content: "<p>hi</p>", userId: "a" });
    const [{ id }] = await listOwnSavedItems(db, "a", "docs");
    const file = await exportOwnSavedItem(db, "a", "docs", id);
    expect(file?.filename).toBe(`docs-${id}-nc-case-v2.json`);
    expect(JSON.parse(file!.body)).toMatchObject({ kind: "docs", title: "NC Case / v2!", format: "html", content: "<p>hi</p>" });
  });

  it("parses stored flow JSON, and keeps non-JSON data as a string", async () => {
    const db = await freshDb();
    await db.insert(savedFlows).values([
      { userId: "a", clientId: 1, label: "Aff", data: '{"cells":[1]}' },
      { userId: "a", clientId: 2, data: "not json" },
    ]);
    expect(JSON.parse((await exportOwnSavedItem(db, "a", "flows", 1))!.body).data).toEqual({ cells: [1] });
    const raw = JSON.parse((await exportOwnSavedItem(db, "a", "flows", 2))!.body);
    expect(raw).toMatchObject({ title: "Untitled flow", data: "not json" });
  });

  it("returns null for another user's, a missing, or a folder row", async () => {
    const db = await freshDb();
    await db.insert(savedFlows).values({ userId: "b", clientId: 1, data: "{}" });
    await db.insert(documents).values({ title: "Folder", userId: "a", isFolder: true });
    const [folder] = await db.select().from(documents);
    expect(await exportOwnSavedItem(db, "a", "flows", 1)).toBeNull();
    expect(await exportOwnSavedItem(db, "a", "flows", 99)).toBeNull();
    expect(await exportOwnSavedItem(db, "a", "docs", folder.id)).toBeNull();
  });
});

describe("bulk export", () => {
  it("bundles only the caller's rows from every kind with their content", async () => {
    const db = await freshDb();
    await db.insert(documents).values([{ title: "Mine", userId: "a", content: "<p>x</p>" }, { title: "Theirs", userId: "b" }]);
    await db.insert(savedFlows).values([{ userId: "a", clientId: 2, label: "F", data: '{"c":1}' }, { userId: "b", clientId: 3, data: "{}" }]);
    const file = await exportAllOwnSavedData(db, "a", new Date("2026-10-24T12:00:00Z"));
    expect(file.filename).toBe("debate-ai-saved-data-2026-10-24.json");
    const body = JSON.parse(file.body);
    expect(body.docs).toHaveLength(1);
    expect(body.docs[0]).toMatchObject({ title: "Mine", content: "<p>x</p>" });
    expect(body.flows).toMatchObject([{ id: 2, data: { c: 1 } }]);
    expect(body.rounds).toEqual([]);
    expect(body.practiceRounds).toEqual([]);
    expect(body.wordCountRounds).toEqual([]);
    expect(body.drills).toEqual([]);
  });

  it("includes the caller's word-count rounds and drill sets in the archive", async () => {
    const db = await freshDb();
    await db.insert(savedWordCountRounds).values([{ userId: "a", clientId: "w1", data: '{"submittedSpeeches":[]}' }, { userId: "b", clientId: "w2", data: "{}" }]);
    await db.insert(savedDrillSets).values({ userId: "a", clientId: "d1", data: '{"drills":[]}' });
    const body = JSON.parse((await exportAllOwnSavedData(db, "a")).body);
    expect(body.wordCountRounds).toMatchObject([{ kind: "wordCountRounds", roundId: "w1", title: "Word-count round · 0 speeches", data: { submittedSpeeches: [] } }]);
    expect(body.drills).toMatchObject([{ kind: "drills", roundId: "d1", title: "Round d1 · 0 drills" }]);
  });

  it("exports every row, past the per-kind list cap and across page boundaries", async () => {
    const db = await freshDb();
    const total = EXPORT_PAGE_SIZE * 2 + 5;
    await db.insert(savedFlows).values(Array.from({ length: total }, (_, i) => ({ userId: "a", clientId: i + 1, data: "{}", updatedAt: new Date(2024, 0, 1, 0, 0, i) })));
    const body = JSON.parse((await exportAllOwnSavedData(db, "a")).body);
    expect(total).toBeGreaterThan(MAX_ITEMS);
    expect(body.flows).toHaveLength(total);
    expect(new Set(body.flows.map((f: { id: number }) => f.id)).size).toBe(total);
    expect(body.flows[0].id).toBe(total);
    expect(body.limitPerKind).toBe(EXPORT_MAX_ITEMS);
  });

  it("returns empty lists for a user with nothing saved", async () => {
    const body = JSON.parse((await exportAllOwnSavedData(await freshDb(), "a")).body);
    expect([body.docs, body.flows, body.rounds, body.practiceRounds, body.wordCountRounds, body.drills, body.judgeDecisions, body.speeches, body.truncated]).toEqual([[], [], [], [], [], [], [], [], []]);
  });

  it("exports past the 100-row list cap, with nothing marked truncated", async () => {
    const db = await freshDb();
    await db.insert(savedFlows).values(Array.from({ length: 130 }, (_, i) => ({ userId: "a", clientId: i + 1, label: `F${i}`, data: "{}" })));
    const body = JSON.parse((await exportAllOwnSavedData(db, "a")).body);
    expect(body.flows).toHaveLength(130);
    expect(new Set(body.flows.map((f: { id: number }) => f.id)).size).toBe(130);
    expect(body.truncated).toEqual([]);
  });

  it("stops at the ceiling and names the truncated kinds", async () => {
    const db = await freshDb();
    await db.insert(savedFlows).values(Array.from({ length: 5 }, (_, i) => ({ userId: "a", clientId: i + 1, data: "{}", updatedAt: new Date(2024, 0, i + 1) })));
    await db.insert(documents).values([{ title: "Only", userId: "a" }]);
    const body = JSON.parse((await exportAllOwnSavedData(db, "a", new Date(), 3)).body);
    expect(body.limitPerKind).toBe(3);
    expect(body.flows.map((f: { id: number }) => f.id)).toEqual([5, 4, 3]);
    expect(body.truncated).toEqual(["flows"]);
  });

  it("does not flag a kind holding exactly the ceiling", async () => {
    const db = await freshDb();
    await db.insert(savedFlows).values([1, 2, 3].map((n) => ({ userId: "a", clientId: n, data: "{}" })));
    const body = JSON.parse((await exportAllOwnSavedData(db, "a", new Date(), 3)).body);
    expect(body.flows).toHaveLength(3);
    expect(body.truncated).toEqual([]);
  });

  it("exports more than the 100-row management-list cap", async () => {
    const db = await freshDb();
    const total = MAX_ITEMS + 5;
    await db.insert(savedFlows).values(Array.from({ length: total }, (_, i) => ({ userId: "a", clientId: i + 1, data: "{}" })));
    expect(await listOwnSavedItems(db, "a", "flows")).toHaveLength(MAX_ITEMS);
    const body = JSON.parse((await exportAllOwnSavedData(db, "a")).body);
    expect(body.flows).toHaveLength(total);
    expect(body.limitPerKind).toBe(EXPORT_MAX_ITEMS);
    expect(body.truncated).toEqual([]);
  });
});

describe("More saved work in the export", () => {
  it("puts every SAVED_SQL_TOOLS table, topic-board notes, sign-ups and squads, rebuttal drills, the practice-board listings, practice challenges, judge hire requests, rebuttal redos and group lessons in the archive, empty for a user with nothing saved", async () => {
    const body = JSON.parse((await exportAllOwnSavedData(await freshDb(), "a")).body);
    expect(Object.keys(body.moreSavedWork).sort()).toEqual(
      [...SAVED_SQL_TOOLS.map((t) => t.key), "topicNotes", "topicSignups", "topicSquads", "rebuttalDrills", "practiceProfile", "judgePoolListing", "practiceChallenges", "judgeHireRequests", "rebuttalRedos", "groupLessons"].sort(),
    );
    for (const rows of Object.values(body.moreSavedWork)) expect(rows).toEqual([]);
    expect(body.moreSavedWorkTruncated).toEqual([]);
  });

  it("exports only the caller's rows, data parsed, extra columns kept, no user id", async () => {
    const db = await freshDb();
    const at = new Date("2026-11-01T10:00:00.000Z");
    await db.insert(savedQuickCards).values([
      { userId: "a", clientId: "q1", data: '{"tag":"Mine"}', createdAt: at, updatedAt: at },
      { userId: "b", clientId: "q2", data: '{"tag":"Theirs"}' },
    ]);
    await db.insert(savedStrategyRecommendations).values({ userId: "a", clientId: "s1", matchupId: "m9", data: '{"plan":"x"}' });
    await db.insert(savedCustomOpponentPersonas).values({ userId: "a", clientId: "p1", shared: true, data: '{"name":"Pat"}' });
    const body = JSON.parse((await exportAllOwnSavedData(db, "a")).body);
    expect(body.moreSavedWork.quickCards).toEqual([
      { id: expect.any(Number), clientId: "q1", data: { tag: "Mine" }, createdAt: at.toISOString(), updatedAt: at.toISOString() },
    ]);
    expect(body.moreSavedWork.strategyRecommendations).toMatchObject([{ clientId: "s1", matchupId: "m9", data: { plan: "x" } }]);
    expect(body.moreSavedWork.customOpponentPersonas).toMatchObject([{ clientId: "p1", shared: true, data: { name: "Pat" } }]);
    expect(JSON.stringify(body.moreSavedWork)).not.toContain("userId");
    expect(JSON.stringify(body.moreSavedWork)).not.toContain("Theirs");
  });

  it("keeps a row whose data isn't JSON as its raw text", async () => {
    const db = await freshDb();
    await db.insert(savedLearnCards).values({ userId: "a", clientId: "c1", data: "not json" });
    const { moreSavedWork } = await exportOwnSqlTools(db, "a");
    expect(moreSavedWork.learnCards).toMatchObject([{ clientId: "c1", data: "not json" }]);
  });

  it("pages oldest first across page boundaries", async () => {
    const db = await freshDb();
    const total = EXPORT_PAGE_SIZE + 7;
    await db.insert(savedQuickCards).values(Array.from({ length: total }, (_, i) => ({ userId: "a", clientId: `q${i}`, data: "{}" })));
    const { moreSavedWork, truncated } = await exportOwnSqlTools(db, "a");
    expect(moreSavedWork.quickCards).toHaveLength(total);
    expect(moreSavedWork.quickCards.map((r) => r.clientId)).toEqual(Array.from({ length: total }, (_, i) => `q${i}`));
    expect(truncated).toEqual([]);
  });

  it("stops at the ceiling and names only the tables that had more", async () => {
    const db = await freshDb();
    await db.insert(savedQuickCards).values([1, 2, 3, 4].map((n) => ({ userId: "a", clientId: `q${n}`, data: "{}" })));
    await db.insert(savedLearnCards).values([1, 2, 3].map((n) => ({ userId: "a", clientId: `c${n}`, data: "{}" })));
    const body = JSON.parse((await exportAllOwnSavedData(db, "a", new Date(), 3)).body);
    expect(body.moreSavedWork.quickCards.map((r: { clientId: string }) => r.clientId)).toEqual(["q1", "q2", "q3"]);
    expect(body.moreSavedWork.learnCards).toHaveLength(3);
    expect(body.moreSavedWorkTruncated).toEqual(["quickCards"]);
  });
});

describe("exportOwnSqlTool", () => {
  const NOW = new Date("2026-11-28T12:00:00.000Z");

  it("returns null for a key that isn't a More saved work table", async () => {
    const db = await freshDb();
    for (const key of ["", "docs", "pinnedDebates", "learnReviewLog"]) expect(await exportOwnSqlTool(db, "a", key, NOW)).toBeNull();
  });

  it("holds only that table's rows for the caller, oldest first, in the Export all shape", async () => {
    const db = await freshDb();
    await db.insert(savedQuickCards).values([
      { userId: "a", clientId: "q1", data: '{"tag":"First"}' },
      { userId: "b", clientId: "q9", data: '{"tag":"Theirs"}' },
      { userId: "a", clientId: "q2", data: '{"tag":"Second"}' },
    ]);
    await db.insert(savedLearnCards).values({ userId: "a", clientId: "c1", data: "{}" });
    const file = await exportOwnSqlTool(db, "a", "quickCards", NOW);
    expect(file?.filename).toBe("moreSavedWork-quickcards-2026-11-28.json");
    const body = JSON.parse(file!.body);
    expect(Object.keys(body)).toEqual(["exportedAt", "moreSavedWork", "moreSavedWorkTruncated"]);
    expect(body.exportedAt).toBe(NOW.toISOString());
    expect(Object.keys(body.moreSavedWork)).toEqual(["quickCards"]);
    expect(body.moreSavedWork.quickCards.map((r: { clientId: string; data: unknown }) => [r.clientId, r.data])).toEqual([
      ["q1", { tag: "First" }],
      ["q2", { tag: "Second" }],
    ]);
    expect(body.moreSavedWorkTruncated).toEqual([]);
    expect(file!.body).not.toContain("userId");
  });

  it("writes an empty list for a table with no rows, and flags a cut-off export", async () => {
    const db = await freshDb();
    expect(JSON.parse((await exportOwnSqlTool(db, "a", "learnDecks", NOW))!.body).moreSavedWork).toEqual({ learnDecks: [] });
    await db.insert(savedQuickCards).values([1, 2, 3].map((n) => ({ userId: "a", clientId: `q${n}`, data: "{}" })));
    const cut = JSON.parse((await exportOwnSqlTool(db, "a", "quickCards", NOW, 2))!.body);
    expect(cut.moreSavedWork.quickCards).toHaveLength(2);
    expect(cut.moreSavedWorkTruncated).toEqual(["quickCards"]);
  });
});

describe("exportOwnSavedKind", () => {
  const NOW = new Date("2026-12-07T12:00:00.000Z");
  const wc = (roundId: string) => JSON.stringify({ roundId, submittedSpeeches: [{ id: "s1" }] });

  it("holds only that kind's rows for the caller, newest first, in the Export all shape", async () => {
    const db = await freshDb();
    await db.insert(savedWordCountRounds).values([
      { userId: "a", clientId: "old", data: wc("old"), updatedAt: new Date("2026-01-01") },
      { userId: "b", clientId: "theirs", data: wc("theirs") },
      { userId: "a", clientId: "new", data: wc("new"), updatedAt: new Date("2026-02-01") },
    ]);
    await db.insert(savedDrillSets).values({ userId: "a", clientId: "5", data: "[]" });
    const file = await exportOwnSavedKind(db, "a", "wordCountRounds", NOW);
    expect(file.filename).toBe("wordCountRounds-2026-12-07.json");
    const body = JSON.parse(file.body);
    expect(Object.keys(body)).toEqual(["exportedAt", "wordCountRounds", "truncated", "limitPerKind"]);
    expect(body.exportedAt).toBe(NOW.toISOString());
    expect(body.wordCountRounds.map((d: { roundId: string; title: string }) => [d.roundId, d.title])).toEqual([
      ["new", "Round new · 1 speech"],
      ["old", "Round old · 1 speech"],
    ]);
    expect(body.truncated).toEqual([]);
    expect(body.limitPerKind).toBe(EXPORT_MAX_ITEMS);
    expect(file.body).not.toContain("theirs");
  });

  it("matches the same kind's list in Export all", async () => {
    const db = await freshDb();
    await db.insert(savedSpeechSendLog).values([1, 2].map((n) => ({ userId: "a", clientId: `e${n}`, data: JSON.stringify({ id: `e${n}`, text: "x" }) })));
    const one = JSON.parse((await exportOwnSavedKind(db, "a", "speeches", NOW)).body);
    const all = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(one.speeches).toEqual(all.speeches);
  });

  it("writes an empty list for a kind with no rows, and flags a cut-off export", async () => {
    const db = await freshDb();
    expect(JSON.parse((await exportOwnSavedKind(db, "a", "speeches", NOW)).body).speeches).toEqual([]);
    await db.insert(savedWordCountRounds).values([1, 2, 3].map((n) => ({ userId: "a", clientId: `r${n}`, data: wc(`r${n}`) })));
    const cut = JSON.parse((await exportOwnSavedKind(db, "a", "wordCountRounds", NOW, 2)).body);
    expect(cut.wordCountRounds).toHaveLength(2);
    expect(cut.truncated).toEqual(["wordCountRounds"]);
    expect(cut.limitPerKind).toBe(2);
  });
});

describe("exportOwnToolCollections", () => {
  const NOW = new Date("2026-11-21T12:00:00.000Z");

  it("returns null for an empty list or when any key isn't a synced tool collection", async () => {
    const db = await freshDb();
    expect(await exportOwnToolCollections(db, "a", [], NOW)).toBeNull();
    expect(await exportOwnToolCollections(db, "a", ["pinnedDebates", "retiredTool"], NOW)).toBeNull();
  });

  it("holds one list per key for the caller, in the order given, counting a repeated key once", async () => {
    const db = await freshDb();
    await db.insert(savedToolRecords).values([
      { userId: "a", collection: "pinnedDebates", clientId: "r1", data: JSON.stringify({ roundId: "r1" }) },
      { userId: "a", collection: "flowKeymap", clientId: "next", data: JSON.stringify({ id: "next" }) },
      { userId: "b", collection: "flowKeymap", clientId: "other", data: JSON.stringify({ id: "other" }) },
      { userId: "a", collection: "flowSummaries", clientId: "s1", data: JSON.stringify({ id: "s1" }) },
    ]);
    const file = await exportOwnToolCollections(db, "a", ["flowKeymap", "pinnedDebates", "flowKeymap", "flowAnnotations"], NOW);
    const body = JSON.parse(file!.body);
    expect(Object.keys(body.toolRecords)).toEqual(["flowKeymap", "pinnedDebates", "flowAnnotations"]);
    expect(body.toolRecords).toEqual({ flowKeymap: [{ id: "next" }], pinnedDebates: [{ roundId: "r1" }], flowAnnotations: [] });
    expect(body.toolRecordsTruncated).toBe(false);
    expect(file!.filename).toBe("toolRecords-flowkeymap-pinneddebates-flowannotations-2026-11-21.json");
  });

  it("names the file after `name` when given, and flags a cut-off export across keys", async () => {
    const db = await freshDb();
    await db.insert(savedToolRecords).values([
      { userId: "a", collection: "pinnedDebates", clientId: "r1", data: "{}" },
      { userId: "a", collection: "flowKeymap", clientId: "k1", data: "{}" },
      { userId: "a", collection: "pinnedDebates", clientId: "r2", data: "{}" },
    ]);
    const file = await exportOwnToolCollections(db, "a", ["pinnedDebates", "flowKeymap"], NOW, 2, "Argument Tree Outline");
    expect(file!.filename).toBe("toolRecords-argument-tree-outline-2026-11-21.json");
    const body = JSON.parse(file!.body);
    expect(body.toolRecords.pinnedDebates.length + body.toolRecords.flowKeymap.length).toBe(2);
    expect(body.toolRecordsTruncated).toBe(true);
    expect((await exportOwnToolCollections(db, "a", ["pinnedDebates"], NOW, undefined, "  "))!.filename).toBe(
      "toolRecords-pinneddebates-2026-11-21.json",
    );
  });
});

describe("exportOwnToolBundle", () => {
  const NOW = new Date("2026-12-12T12:00:00.000Z");

  it("returns null when nothing is asked for or any collection, kind or table is unknown", async () => {
    const db = await freshDb();
    expect(await exportOwnToolBundle(db, "a", {}, NOW)).toBeNull();
    expect(await exportOwnToolBundle(db, "a", { collections: ["retiredTool"], kinds: ["docs"] }, NOW)).toBeNull();
    expect(await exportOwnToolBundle(db, "a", { kinds: ["docs", "notAKind"] }, NOW)).toBeNull();
    expect(await exportOwnToolBundle(db, "a", { kinds: ["docs"], tables: ["users"] }, NOW)).toBeNull();
  });

  it("is the collections-only file when no kind or table is asked for", async () => {
    const db = await freshDb();
    await db.insert(savedToolRecords).values({ userId: "a", collection: "pinnedDebates", clientId: "r1", data: "{}" });
    const bundle = await exportOwnToolBundle(db, "a", { collections: ["pinnedDebates"] }, NOW, "Pins");
    expect(bundle).toEqual(await exportOwnToolCollections(db, "a", ["pinnedDebates"], NOW, undefined, "Pins"));
  });

  it("holds the caller's collections, kinds and tables in one file, each matching Export all", async () => {
    const db = await freshDb();
    await db.insert(savedToolRecords).values([
      { userId: "a", collection: "spellcheckDictionary", clientId: "w1", data: JSON.stringify({ word: "fiat" }) },
      { userId: "b", collection: "spellcheckDictionary", clientId: "w9", data: JSON.stringify({ word: "theirs" }) },
    ]);
    await db.insert(documents).values([
      { title: "Mine", userId: "a" },
      { title: "Theirs", userId: "b" },
    ]);
    await db.insert(savedQuickCards).values([
      { userId: "a", clientId: "q1", data: JSON.stringify({ tag: "mine" }) },
      { userId: "b", clientId: "q9", data: JSON.stringify({ tag: "theirs" }) },
    ]);
    const file = await exportOwnToolBundle(
      db,
      "a",
      { collections: ["spellcheckDictionary"], kinds: ["docs", "docs"], tables: ["quickCards", "learnCards"] },
      NOW,
      "Reason Editor",
    );
    expect(file!.filename).toBe("debate-ai-reason-editor-2026-12-12.json");
    const body = JSON.parse(file!.body);
    expect(Object.keys(body)).toEqual([
      "exportedAt",
      "toolRecords",
      "toolRecordsTruncated",
      "docs",
      "truncated",
      "limitPerKind",
      "moreSavedWork",
      "moreSavedWorkTruncated",
    ]);
    expect(body.toolRecords).toEqual({ spellcheckDictionary: [{ word: "fiat" }] });
    expect(body.docs.map((doc: { title: string }) => doc.title)).toEqual(["Mine"]);
    expect(Object.keys(body.moreSavedWork)).toEqual(["quickCards", "learnCards"]);
    expect(body.moreSavedWork.learnCards).toEqual([]);
    expect(body.truncated).toEqual([]);
    expect(body.moreSavedWorkTruncated).toEqual([]);
    expect(file!.body).not.toContain("theirs");
    expect(file!.body).not.toContain("Theirs");
    const all = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(body.docs).toEqual(all.docs);
    expect(body.moreSavedWork.quickCards).toEqual(all.moreSavedWork.quickCards);
  });

  it("leaves out parts not asked for, names the file after its keys, and flags cut-off lists", async () => {
    const db = await freshDb();
    await db.insert(savedJudgeDecisions).values([1, 2, 3].map((n) => ({ userId: "a", clientId: `d${n}`, roundId: `r${n}`, data: "{}" })));
    await db.insert(savedQuickCards).values([1, 2, 3].map((n) => ({ userId: "a", clientId: `q${n}`, data: "{}" })));
    const file = await exportOwnToolBundle(db, "a", { kinds: ["judgeDecisions"], tables: ["quickCards"] }, NOW, undefined, 2);
    expect(file!.filename).toBe("debate-ai-judgedecisions-quickcards-2026-12-12.json");
    const body = JSON.parse(file!.body);
    expect(body).not.toHaveProperty("toolRecords");
    expect(body.judgeDecisions).toHaveLength(2);
    expect(body.truncated).toEqual(["judgeDecisions"]);
    expect(body.limitPerKind).toBe(2);
    expect(body.moreSavedWork.quickCards).toHaveLength(2);
    expect(body.moreSavedWorkTruncated).toEqual(["quickCards"]);
  });
});

describe("exportOwnToolCollection", () => {
  const NOW = new Date("2026-11-21T12:00:00.000Z");

  it("returns null for a key that isn't a synced tool collection", async () => {
    const db = await freshDb();
    await db.insert(savedToolRecords).values({ userId: "a", collection: "retiredTool", clientId: "x", data: "{}" });
    expect(await exportOwnToolCollection(db, "a", "retiredTool", NOW)).toBeNull();
    expect(await exportOwnToolCollection(db, "a", "", NOW)).toBeNull();
  });

  it("holds only that collection's records for the caller, oldest first, in the Export all shape", async () => {
    const db = await freshDb();
    await db.insert(savedToolRecords).values([
      { userId: "a", collection: "pinnedDebates", clientId: "r1", data: JSON.stringify({ roundId: "r1" }) },
      { userId: "a", collection: "flowKeymap", clientId: "next", data: JSON.stringify({ id: "next" }) },
      { userId: "b", collection: "pinnedDebates", clientId: "r9", data: JSON.stringify({ roundId: "r9" }) },
      { userId: "a", collection: "pinnedDebates", clientId: "r2", data: JSON.stringify({ roundId: "r2" }) },
    ]);
    const file = await exportOwnToolCollection(db, "a", "pinnedDebates", NOW);
    expect(file?.filename).toBe("toolRecords-pinneddebates-2026-11-21.json");
    expect(JSON.parse(file!.body)).toEqual({
      exportedAt: NOW.toISOString(),
      toolRecords: { pinnedDebates: [{ roundId: "r1" }, { roundId: "r2" }] },
      toolRecordsTruncated: false,
    });
  });

  it("writes an empty list when the tool has no records, and flags a cut-off export", async () => {
    const db = await freshDb();
    expect(JSON.parse((await exportOwnToolCollection(db, "a", "pinnedDebates", NOW))!.body).toolRecords).toEqual({ pinnedDebates: [] });
    await db.insert(savedToolRecords).values(["r1", "r2", "r3"].map((id) => ({ userId: "a", collection: "pinnedDebates", clientId: id, data: JSON.stringify({ roundId: id }) })));
    const cut = JSON.parse((await exportOwnToolCollection(db, "a", "pinnedDebates", NOW, 2))!.body);
    expect(cut.toolRecords.pinnedDebates).toHaveLength(2);
    expect(cut.toolRecordsTruncated).toBe(true);
  });
});
