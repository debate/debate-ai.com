/**
 * @fileoverview `GET /api/settings/saved-data/tools` (the Ctrl/Cmd-K
 * palette's Tool data search) against a real SQLite database: signed-out
 * callers and bad params rejected, only the caller's listable records
 * searched, every word matched against the title or the tool's label, newest
 * first and capped at `limit`.
 */

import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import {
  backfillToolRecordTitles,
  parseToolRecordSearchLimit,
  parseToolRecordSearchQuery,
  listRecentOwnToolRecords,
  RECENT_TOOL_RECORDS_DEFAULT_LIMIT,
  searchOwnToolRecords,
  sortNewestFirst,
  TOOL_RECORD_SEARCH_DEFAULT_LIMIT,
  TOOL_RECORD_TITLE_BACKFILL_BATCH,
  toolRecordRowWords,
  toolRecordTitledFilter,
  toolRecordTitleWords,
} from "@/lib/saved-data/saved-tool-record-search";
import { SQL_TOOL_SEARCH_SCAN_MAX } from "@/lib/saved-data/saved-sql-tool-items";
import { TOOL_RECORD_TITLE_VERSION } from "@/lib/saved-data/saved-tool-record-items";
import { D1_MAX_BOUND_PARAMS } from "@/lib/database/bound-params";
import { and, eq, isNull } from "drizzle-orm";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "user-1";

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db, getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({
  getUserIdOrUnavailable: async () => signedInAs,
  getSessionOrUnavailable: async () => (signedInAs ? { user: { id: signedInAs, name: "Ada" } } : null),
}));

const { GET } = await import("@/app/api/settings/saved-data/tools/route");

const get = (search = "") => GET(new NextRequest(`http://localhost/api/settings/saved-data/tools${search}`));

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 14, 12, minutes));

/** SQL of every query `db` runs from now on. */
let queries: string[] = [];
const logged = async () => drizzle(await freshSchemaClient(), { schema, logger: { logQuery: (query) => void queries.push(query) } });

/** True when a read of the caller's tool records was narrowed by nothing but the user (the newest-records scan). */
const scannedNewest = () => queries.some((q) => /from "saved_tool_records" where "saved_tool_records"\."user_id" = \? order by/.test(q));

/** Titles every untitled or stale row of `userId`, a batch at a time. */
const titleAll = async (userId: string) => {
  while ((await backfillToolRecordTitles(db, userId)) > 0);
};

/** A fresh database with two accounts and a mix of listable, unlisted and foreign tool records. */
const seed = async () => {
  signedInAs = "user-1";
  db = await logged();
  const now = new Date();
  await db.insert(schema.user).values(["user-1", "user-2"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
  await db.insert(schema.savedToolRecords).values([
    { userId: "user-1", collection: "spellcheckDictionary", clientId: "w1", data: JSON.stringify({ id: "w1", word: "Hegemony" }), updatedAt: at(1) },
    { userId: "user-1", collection: "spellcheckDictionary", clientId: "w2", data: JSON.stringify({ id: "w2", word: "Securitization" }), updatedAt: at(3) },
    { userId: "user-1", collection: "trackedArguments", clientId: "a1", data: JSON.stringify({ id: "a1", argBlock: "Hegemony solves war" }), updatedAt: at(2) },
    { userId: "user-1", collection: "debateVideoWatchHistory", clientId: "dQw4w9WgXcQ", data: JSON.stringify({ title: "Hegemony lecture" }), updatedAt: at(5) },
    { userId: "user-1", collection: "notACatalogCollection", clientId: "x", data: JSON.stringify({ title: "Hegemony stray" }), updatedAt: at(6) },
    { userId: "user-2", collection: "spellcheckDictionary", clientId: "w9", data: JSON.stringify({ id: "w9", word: "Hegemony theirs" }), updatedAt: at(9) },
  ]);
};

describe("GET /api/settings/saved-data/tools", () => {
  beforeEach(seed);

  it("rejects a signed-out caller", async () => {
    signedInAs = null;
    expect((await get("?q=hegemony")).status).toBe(401);
  });

  it("rejects a bad limit and an over-long search", async () => {
    for (const search of ["?q=a&limit=0", "?q=a&limit=26", "?q=a&limit=x", "?q=a&limit=1.5", `?q=${"a".repeat(101)}`]) {
      expect((await get(search)).status).toBe(400);
    }
  });

  it("answers no rows for a blank search", async () => {
    expect(await (await get("?q=%20%20")).json()).toEqual({ items: [] });
    expect(await (await get()).json()).toEqual({ items: [] });
  });

  it("finds the caller's listable records by title, newest first, with each tool's label and link", async () => {
    const res = await get("?q=HEGEMONY");
    expect(res.status).toBe(200);
    const { items } = await res.json();
    expect(items).toEqual([
      { collection: "trackedArguments", label: "Argument Library", id: expect.any(Number), title: "Hegemony solves war", updatedAt: at(2).toISOString(), href: "/research/cards" },
      { collection: "spellcheckDictionary", label: "Personal Dictionary", id: expect.any(Number), title: "Hegemony", updatedAt: at(1).toISOString(), href: "/reason-editor" },
    ]);
    // Watch history, unknown collections and another account's rows never come back.
    expect(JSON.stringify(items)).not.toMatch(/lecture|stray|theirs/);
  });

  it("needs every word, met by the title or the tool's label", async () => {
    const { items } = await (await get("?q=dictionary%20securit")).json();
    expect(items.map((i: { title: string }) => i.title)).toEqual(["Securitization"]);
    expect((await (await get("?q=hegemony%20securitization")).json()).items).toEqual([]);
  });

  it("stops at the limit", async () => {
    const { items } = await (await get("?q=e&limit=2")).json();
    expect(items.map((i: { title: string }) => i.title)).toEqual(["Securitization", "Hegemony solves war"]);
  });

  it("answers from stored titles alone once the search has titled every listable row", async () => {
    queries = [];
    const items = await searchOwnToolRecords(db, "user-1", "hegemony");
    expect(items.map((i) => i.title)).toEqual(["Hegemony solves war", "Hegemony"]);
    // The backfill titled all three listable rows in one short pass, so no unnarrowed read followed it.
    expect(scannedNewest()).toBe(false);
    expect(queries.filter((q) => /from "saved_tool_records" where .*"title" LIKE/.test(q))).toHaveLength(1);
    // The label still meets a word; another user's matching row is never read.
    expect((await searchOwnToolRecords(db, "user-1", "dictionary securit")).map((i) => i.title)).toEqual(["Securitization"]);
    expect(JSON.stringify(await searchOwnToolRecords(db, "user-1", "theirs"))).toBe("[]");
  });

  it("scans the newest records when no word can narrow a stored title", async () => {
    queries = [];
    expect((await searchOwnToolRecords(db, "user-1", "e", 2)).map((i) => i.title)).toEqual(["Securitization", "Hegemony solves war"]);
    expect(scannedNewest()).toBe(true);
    // No backfill or column check runs for a search that can't use the titles.
    expect(queries.some((q) => /^update/.test(q))).toBe(false);
  });
});

describe("tool data search past the newest records", () => {
  beforeEach(async () => {
    db = await logged();
    const now = new Date();
    await db.insert(schema.user).values({ id: "user-1", name: "user-1", email: "user-1@example.com", createdAt: now, updatedAt: now });
    // Two old records, then a full scan's worth of newer filler that matches nothing searched below.
    await db.insert(schema.savedToolRecords).values([
      { userId: "user-1", collection: "judgeProfiles", clientId: "Smith", data: JSON.stringify({ judgeId: "Smith", roundsJudged: 4 }), updatedAt: at(0) },
      { userId: "user-1", collection: "spellcheckDictionary", clientId: "old", data: JSON.stringify({ id: "old", word: "Biopower" }), updatedAt: new Date(Date.UTC(2026, 0, 1)) },
    ]);
    const filler = Array.from({ length: SQL_TOOL_SEARCH_SCAN_MAX }, (_, i) => ({
      userId: "user-1",
      collection: "spellcheckDictionary",
      clientId: `f${i}`,
      data: JSON.stringify({ id: `f${i}`, word: `filler${i}` }),
      updatedAt: at(10 + (i % 40)),
    }));
    for (let i = 0; i < filler.length; i += 400) await db.insert(schema.savedToolRecords).values(filler.slice(i, i + 400));
    await db.insert(schema.savedToolRecords).values({ userId: "user-1", collection: "trackedArguments", clientId: "new", data: JSON.stringify({ id: "new", argBlock: "Biopower critique" }), updatedAt: at(59) });
  });

  it("finds a record older than the newest scan by a word written in it, after newer matches", async () => {
    const items = await searchOwnToolRecords(db, "user-1", "biopower");
    expect(items.map((i) => i.title)).toEqual(["Biopower critique", "Biopower"]);
    expect(new Set(items.map((i) => i.id)).size).toBe(2);
    expect((await searchOwnToolRecords(db, "user-1", "biopower", 1)).map((i) => i.title)).toEqual(["Biopower critique"]);
  });

  it("lets the tool's label meet a word while the record meets the rest, newest first", async () => {
    const items = await searchOwnToolRecords(db, "user-1", "judge smith");
    expect(items).toEqual([expect.objectContaining({ collection: "judgeProfiles", label: "Judge Profiles" })]);
    expect(items[0].title).toMatch(/Smith/);
  });

  it("keeps the label words out of the older read but still needs them in title or label", async () => {
    expect((await searchOwnToolRecords(db, "user-1", "dictionary biopower")).map((i) => i.title)).toEqual(["Biopower"]);
    expect(await searchOwnToolRecords(db, "user-1", "personal dictionary nothing-here")).toEqual([]);
  });

  it("finds an older record by a word only its title builder writes once the title is stored", async () => {
    // "4-2" is built from `record.wins` / `record.losses`; it is nowhere in the JSON.
    const team = (clientId: string, title: string | null) => ({
      userId: "user-1",
      collection: "opponentTeamProfiles",
      clientId,
      data: JSON.stringify({ teamId: clientId, record: { wins: 4, losses: 2 } }),
      title,
      updatedAt: new Date(Date.UTC(2025, 0, 1)),
    });
    await db.insert(schema.savedToolRecords).values([team("Lincoln AB", "Lincoln AB · 4-2"), team("Garfield CD", null)]);
    const found = await searchOwnToolRecords(db, "user-1", "lincoln 4-2");
    expect(found.map((i) => i.title)).toEqual(["Lincoln AB · 4-2"]);
    expect((await searchOwnToolRecords(db, "user-1", "garfield")).map((i) => i.title)).toEqual(["Garfield CD · 4-2"]);
  });

  it("titles untitled older rows as it searches, so a builder-only word then finds them", async () => {
    const garfield = {
      userId: "user-1",
      collection: "opponentTeamProfiles",
      clientId: "Garfield CD",
      data: JSON.stringify({ teamId: "Garfield CD", record: { wins: 4, losses: 2 } }),
      updatedAt: new Date(Date.UTC(2025, 0, 1)),
    };
    await db.insert(schema.savedToolRecords).values(garfield);
    // The first search's backfill runs before its older read, so the oldest untitled row is found at once.
    expect((await searchOwnToolRecords(db, "user-1", "garfield 4-2")).map((i) => i.title)).toEqual(["Garfield CD · 4-2"]);
    const [row] = await db
      .select({ title: schema.savedToolRecords.title, updatedAt: schema.savedToolRecords.updatedAt })
      .from(schema.savedToolRecords)
      .where(eq(schema.savedToolRecords.clientId, "Garfield CD"));
    expect(row).toEqual({ title: "Garfield CD · 4-2", updatedAt: garfield.updatedAt });
  });

  it("still searches when the backfill fails", async () => {
    const failing = new Proxy(db, {
      get: (target, key, receiver) =>
        key === "update" ? () => { throw new Error("write failed") } : Reflect.get(target, key, receiver),
    });
    expect((await searchOwnToolRecords(failing, "user-1", "biopower")).map((i) => i.title)).toEqual(["Biopower critique", "Biopower"]);
  });

  it("still checks a stored title against the record, so a stale title never shows a non-match", async () => {
    await db.insert(schema.savedToolRecords).values({
      userId: "user-1",
      collection: "spellcheckDictionary",
      clientId: "stale",
      data: JSON.stringify({ id: "stale", word: "Deterrence" }),
      title: "Biopower stale",
      updatedAt: new Date(Date.UTC(2025, 0, 1)),
    });
    expect((await searchOwnToolRecords(db, "user-1", "stale biopower")).map((i) => i.title)).toEqual([]);
  });

  it("keeps the newest-records scan while a batch or more of rows is still untitled", async () => {
    queries = [];
    expect((await searchOwnToolRecords(db, "user-1", "biopower")).map((i) => i.title)).toEqual(["Biopower critique", "Biopower"]);
    expect(scannedNewest()).toBe(true);
  });

  it("finds the same records, old and new, from stored titles alone once every row is titled", async () => {
    await titleAll("user-1");
    queries = [];
    expect((await searchOwnToolRecords(db, "user-1", "biopower")).map((i) => i.title)).toEqual(["Biopower critique", "Biopower"]);
    expect((await searchOwnToolRecords(db, "user-1", "biopower", 1)).map((i) => i.title)).toEqual(["Biopower critique"]);
    expect((await searchOwnToolRecords(db, "user-1", "judge smith")).map((i) => i.title)).toEqual(["Smith · 4 rounds"]);
    // A builder-only word ("rounds" is in no label, "4" in no JSON key name) is found through the stored title.
    expect((await searchOwnToolRecords(db, "user-1", "4 rounds")).map((i) => i.title)).toEqual(["Smith · 4 rounds"]);
    expect((await searchOwnToolRecords(db, "user-1", "filler1999 filler")).map((i) => i.title)).toEqual(["filler1999"]);
    expect(scannedNewest()).toBe(false);
  });

  it("falls back to the newest-records scan when the backfill fails on a fully titled account", async () => {
    await titleAll("user-1");
    const failing = new Proxy(db, {
      get: (target, key, receiver) =>
        key === "update" ? () => { throw new Error("write failed") } : Reflect.get(target, key, receiver),
    });
    // Mark one row stale so the backfill has something to write, and fail.
    await db.update(schema.savedToolRecords).set({ titleVersion: TOOL_RECORD_TITLE_VERSION - 1 }).where(eq(schema.savedToolRecords.clientId, "Smith"));
    queries = [];
    expect((await searchOwnToolRecords(failing, "user-1", "biopower")).map((i) => i.title)).toEqual(["Biopower critique", "Biopower"]);
    expect(scannedNewest()).toBe(true);
  });

  it("titles a stale row in the same search that then reads stored titles alone", async () => {
    await titleAll("user-1");
    await db
      .update(schema.savedToolRecords)
      .set({ title: "Smith (old wording)", titleVersion: TOOL_RECORD_TITLE_VERSION - 1 })
      .where(eq(schema.savedToolRecords.clientId, "Smith"));
    queries = [];
    expect((await searchOwnToolRecords(db, "user-1", "smith rounds")).map((i) => i.title)).toEqual(["Smith · 4 rounds"]);
    expect(scannedNewest()).toBe(false);
  });

  it("finds nothing older when every word could come from a tool's label", async () => {
    // "profiles" narrows nothing in SQL, so only the newest scan is searched and the old judge profile is missed.
    expect(await searchOwnToolRecords(db, "user-1", "judge profiles")).toEqual([]);
  });
});

describe("backfillToolRecordTitles", () => {
  /** The caller's untitled rows' client ids, watch history and the uncatalogued row (never titled) left out. */
  const untitled = async () =>
    (await db.select({ clientId: schema.savedToolRecords.clientId }).from(schema.savedToolRecords).where(and(eq(schema.savedToolRecords.userId, "user-1"), isNull(schema.savedToolRecords.title))))
      .map((row) => row.clientId)
      .filter((id) => id !== "dQw4w9WgXcQ" && id !== "x")
      .sort();

  beforeEach(async () => {
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["user-1", "user-2"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    await db.insert(schema.savedToolRecords).values([
      { userId: "user-1", collection: "judgeProfiles", clientId: "Smith", data: JSON.stringify({ judgeId: "Smith", roundsJudged: 4 }), updatedAt: at(1) },
      { userId: "user-1", collection: "spellcheckDictionary", clientId: "w1", data: JSON.stringify({ id: "w1", word: "Kept" }), title: "Kept as stored", titleVersion: TOOL_RECORD_TITLE_VERSION, updatedAt: at(0) },
      { userId: "user-1", collection: "debateVideoWatchHistory", clientId: "dQw4w9WgXcQ", data: "{}", updatedAt: at(0) },
      { userId: "user-1", collection: "notACatalogCollection", clientId: "x", data: "{}", updatedAt: at(0) },
      { userId: "user-2", collection: "spellcheckDictionary", clientId: "w9", data: JSON.stringify({ id: "w9", word: "Theirs" }), updatedAt: at(0) },
    ]);
  });

  it("titles the caller's untitled listable rows and nothing else", async () => {
    expect(await backfillToolRecordTitles(db, "user-1")).toBe(1);
    const rows = await db.select({ userId: schema.savedToolRecords.userId, clientId: schema.savedToolRecords.clientId, title: schema.savedToolRecords.title }).from(schema.savedToolRecords);
    expect(rows).toEqual(
      expect.arrayContaining([
        { userId: "user-1", clientId: "Smith", title: "Smith · 4 rounds" },
        { userId: "user-1", clientId: "w1", title: "Kept as stored" },
        { userId: "user-1", clientId: "dQw4w9WgXcQ", title: null },
        { userId: "user-1", clientId: "x", title: null },
        { userId: "user-2", clientId: "w9", title: null },
      ]),
    );
    // Rows that never get a title don't keep being picked.
    expect(await backfillToolRecordTitles(db, "user-1")).toBe(0);
  });

  it("titles at most one batch per call, oldest first", async () => {
    const words = Array.from({ length: TOOL_RECORD_TITLE_BACKFILL_BATCH + 5 }, (_, i) => ({
      userId: "user-1",
      collection: "spellcheckDictionary",
      clientId: `b${i}`,
      data: JSON.stringify({ id: `b${i}`, word: `word${i}` }),
      updatedAt: new Date(Date.UTC(2025, 0, 1, 0, i)),
    }));
    await db.insert(schema.savedToolRecords).values(words);
    expect(await backfillToolRecordTitles(db, "user-1")).toBe(TOOL_RECORD_TITLE_BACKFILL_BATCH);
    // The five newest words and the (newer still) judge profile are what's left.
    expect(await untitled()).toEqual(["Smith", "b30", "b31", "b32", "b33", "b34"]);
    expect(await backfillToolRecordTitles(db, "user-1", 2)).toBe(2);
    expect(await untitled()).toEqual(["Smith", "b32", "b33", "b34"]);
    // A batch over the cap is held to it; this one is all that remains.
    expect(await backfillToolRecordTitles(db, "user-1", 500)).toBe(4);
    expect(await untitled()).toEqual([]);
    expect(await backfillToolRecordTitles(db, "user-1", 0)).toBe(0);
  });

  it("rewrites titles an older title builder stored, and only those, keeping updated_at", async () => {
    const V = TOOL_RECORD_TITLE_VERSION;
    await db.insert(schema.savedToolRecords).values([
      { userId: "user-1", collection: "judgeProfiles", clientId: "Lee", data: JSON.stringify({ judgeId: "Lee", roundsJudged: 2 }), title: "Lee (old wording)", titleVersion: V - 1, updatedAt: at(0) },
      { userId: "user-1", collection: "judgeProfiles", clientId: "Kim", data: JSON.stringify({ judgeId: "Kim", roundsJudged: 3 }), title: "Kim as stored", titleVersion: V, updatedAt: at(0) },
      { userId: "user-2", collection: "judgeProfiles", clientId: "Lee", data: JSON.stringify({ judgeId: "Lee", roundsJudged: 2 }), title: "Theirs (old wording)", titleVersion: V - 1, updatedAt: at(0) },
      // A titled row with no version was written by version 1, older than the current builders.
      { userId: "user-1", collection: "opponentRoundRecords", clientId: "r1", data: JSON.stringify({ id: "r1", teamId: "Westlake AB", tournamentName: "Glenbrooks", date: "2026-11-14", side: "neg", won: false }), title: "Glenbrooks", updatedAt: at(0) },
    ]);
    const row = async (userId: string, clientId: string) =>
      (
        await db
          .select({ title: schema.savedToolRecords.title, titleVersion: schema.savedToolRecords.titleVersion, updatedAt: schema.savedToolRecords.updatedAt })
          .from(schema.savedToolRecords)
          .where(and(eq(schema.savedToolRecords.userId, userId), eq(schema.savedToolRecords.clientId, clientId)))
      )[0];
    // Untitled rows go first, even when a stale row is older: the untitled Smith (at 1) before the stale Lee (at 0).
    expect(await backfillToolRecordTitles(db, "user-1", 1)).toBe(1);
    expect(await row("user-1", "Smith")).toMatchObject({ title: "Smith · 4 rounds", titleVersion: V });
    expect((await row("user-1", "Lee"))?.title).toBe("Lee (old wording)");
    expect(await backfillToolRecordTitles(db, "user-1")).toBe(2);
    expect(await row("user-1", "Lee")).toEqual({ title: "Lee · 2 rounds", titleVersion: V, updatedAt: at(0) });
    expect(await row("user-1", "r1")).toEqual({ title: "Westlake AB · Glenbrooks · 2026-11-14 · Neg · Loss", titleVersion: V, updatedAt: at(0) });
    // Current titles are left as stored.
    expect(await row("user-1", "Kim")).toMatchObject({ title: "Kim as stored", titleVersion: V });
    expect(await row("user-1", "w1")).toMatchObject({ title: "Kept as stored", titleVersion: V });
    // Another user's stale row is theirs to refresh.
    expect((await row("user-2", "Lee"))?.title).toBe("Theirs (old wording)");
    expect(await backfillToolRecordTitles(db, "user-1")).toBe(0);
  });

  it("fits one update inside D1's bound-parameter ceiling", () => {
    expect(3 * TOOL_RECORD_TITLE_BACKFILL_BATCH + 1).toBeLessThanOrEqual(D1_MAX_BOUND_PARAMS);
  });
});

describe("tool record search params", () => {
  it("keeps only words SQL can require in the stored record", () => {
    expect(toolRecordRowWords("Judge SMITH")).toEqual(["smith"]);
    expect(toolRecordRowWords("profiles ·  café say\"hi\" 4-2")).toEqual(["4-2"]);
    expect(toolRecordRowWords("dictionary")).toEqual([]);
  });

  it("keeps every ASCII word not in a tool label for the stored-title filter", () => {
    expect(toolRecordTitleWords("Judge SMITH 4-2")).toEqual(["smith", "4-2"]);
    expect(toolRecordTitleWords("profiles ·  café say\"hi\" +1")).toEqual(["say\"hi\"", "+1"]);
    expect(toolRecordTitleWords("dictionary")).toEqual([]);
  });

  it("builds a stored-title filter only when a title word qualifies", () => {
    expect(toolRecordTitledFilter("judge smith")).toBeDefined();
    expect(toolRecordTitledFilter("judge profiles")).toBeUndefined();
    expect(toolRecordTitledFilter("  ")).toBeUndefined();
  });


  it("defaults the limit and accepts 1–25", () => {
    expect(parseToolRecordSearchLimit(null)).toBe(TOOL_RECORD_SEARCH_DEFAULT_LIMIT);
    expect(parseToolRecordSearchLimit("")).toBe(TOOL_RECORD_SEARCH_DEFAULT_LIMIT);
    expect(parseToolRecordSearchLimit("25")).toBe(25);
    expect(parseToolRecordSearchLimit("-1")).toBeNull();
  });

  it("trims the query and refuses one over 100 characters", () => {
    expect(parseToolRecordSearchQuery(null)).toBe("");
    expect(parseToolRecordSearchQuery("  judge  ")).toBe("judge");
    expect(parseToolRecordSearchQuery("a".repeat(100))).toHaveLength(100);
    expect(parseToolRecordSearchQuery("a".repeat(101))).toBeNull();
  });

  it("returns nothing for a zero limit without reading", async () => {
    const neverRead = { select: () => { throw new Error("read") } } as unknown as Parameters<typeof searchOwnToolRecords>[0];
    expect(await searchOwnToolRecords(neverRead, "user-1", "x", 0)).toEqual([]);
    expect(await searchOwnToolRecords(neverRead, "user-1", "   ")).toEqual([]);
  });

  describe("?recent=1 (the palette's empty-box list)", () => {
    beforeEach(seed);

    it("lists the caller's newest listable records, titled and linked like a search hit", async () => {
      const res = await get("?recent=1");
      expect(res.status).toBe(200);
      const { items } = await res.json();
      expect(items).toEqual([
        { collection: "spellcheckDictionary", label: "Personal Dictionary", id: expect.any(Number), title: "Securitization", updatedAt: at(3).toISOString(), href: "/reason-editor" },
        { collection: "trackedArguments", label: "Argument Library", id: expect.any(Number), title: "Hegemony solves war", updatedAt: at(2).toISOString(), href: "/research/cards" },
        { collection: "spellcheckDictionary", label: "Personal Dictionary", id: expect.any(Number), title: "Hegemony", updatedAt: at(1).toISOString(), href: "/reason-editor" },
      ]);
      // Newer watch history, unknown collections and another account's rows never come back.
      expect(JSON.stringify(items)).not.toMatch(/lecture|stray|theirs/);
    });

    it("defaults to a short list and honours the limit", async () => {
      const many = Array.from({ length: RECENT_TOOL_RECORDS_DEFAULT_LIMIT + 3 }, (_, i) => ({
        userId: "user-1",
        collection: "spellcheckDictionary",
        clientId: `m${i}`,
        data: JSON.stringify({ id: `m${i}`, word: `Word${i}` }),
        updatedAt: at(10 + i),
      }));
      await db.insert(schema.savedToolRecords).values(many);
      expect((await (await get("?recent=1")).json()).items).toHaveLength(RECENT_TOOL_RECORDS_DEFAULT_LIMIT);
      expect((await (await get("?recent=1&limit=")).json()).items).toHaveLength(RECENT_TOOL_RECORDS_DEFAULT_LIMIT);
      // Each tool's newest record comes before any tool's second, so the older argument beats Word5.
      const { items } = await (await get("?recent=1&limit=2")).json();
      expect(items.map((i: { title: string }) => i.title)).toEqual(["Word6", "Hegemony solves war"]);
    });

    it("spreads the list across tools so one busy tool can't fill every slot", async () => {
      await db.insert(schema.savedToolRecords).values([
        ...Array.from({ length: 10 }, (_, i) => ({
          userId: "user-1",
          collection: "spellcheckDictionary",
          clientId: `busy${i}`,
          data: JSON.stringify({ id: `busy${i}`, word: `Busy${i}` }),
          updatedAt: at(40 + i),
        })),
        { userId: "user-1", collection: "judgeProfiles", clientId: "j1", data: JSON.stringify({ id: "j1", name: "Judge Rivera" }), updatedAt: at(4) },
        // Another account's newer records of a third tool never take a slot.
        { userId: "user-2", collection: "trackedArguments", clientId: "a9", data: JSON.stringify({ id: "a9", argBlock: "Theirs" }), updatedAt: at(59) },
      ]);
      queries = [];
      const items = await listRecentOwnToolRecords(db, "user-1", 4);
      // Newest of each of the three tools, then the busy tool's second, shown newest first.
      expect(items.map((i) => i.title)).toEqual(["Busy9", "Busy8", "Judge Rivera", "Hegemony solves war"]);
      expect(items.map((i) => i.collection)).toEqual(["spellcheckDictionary", "spellcheckDictionary", "judgeProfiles", "trackedArguments"]);
      // Still one read, ranked per tool in SQL.
      const reads = queries.filter((q) => /from "saved_tool_records"/.test(q));
      expect(reads).toHaveLength(1);
      expect(reads[0]).toMatch(/row_number\(\) over \(partition by ("saved_tool_records"\.)?"collection"/);
    });

    it("fills with each tool's next-newest records when there are fewer tools than slots", async () => {
      const items = await listRecentOwnToolRecords(db, "user-1", 25);
      expect(items.map((i) => i.title)).toEqual(["Securitization", "Hegemony solves war", "Hegemony"]);
      const two = await listRecentOwnToolRecords(db, "user-1", 2);
      expect(two.map((i) => i.title)).toEqual(["Securitization", "Hegemony solves war"]);
    });

    it("breaks a tie on time by the newer id, the same within a tool and across tools", async () => {
      await db.insert(schema.savedToolRecords).values([
        { userId: "user-1", collection: "judgeProfiles", clientId: "t1", data: JSON.stringify({ id: "t1", name: "Tie first" }), updatedAt: at(50) },
        { userId: "user-1", collection: "judgeProfiles", clientId: "t2", data: JSON.stringify({ id: "t2", name: "Tie second" }), updatedAt: at(50) },
        { userId: "user-1", collection: "trackedArguments", clientId: "t3", data: JSON.stringify({ id: "t3", argBlock: "Tie third" }), updatedAt: at(50) },
      ]);
      const items = await listRecentOwnToolRecords(db, "user-1", 3);
      expect(items.map((i) => i.title)).toEqual(["Tie third", "Tie second", "Securitization"]);
    });

    it("keeps unlisted collections out in SQL, so they can't crowd the list out", async () => {
      await db.insert(schema.savedToolRecords).values(
        Array.from({ length: 30 }, (_, i) => ({
          userId: "user-1",
          collection: "debateVideoWatchHistory",
          clientId: `v${i}`,
          data: JSON.stringify({ title: `Lecture ${i}` }),
          updatedAt: at(30 + i),
        })),
      );
      queries = [];
      const items = await listRecentOwnToolRecords(db, "user-1", 2);
      expect(items.map((i) => i.title)).toEqual(["Securitization", "Hegemony solves war"]);
      expect(queries.filter((q) => /from "saved_tool_records"/.test(q))).toHaveLength(1);
      expect(queries.some((q) => /"collection" in \(/.test(q) && !q.includes("'debateVideoWatchHistory'"))).toBe(true);
    });

    it("answers an empty list for an account with no tool records", async () => {
      signedInAs = "user-3";
      expect(await (await get("?recent=1")).json()).toEqual({ items: [] });
    });

    it("rejects a signed-out caller, a bad flag and a search combined with it", async () => {
      expect((await get("?recent=yes")).status).toBe(400);
      expect((await get("?recent=1&q=hegemony")).status).toBe(400);
      expect((await get("?recent=1&limit=26")).status).toBe(400);
      signedInAs = null;
      expect((await get("?recent=1")).status).toBe(401);
    });

    it("returns nothing for a zero limit without reading", async () => {
      const neverRead = { select: () => { throw new Error("read") } } as unknown as Parameters<typeof listRecentOwnToolRecords>[0];
      expect(await listRecentOwnToolRecords(neverRead, "user-1", 0)).toEqual([]);
    });
  });
});

describe("sortNewestFirst", () => {
  const row = (id: number, updatedAt: Date | null) => ({ id, collection: "judgeProfiles", clientId: String(id), data: "{}", updatedAt });

  it("orders by time, newest first, then by the higher id", () => {
    const rows = [row(1, at(1)), row(2, at(3)), row(3, at(3)), row(4, at(2))];
    expect(sortNewestFirst(rows).map((r) => r.id)).toEqual([3, 2, 4, 1]);
    // The input is left as it was.
    expect(rows.map((r) => r.id)).toEqual([1, 2, 3, 4]);
  });

  it("puts a missing or unreadable time last, by id", () => {
    const rows = [row(1, null), row(2, new Date(Number.NaN)), row(3, at(1))];
    expect(sortNewestFirst(rows).map((r) => r.id)).toEqual([3, 2, 1]);
  });
});
