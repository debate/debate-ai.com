/**
 * @fileoverview The account "Saved to your account" counts, against a real
 * in-memory SQLite database (correlated subqueries can't be seen through a
 * mocked drizzle handle).
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { debateChallenges, documents, savedFlows, savedLearnDecks, savedQuickCards, savedRoundPairings, savedRounds, savedToolRecords, user } from "../../database/schema";
import { TOOL_RECORD_COLLECTIONS } from "@debate-ai/research-evidence/src/account-sync/toolRecordCollections";
import { APP_ROUTES } from "@debate-ai/webview/routes/index";
import { countOwnOnlineDebates, loadOwnSavedData, SAVED_DATA_KINDS, SAVED_SQL_TOOLS, UNLINKED_TOOL_COLLECTIONS } from "../saved-data";

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  return drizzle(client, { schema });
}

const userRow = (id: string) => ({
  id,
  name: `User ${id}`,
  email: `${id}@example.com`,
  createdAt: new Date("2024-09-01"),
  updatedAt: new Date("2024-09-01"),
});

describe("loadOwnSavedData", () => {
  it("counts only the caller's saved work, per kind", async () => {
    const db = await freshDb();
    await db.insert(user).values([userRow("a"), userRow("b")]);
    await db.insert(documents).values([
      { title: "One", userId: "a" },
      { title: "Two", userId: "a" },
      { title: "Other", userId: "b" },
    ]);
    await db.insert(savedFlows).values([
      { userId: "a", clientId: 1, data: "{}" },
      { userId: "b", clientId: 1, data: "{}" },
      { userId: "b", clientId: 2, data: "{}" },
    ]);
    await db.insert(savedRounds).values({ userId: "a", clientId: 1, data: "{}" });

    const summary = await loadOwnSavedData(db, "a");
    const byKey = Object.fromEntries(summary.items.map((item) => [item.key, item.count]));
    expect(byKey).toMatchObject({ docs: 2, flows: 1, rounds: 1, drills: 0 });
    const hrefs = Object.fromEntries(summary.items.map((item) => [item.key, item.href]));
    expect(hrefs).toMatchObject({ docs: "/reason-editor", flows: "/debate", wordCountRounds: "/word-count", drills: "/practice/drills" });
    expect(summary.total).toBe(4);
  });

  it("lists the caller's tool-record collections, skipping unknown keys and watch history", async () => {
    const db = await freshDb();
    await db.insert(user).values([userRow("a"), userRow("b")]);
    await db.insert(savedToolRecords).values([
      { userId: "a", collection: "flowKeymap", clientId: "x", data: "{}" },
      { userId: "a", collection: "flowKeymap", clientId: "y", data: "{}" },
      { userId: "a", collection: "debateVideoWatchHistory", clientId: "v", data: "{}" },
      { userId: "a", collection: "retiredCollection", clientId: "z", data: "{}" },
      { userId: "b", collection: "flowKeymap", clientId: "x", data: "{}" },
    ]);

    const summary = await loadOwnSavedData(db, "a");
    expect(summary.tools).toEqual([{ collection: "flowKeymap", label: "Flow Editor Shortcuts", count: 2, href: "/debate" }]);
    expect(summary.total).toBe(2);
  });

  it("counts the caller's rows in tools' own SQL tables, largest first, skipping empty ones", async () => {
    const db = await freshDb();
    await db.insert(user).values([userRow("a"), userRow("b")]);
    await db.insert(savedRoundPairings).values([
      { userId: "a", clientId: "p1", data: "{}" },
      { userId: "a", clientId: "p2", data: "{}" },
      { userId: "b", clientId: "p1", data: "{}" },
    ]);
    await db.insert(savedQuickCards).values({ userId: "a", clientId: "q1", data: "{}" });
    await db.insert(savedLearnDecks).values([
      { userId: "a", clientId: "d1", data: "{}" },
      { userId: "a", clientId: "d2", data: "{}" },
    ]);

    const summary = await loadOwnSavedData(db, "a");
    expect(summary.sqlTools).toEqual([
      { key: "roundPairings", label: "Briefings", count: 2, href: "/research?section=briefings", restorable: true },
      { key: "learnDecks", label: "Flashcard decks", count: 2, href: "/reason-editor", restorable: true },
      { key: "quickCards", label: "Quick cards", count: 1, href: "/reason-editor", restorable: true },
    ]);
    expect(summary.total).toBe(5);

    const other = await loadOwnSavedData(db, "b");
    expect(other.sqlTools).toEqual([expect.objectContaining({ key: "roundPairings", count: 1 })]);
    expect(other.total).toBe(1);
  });

  it("counts Online Challenges rounds the caller started or was challenged into, linked to the board", async () => {
    const db = await freshDb();
    await db.insert(user).values([userRow("a"), userRow("b"), userRow("c")]);
    const round = (id: string, challengerId: string, opponentId: string | null, status = "active") => ({
      id,
      challengerId,
      opponentId,
      opponentKind: opponentId ? "user" : "ai",
      format: "pf",
      topic: "Resolved: something",
      challengerSide: "aff",
      status,
    });
    await db.insert(debateChallenges).values([
      round("r1", "a", "b"),
      round("r2", "b", "a", "complete"),
      round("r3", "a", null, "pending"),
      round("r4", "b", "c"),
    ]);

    const summary = await loadOwnSavedData(db, "a");
    const online = summary.items.find((item) => item.key === "onlineDebates");
    expect(online).toEqual({ key: "onlineDebates", label: "Online debates", count: 3, href: "/practice/debates?section=challenges" });
    expect(summary.total).toBe(3);
    expect(await countOwnOnlineDebates(db, "c")).toBe(1);
    expect(await countOwnOnlineDebates(db, "missing")).toBe(0);
  });

  it("reads 0 online debates instead of failing the summary when the challenges table can't be read", async () => {
    const db = await freshDb();
    await db.insert(user).values(userRow("a"));
    await db.insert(documents).values({ title: "One", userId: "a" });
    // The schema guard has already run in this isolate, so the table stays missing.
    await countOwnOnlineDebates(db, "a");
    await db.run(sql`DROP TABLE debate_challenges`);

    const summary = await loadOwnSavedData(db, "a");
    expect(summary.items.find((item) => item.key === "onlineDebates")?.count).toBe(0);
    expect(summary.items.find((item) => item.key === "docs")?.count).toBe(1);
    expect(summary.total).toBe(1);
  });

  it("returns zeros for an account with nothing saved or an unknown id", async () => {
    const db = await freshDb();
    await db.insert(user).values(userRow("a"));
    for (const id of ["a", "missing"]) {
      const summary = await loadOwnSavedData(db, id);
      expect(summary.total).toBe(0);
      expect(summary.tools).toEqual([]);
      expect(summary.sqlTools).toEqual([]);
      expect(summary.items.every((item) => item.count === 0)).toBe(true);
    }
  });
});

/**
 * Pages the Next app router serves itself rather than through `APP_ROUTES`,
 * each with the `page.tsx` that serves it — the help docs at `/docs`, where
 * the toolbar's Flow chart keeps the `pageFlowCharts` collection.
 */
const APP_DIR_PAGES: ReadonlyArray<{ pattern: string; file: string }> = [
  { pattern: "/docs", file: "docs/(pages)/[[...slug]]/page.tsx" },
];

describe("saved-data open links", () => {
  const routes = new Set([...APP_ROUTES.map((route) => route.pattern), ...APP_DIR_PAGES.map((page) => page.pattern)]);

  it("only counts an app-router page whose page file exists", () => {
    const appDir = join(import.meta.dirname, "..", "..", "..", "app");
    for (const page of APP_DIR_PAGES) expect(existsSync(join(appDir, page.file)), `${page.pattern} → app/${page.file}`).toBe(true);
  });
  const path = (href: string) => href.split("?")[0];

  it("points every saved kind at a page the app actually serves", () => {
    for (const kind of SAVED_DATA_KINDS) expect(routes, `${kind.key} → ${kind.href}`).toContain(path(kind.href));
  });

  it("points every tool SQL table at a page the app actually serves, with one unique key each", () => {
    for (const tool of SAVED_SQL_TOOLS) expect(routes, `${tool.key} → ${tool.href}`).toContain(path(tool.href));
    const keys = [...SAVED_DATA_KINDS.map((k) => k.key as string), ...SAVED_SQL_TOOLS.map((t) => t.key)];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("points every synced tool collection at a page the app actually serves, bar the declared gaps", () => {
    for (const c of TOOL_RECORD_COLLECTIONS) {
      if (UNLINKED_TOOL_COLLECTIONS.has(c.key)) expect(routes, `${c.key} is served again; drop it from UNLINKED_TOOL_COLLECTIONS`).not.toContain(path(c.href));
      else expect(routes, `${c.key} → ${c.href}`).toContain(path(c.href));
    }
  });

  it("links saved vulnerability reports to the routed Response-Outcome Charts page", async () => {
    expect(UNLINKED_TOOL_COLLECTIONS.has("vulnerabilityReports")).toBe(false);
    expect(routes).toContain("/coaching/outcomes");
    const db = await freshDb();
    await db.insert(user).values(userRow("a"));
    await db.insert(savedToolRecords).values({ userId: "a", collection: "vulnerabilityReports", clientId: "r", data: "{}" });
    const summary = await loadOwnSavedData(db, "a");
    expect(summary.tools).toEqual([expect.objectContaining({ collection: "vulnerabilityReports", count: 1, href: "/coaching/outcomes" })]);
  });
});
