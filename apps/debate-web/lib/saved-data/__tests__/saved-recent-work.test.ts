/** @fileoverview Settings → Recent work: merging docs, flows, rounds and practice debates newest first, against in-memory SQLite. */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { documents, practiceVsAiDebates, savedDrillSets, savedFlows, savedJudgeDecisions, savedRounds, savedSpeechSendLog, savedWordCountRounds, user } from "../../database/schema";
import { recentKindLabel } from "@debate-ai/webview/lib/ui/features/recent-work";
import { MAX_TITLE_QUERY_WORDS } from "../saved-data-items";
import {
  kindSearchQuery,
  listRecentSavedWork,
  mergeRecentWork,
  parseRecentWorkLimit,
  parseRecentWorkQuery,
  RECENT_WORK_DEFAULT_LIMIT,
  RECENT_WORK_KINDS,
  RECENT_WORK_MAX_LIMIT,
  RECENT_WORK_QUERY_MAX,
  recentWorkKindsFor,
  SAVED_WORK_KIND_LABELS,
  SAVED_WORK_SEARCH_KINDS,
} from "../saved-recent-work";

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b")]);
  return db;
}

const item = (id: number, title: string, updatedAt: string) => ({ id, title, updatedAt, href: null });

describe("parseRecentWorkLimit", () => {
  it("defaults when absent or blank", () => {
    expect(parseRecentWorkLimit(null)).toBe(RECENT_WORK_DEFAULT_LIMIT);
    expect(parseRecentWorkLimit("  ")).toBe(RECENT_WORK_DEFAULT_LIMIT);
  });

  it("accepts whole numbers in range and rejects everything else", () => {
    expect(parseRecentWorkLimit("1")).toBe(1);
    expect(parseRecentWorkLimit(String(RECENT_WORK_MAX_LIMIT))).toBe(RECENT_WORK_MAX_LIMIT);
    for (const bad of ["0", String(RECENT_WORK_MAX_LIMIT + 1), "-3", "2.5", "1e1", "ten"]) {
      expect(parseRecentWorkLimit(bad)).toBeNull();
    }
  });
});

describe("parseRecentWorkQuery", () => {
  it("treats absent or blank as no filter and trims the rest", () => {
    expect(parseRecentWorkQuery(null)).toBe("");
    expect(parseRecentWorkQuery("   ")).toBe("");
    expect(parseRecentWorkQuery("  aff case ")).toBe("aff case");
    expect(parseRecentWorkQuery("x".repeat(RECENT_WORK_QUERY_MAX))).toBe("x".repeat(RECENT_WORK_QUERY_MAX));
  });

  it("rejects over-long text and control characters", () => {
    expect(parseRecentWorkQuery("x".repeat(RECENT_WORK_QUERY_MAX + 1))).toBeNull();
    for (const bad of ["a\u0000b", "tab\there", "del\u007f"]) expect(parseRecentWorkQuery(bad)).toBeNull();
  });
});

describe("recentWorkKindsFor", () => {
  it("lists only the working-file kinds without a query", () => {
    expect(recentWorkKindsFor("")).toEqual(RECENT_WORK_KINDS);
    expect(recentWorkKindsFor("   ")).toEqual(RECENT_WORK_KINDS);
  });

  it("adds the tool byproducts for a search, after the working-file kinds", () => {
    expect(recentWorkKindsFor("aff")).toEqual(SAVED_WORK_SEARCH_KINDS);
    expect(SAVED_WORK_SEARCH_KINDS.slice(0, RECENT_WORK_KINDS.length)).toEqual([...RECENT_WORK_KINDS]);
    expect(SAVED_WORK_SEARCH_KINDS.slice(RECENT_WORK_KINDS.length)).toEqual(["wordCountRounds", "drills", "judgeDecisions", "speeches"]);
  });
});

describe("kindSearchQuery", () => {
  it("labels every searchable kind as the palette does", () => {
    expect(Object.keys(SAVED_WORK_KIND_LABELS).sort()).toEqual([...SAVED_WORK_SEARCH_KINDS].sort());
    for (const kind of SAVED_WORK_SEARCH_KINDS) expect(SAVED_WORK_KIND_LABELS[kind]).toBe(recentKindLabel(kind));
  });

  it("drops the words a kind's label contains, for that kind only", () => {
    expect(kindSearchQuery("flows", "Aff FLOW")).toBe("aff");
    expect(kindSearchQuery("docs", "Aff FLOW")).toBe("aff flow");
    expect(kindSearchQuery("practiceRounds", "vs ai tariffs")).toBe("tariffs");
    expect(kindSearchQuery("speeches", "sent 1ac")).toBe("1ac");
    expect(kindSearchQuery("wordCountRounds", "word count lex")).toBe("lex");
    // Part of a label counts, as in the palette's substring match.
    expect(kindSearchQuery("drills", "drill")).toBe("");
    expect(kindSearchQuery("judgeDecisions", "decision neg")).toBe("neg");
  });

  it("keeps a blank query blank and the word cap", () => {
    expect(kindSearchQuery("flows", "   ")).toBe("");
    const many = Array.from({ length: MAX_TITLE_QUERY_WORDS + 2 }, (_, i) => `w${i}`);
    expect(kindSearchQuery("docs", many.join(" ")).split(" ")).toHaveLength(MAX_TITLE_QUERY_WORDS);
  });
});

describe("mergeRecentWork", () => {
  it("interleaves kinds newest first and caps at the limit", () => {
    const merged = mergeRecentWork(
      [
        ["docs", [item(1, "Doc new", "2024-05-01T00:00:00.000Z"), item(2, "Doc old", "2024-01-01T00:00:00.000Z")]],
        ["flows", [item(3, "Flow", "2024-03-01T00:00:00.000Z")]],
        ["practiceRounds", [item(4, "Practice", "2024-04-01T00:00:00.000Z")]],
      ],
      3,
    );
    expect(merged.map((m) => [m.kind, m.title])).toEqual([
      ["docs", "Doc new"],
      ["practiceRounds", "Practice"],
      ["flows", "Flow"],
    ]);
  });

  it("breaks ties by kind order, then each kind's own order", () => {
    const at = "2024-01-01T00:00:00.000Z";
    const merged = mergeRecentWork(
      [
        ["rounds", [item(1, "Round", at)]],
        ["docs", [item(2, "Doc A", at), item(3, "Doc B", at)]],
      ],
      10,
    );
    expect(merged.map((m) => m.title)).toEqual(["Doc A", "Doc B", "Round"]);
  });

  it("puts a working file ahead of a tool result saved the same instant", () => {
    const at = "2024-01-01T00:00:00.000Z";
    const merged = mergeRecentWork(
      [
        ["speeches", [item(1, "1AC", at)]],
        ["judgeDecisions", [item(2, "Aff wins", at)]],
        ["practiceRounds", [item(3, "Tariffs", at)]],
      ],
      10,
    );
    expect(merged.map((m) => m.kind)).toEqual(["practiceRounds", "judgeDecisions", "speeches"]);
  });

  it("returns nothing for an empty input or a zero limit", () => {
    expect(mergeRecentWork([], 5)).toEqual([]);
    expect(mergeRecentWork([["docs", [item(1, "Doc", "2024-01-01T00:00:00.000Z")]]], 0)).toEqual([]);
  });
});

describe("listRecentSavedWork", () => {
  it("merges only the caller's docs, flows, rounds and practice debates, with open links", async () => {
    const db = await freshDb();
    await db.insert(documents).values([
      { title: "Aff case", userId: "a", updatedAt: new Date("2024-06-01") },
      { title: "A folder", userId: "a", isFolder: true, updatedAt: new Date("2024-07-01") },
      { title: "Theirs", userId: "b", updatedAt: new Date("2024-08-01") },
    ]);
    await db.insert(savedFlows).values({ userId: "a", clientId: 5, label: "Octos flow", data: "{}", updatedAt: new Date("2024-05-01") });
    await db.insert(savedRounds).values({ userId: "a", clientId: 9, label: "Finals", data: "{}", updatedAt: new Date("2024-04-01") });
    await db.insert(practiceVsAiDebates).values({ userId: "a", topic: "Tariffs", botName: "Bot", data: "{}", updatedAt: new Date("2024-07-15") });

    const recent = await listRecentSavedWork(db, "a");
    expect(recent.map((r) => [r.kind, r.title])).toEqual([
      ["practiceRounds", "Tariffs"],
      ["docs", "Aff case"],
      ["flows", "Octos flow"],
      ["rounds", "Finals"],
    ]);
    expect(recent.find((r) => r.kind === "flows")?.href).toBe("/debate?flowId=5");
    expect(recent.find((r) => r.kind === "rounds")?.href).toBe("/debate?roundId=9");
    expect(await listRecentSavedWork(db, "nobody")).toEqual([]);
  });

  it("honours the limit across kinds", async () => {
    const db = await freshDb();
    await db.insert(savedFlows).values([1, 2, 3].map((n) => ({ userId: "a", clientId: n, label: `F${n}`, data: "{}", updatedAt: new Date(2024, 0, n) })));
    await db.insert(documents).values([1, 2, 3].map((n) => ({ title: `D${n}`, userId: "a", updatedAt: new Date(2024, 1, n) })));
    expect((await listRecentSavedWork(db, "a", 4)).map((r) => r.title)).toEqual(["D3", "D2", "D1", "F3"]);
  });

  it("searches every saved item by title, not just the newest", async () => {
    const db = await freshDb();
    await db.insert(documents).values([
      { title: "Old aff case", userId: "a", updatedAt: new Date("2023-01-01") },
      ...[1, 2, 3, 4, 5].map((n) => ({ title: `Newer doc ${n}`, userId: "a", updatedAt: new Date(2024, 0, n) })),
      { title: "Their aff", userId: "b", updatedAt: new Date("2024-08-01") },
    ]);
    await db.insert(savedFlows).values({ userId: "a", clientId: 5, label: "AFF flow", data: "{}", updatedAt: new Date("2022-05-01") });
    await db.insert(savedRounds).values({ userId: "a", clientId: 9, label: "Finals", data: "{}", updatedAt: new Date("2024-04-01") });
    await db.insert(practiceVsAiDebates).values([
      { userId: "a", topic: "Tariffs", botName: "Affable Bot", data: "{}", updatedAt: new Date("2024-07-15") },
      { userId: "a", topic: "NATO", botName: "Bot", data: "{}", updatedAt: new Date("2024-07-16") },
    ]);

    // The five newer docs would fill a plain list of 5; the search still reaches the old ones.
    expect((await listRecentSavedWork(db, "a", 5, "aff")).map((r) => [r.kind, r.title])).toEqual([
      ["practiceRounds", "Tariffs"],
      ["docs", "Old aff case"],
      ["flows", "AFF flow"],
    ]);
    expect(await listRecentSavedWork(db, "a", 5, "zzz")).toEqual([]);
    // LIKE wildcards in the search are literal.
    expect(await listRecentSavedWork(db, "a", 5, "%")).toEqual([]);
    expect((await listRecentSavedWork(db, "a", 2, "")).map((r) => r.title)).toEqual(["NATO", "Tariffs"]);
  });

  it("finds an item by every word of the search, like the palette's own match", async () => {
    const db = await freshDb();
    await db.insert(documents).values({ title: "Aff case Lexington", userId: "a", updatedAt: new Date("2024-03-01") });
    await db.insert(savedFlows).values({ userId: "a", clientId: 5, label: "Lexington octas flow", data: "{}", updatedAt: new Date("2024-02-01") });
    await db.insert(practiceVsAiDebates).values({ userId: "a", topic: "Tariffs", botName: "Lexington Bot", data: "{}", updatedAt: new Date("2024-01-01") });
    expect((await listRecentSavedWork(db, "a", 8, "lexington aff")).map((r) => [r.kind, r.title])).toEqual([["docs", "Aff case Lexington"]]);
    expect((await listRecentSavedWork(db, "a", 8, "flow octas")).map((r) => r.kind)).toEqual(["flows"]);
    expect((await listRecentSavedWork(db, "a", 8, "tariffs lexington")).map((r) => r.kind)).toEqual(["practiceRounds"]);
    expect((await listRecentSavedWork(db, "a", 8, "lexington")).map((r) => r.kind)).toEqual(["docs", "flows", "practiceRounds"]);
  });

  it("matches a word against the kind label too, like the palette's own match", async () => {
    const db = await freshDb();
    await db.insert(documents).values({ title: "Aff case", userId: "a", updatedAt: new Date("2024-03-01") });
    await db.insert(savedFlows).values([
      { userId: "a", clientId: 5, label: "Aff octas", data: "{}", updatedAt: new Date("2024-02-01") },
      { userId: "a", clientId: 6, label: "Neg quarters", data: "{}", updatedAt: new Date("2024-01-01") },
    ]);
    await db.insert(savedRounds).values({ userId: "a", clientId: 9, label: "Aff finals", data: "{}", updatedAt: new Date("2024-04-01") });
    await db.insert(practiceVsAiDebates).values({ userId: "a", topic: "Tariffs", botName: "Bot", data: "{}", updatedAt: new Date("2024-05-01") });
    await db.insert(savedFlows).values({ userId: "b", clientId: 7, label: "Their flow", data: "{}", updatedAt: new Date("2024-06-01") });

    // "flow" is in no title, but every flow is a Flow; other kinds still need it in the title.
    expect((await listRecentSavedWork(db, "a", 8, "aff flow")).map((r) => [r.kind, r.title])).toEqual([["flows", "Aff octas"]]);
    expect((await listRecentSavedWork(db, "a", 8, "FLOW")).map((r) => r.title)).toEqual(["Aff octas", "Neg quarters"]);
    expect((await listRecentSavedWork(db, "a", 8, "vs ai")).map((r) => r.kind)).toEqual(["practiceRounds"]);
    expect((await listRecentSavedWork(db, "a", 8, "round aff")).map((r) => [r.kind, r.title])).toEqual([["rounds", "Aff finals"]]);
    // A word in no label and no title still finds nothing.
    expect(await listRecentSavedWork(db, "a", 8, "flow zzz")).toEqual([]);
  });

  describe("tool results", () => {
    async function seedTools() {
      const db = await freshDb();
      await db.insert(documents).values({ title: "Lexington aff", userId: "a", updatedAt: new Date("2024-06-01") });
      await db.insert(savedWordCountRounds).values({ userId: "a", clientId: "lex-12", data: JSON.stringify({ roundId: "Lex 12", submittedSpeeches: [{}, {}] }), updatedAt: new Date("2024-05-01") });
      await db.insert(savedDrillSets).values({ userId: "a", clientId: "lex-4", data: JSON.stringify({ drills: [{}] }), updatedAt: new Date("2024-04-01") });
      await db.insert(savedJudgeDecisions).values({
        userId: "a",
        clientId: "jd-1",
        roundId: "r1",
        data: JSON.stringify({ paradigmName: "Tabula Rasa", sideNames: { primary: "Lexington" }, result: { winner: "primary" } }),
        updatedAt: new Date("2024-03-01"),
      });
      await db.insert(savedSpeechSendLog).values({ userId: "a", clientId: "s-1", data: JSON.stringify({ preview: "1AC vs Lexington" }), updatedAt: new Date("2024-02-01") });
      // Someone else's matching decision is never returned.
      await db.insert(savedJudgeDecisions).values({
        userId: "b",
        clientId: "jd-2",
        roundId: "r2",
        data: JSON.stringify({ sideNames: { primary: "Lexington" }, result: { winner: "primary" } }),
        updatedAt: new Date("2024-07-01"),
      });
      return db;
    }

    it("leaves word-count rounds, drill sets, judge decisions and sent speeches out of the newest list", async () => {
      const db = await seedTools();
      expect((await listRecentSavedWork(db, "a")).map((r) => r.kind)).toEqual(["docs"]);
    });

    it("finds them by title in a search, with their deep links, newest first", async () => {
      const db = await seedTools();
      const found = await listRecentSavedWork(db, "a", 10, "lex");
      expect(found.map((r) => [r.kind, r.title, r.href])).toEqual([
        ["docs", "Lexington aff", expect.stringMatching(/^\/reason-editor\?doc=\d+$/)],
        ["wordCountRounds", "Round Lex 12 · 2 speeches", "/word-count?round=lex-12"],
        ["drills", "Round lex-4 · 1 drill", "/practice/debates?section=drills&drillSet=lex-4"],
        ["judgeDecisions", "Lexington wins · Tabula Rasa", "/practice/judge-decision?decision=jd-1"],
        ["speeches", "1AC vs Lexington", "/speech-documents?entry=s-1"],
      ]);
      expect((await listRecentSavedWork(db, "a", 2, "lex")).map((r) => r.kind)).toEqual(["docs", "wordCountRounds"]);
      expect((await listRecentSavedWork(db, "a", 10, "tabula")).map((r) => r.kind)).toEqual(["judgeDecisions"]);
      expect(await listRecentSavedWork(db, "b", 10, "tabula")).toEqual([]);
    });

    it("finds them by their kind label, newest first", async () => {
      const db = await seedTools();
      expect((await listRecentSavedWork(db, "a", 10, "drills")).map((r) => [r.kind, r.title])).toEqual([["drills", "Round lex-4 · 1 drill"]]);
      expect((await listRecentSavedWork(db, "a", 10, "decision lexington")).map((r) => r.kind)).toEqual(["judgeDecisions"]);
      expect((await listRecentSavedWork(db, "a", 10, "sent speech")).map((r) => r.title)).toEqual(["1AC vs Lexington"]);
      expect((await listRecentSavedWork(db, "a", 10, "word count")).map((r) => r.href)).toEqual(["/word-count?round=lex-12"]);
    });
  });
});
