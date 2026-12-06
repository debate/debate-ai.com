/** @fileoverview The cross-kind "Continue where you left off" feed, against in-memory SQLite. */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vitest";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { documents, practiceVsAiDebates, savedFlows, savedRounds, savedWordCountRounds, user } from "../../database/schema";
import { listOwnRecentItems, mergeRecentItems, RECENT_MAX_LIMIT, type SavedItem } from "../saved-data-items";

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b")]);
  return db;
}

const item = (id: number, updatedAt: string): SavedItem => ({ id, title: `#${id}`, updatedAt, href: null });

describe("mergeRecentItems", () => {
  it("interleaves kinds newest first and tags each item with its kind", () => {
    const merged = mergeRecentItems(
      {
        docs: [item(1, "2024-03-01T00:00:00.000Z"), item(2, "2024-01-01T00:00:00.000Z")],
        flows: [item(3, "2024-02-01T00:00:00.000Z")],
        practiceRounds: [item(4, "2024-04-01T00:00:00.000Z")],
      },
      10,
    );
    expect(merged.map((m) => [m.kind, m.id])).toEqual([
      ["practiceRounds", 4],
      ["docs", 1],
      ["flows", 3],
      ["docs", 2],
    ]);
  });

  it("caps the result at limit", () => {
    const docs = [1, 2, 3].map((id) => item(id, `2024-0${id}-01T00:00:00.000Z`));
    expect(mergeRecentItems({ docs }, 2).map((m) => m.id)).toEqual([3, 2]);
  });

  it("breaks updatedAt ties by kind order, then by list order", () => {
    const t = "2024-05-05T00:00:00.000Z";
    const merged = mergeRecentItems({ rounds: [item(9, t)], docs: [item(1, t), item(2, t)] }, 10);
    expect(merged.map((m) => [m.kind, m.id])).toEqual([
      ["docs", 1],
      ["docs", 2],
      ["rounds", 9],
    ]);
  });

  it("returns nothing for an empty input or a non-positive limit", () => {
    expect(mergeRecentItems({}, 5)).toEqual([]);
    expect(mergeRecentItems({ docs: [item(1, "2024-01-01T00:00:00.000Z")] }, 0)).toEqual([]);
    expect(mergeRecentItems({ docs: [item(1, "2024-01-01T00:00:00.000Z")] }, Number.NaN)).toEqual([]);
  });
});

describe("listOwnRecentItems", () => {
  it("merges the caller's docs, flows, rounds and practice debates, skipping folders, history kinds and other users", async () => {
    const db = await freshDb();
    await db.insert(documents).values([
      { title: "Aff case", userId: "a", updatedAt: new Date("2024-03-01") },
      { title: "Folder", userId: "a", isFolder: true, updatedAt: new Date("2024-12-01") },
      { title: "Theirs", userId: "b", updatedAt: new Date("2024-12-01") },
    ]);
    await db.insert(savedFlows).values({ userId: "a", clientId: 7, label: "Octas flow", data: "{}", updatedAt: new Date("2024-05-01") });
    await db.insert(savedRounds).values({ userId: "a", clientId: 9, label: "Finals", data: "{}", updatedAt: new Date("2024-01-01") });
    await db.insert(practiceVsAiDebates).values({ userId: "a", topic: "Tariffs", botName: "Bot", data: "{}", updatedAt: new Date("2024-04-01") });
    await db.insert(savedWordCountRounds).values({ userId: "a", clientId: "r1", data: "{}", updatedAt: new Date("2024-12-01") });

    const items = await listOwnRecentItems(db, "a");
    expect(items.map((i) => [i.kind, i.title])).toEqual([
      ["flows", "Octas flow"],
      ["practiceRounds", "Tariffs"],
      ["docs", "Aff case"],
      ["rounds", "Finals"],
    ]);
    expect(items[0].href).toBe("/debate?flowId=7");
    expect(items[3].href).toBe("/debate?roundId=9");
  });

  it("returns at most limit items, clamped to RECENT_MAX_LIMIT", async () => {
    const db = await freshDb();
    await db.insert(documents).values(Array.from({ length: RECENT_MAX_LIMIT + 3 }, (_, i) => ({ title: `Doc ${i}`, userId: "a", updatedAt: new Date(2024, 0, i + 1) })));
    expect(await listOwnRecentItems(db, "a", 2)).toHaveLength(2);
    expect(await listOwnRecentItems(db, "a", 999)).toHaveLength(RECENT_MAX_LIMIT);
  });

  it("is empty for a user with nothing saved", async () => {
    expect(await listOwnRecentItems(await freshDb(), "b")).toEqual([]);
  });
});
