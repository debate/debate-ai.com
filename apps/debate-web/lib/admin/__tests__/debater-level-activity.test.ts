/**
 * @fileoverview Admin Debater Level activity report: parse lifetime counts
 * from synced progress blobs and join them to accounts.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { savedToolRecords, user } from "../../database/schema";
import {
  DEBATER_ACTIVITY_KINDS,
  DEBATER_LEVEL_CLIENT_ID,
  DEBATER_LEVEL_COLLECTION,
  loadDebaterLevelActivity,
  parseLifetimeCounts,
} from "../debater-level-activity";

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  return drizzle(client, { schema });
}

function userRow(id: string) {
  return {
    id,
    name: `User ${id}`,
    email: `${id}@example.com`,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
  };
}

describe("parseLifetimeCounts", () => {
  it("fills every known kind and ignores unknown / bad values", () => {
    const counts = parseLifetimeCounts({
      totalXp: 42,
      lifetimeCounts: {
        card_cut: 3,
        rebuttal_redo: 1.9,
        speech_delivered: -2,
        drill_practiced: "x",
        bogus: 99,
      },
    });
    expect(counts.card_cut).toBe(3);
    expect(counts.rebuttal_redo).toBe(1);
    expect(counts.speech_delivered).toBe(0);
    expect(counts.drill_practiced).toBe(0);
    expect(Object.keys(counts).sort()).toEqual([...DEBATER_ACTIVITY_KINDS].sort());
  });

  it("returns zeros for malformed blobs", () => {
    expect(parseLifetimeCounts(null).card_cut).toBe(0);
    expect(parseLifetimeCounts({ lifetimeCounts: null }).practice_round).toBe(0);
  });
});

describe("loadDebaterLevelActivity", () => {
  it("returns one row per account with lifetime counts, sorted by total XP", async () => {
    const db = await freshDb();
    await db.insert(user).values([userRow("a"), userRow("b"), userRow("c")]);
    await db.insert(savedToolRecords).values([
      {
        userId: "a",
        collection: DEBATER_LEVEL_COLLECTION,
        clientId: DEBATER_LEVEL_CLIENT_ID,
        data: JSON.stringify({
          totalXp: 50,
          lifetimeCounts: { card_cut: 2, video_watched: 5 },
        }),
        createdAt: new Date("2026-03-01"),
        updatedAt: new Date("2026-03-02"),
      },
      {
        userId: "b",
        collection: DEBATER_LEVEL_COLLECTION,
        clientId: DEBATER_LEVEL_CLIENT_ID,
        data: JSON.stringify({
          totalXp: 200,
          lifetimeCounts: {
            practice_round: 3,
            practice_win: 1,
            challenge_won: 2,
          },
        }),
        createdAt: new Date("2026-03-01"),
        updatedAt: new Date("2026-03-03"),
      },
      {
        userId: "c",
        collection: "debateVideoWatchHistory",
        clientId: "v1",
        data: JSON.stringify({ videoId: "x" }),
        createdAt: new Date("2026-03-01"),
        updatedAt: new Date("2026-03-04"),
      },
    ]);

    const rows = await loadDebaterLevelActivity(db);
    expect(rows.map((row) => row.userId)).toEqual(["b", "a"]);
    expect(rows[0]).toMatchObject({
      userId: "b",
      totalXp: 200,
      counts: expect.objectContaining({
        practice_round: 3,
        practice_win: 1,
        challenge_won: 2,
        card_cut: 0,
      }),
    });
    expect(rows[1]).toMatchObject({
      userId: "a",
      totalXp: 50,
      counts: expect.objectContaining({ card_cut: 2, video_watched: 5 }),
    });
  });

  it("skips corrupt JSON and still returns other accounts", async () => {
    const db = await freshDb();
    await db.insert(user).values([userRow("a"), userRow("b")]);
    await db.insert(savedToolRecords).values([
      {
        userId: "a",
        collection: DEBATER_LEVEL_COLLECTION,
        clientId: DEBATER_LEVEL_CLIENT_ID,
        data: "{not-json",
        createdAt: new Date("2026-03-01"),
        updatedAt: new Date("2026-03-02"),
      },
      {
        userId: "b",
        collection: DEBATER_LEVEL_COLLECTION,
        clientId: DEBATER_LEVEL_CLIENT_ID,
        data: JSON.stringify({ totalXp: 10, lifetimeCounts: { drill_practiced: 4 } }),
        createdAt: new Date("2026-03-01"),
        updatedAt: new Date("2026-03-01"),
      },
    ]);

    const rows = await loadDebaterLevelActivity(db);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.userId === "a")).toMatchObject({
      totalXp: 0,
      counts: expect.objectContaining({ drill_practiced: 0 }),
    });
    expect(rows.find((row) => row.userId === "b")?.counts.drill_practiced).toBe(4);
  });
});
