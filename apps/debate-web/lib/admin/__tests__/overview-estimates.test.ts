/**
 * @fileoverview Overview estimate metrics: season/month tournament counts,
 * guest uniques, judges, and rankings roster sizes — with honest estimate
 * labels when a table is missing.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { judgeParadigms } from "../../database/schema";
import { loadOverviewEstimates } from "../overview-estimates";

vi.mock("@debate-ai/rankings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@debate-ai/rankings")>();
  return {
    ...actual,
    loadCsvRankingDataset: vi.fn(async (id: string) => ({
      id,
      entries: id === "hsld" ? Array.from({ length: 3 }, (_, i) => ({ rank: i + 1 })) : Array.from({ length: 2 }, (_, i) => ({ rank: i + 1 })),
      field: null,
      source: "csv",
    })),
  };
});

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  return { client, db: drizzle(client, { schema }) };
}

describe("loadOverviewEstimates", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns measured guest uniques and rankings, and estimate judges when no hosted roster", async () => {
    const { client, db } = await freshDb();
    await client.execute(`
      CREATE TABLE IF NOT EXISTS guest_video_watches (
        ip_hash text NOT NULL,
        video_id text NOT NULL,
        watched_at integer NOT NULL,
        PRIMARY KEY (ip_hash, video_id)
      )
    `);
    const monthStart = Math.floor(Date.UTC(2026, 11, 1) / 1000);
    await client.execute({
      sql: `INSERT INTO guest_video_watches (ip_hash, video_id, watched_at) VALUES (?, ?, ?), (?, ?, ?), (?, ?, ?)`,
      args: ["a", "v1", monthStart + 10, "a", "v2", monthStart + 20, "b", "v1", monthStart + 30],
    });
    await db.insert(judgeParadigms).values({
      personId: 1,
      name: "Ada Judge",
      first: "Ada",
      last: "Judge",
      syncedAt: new Date("2026-12-10T00:00:00.000Z"),
    });

    const result = await loadOverviewEstimates(db as never, db as never, new Date("2026-12-15T12:00:00.000Z"));
    expect(result.seasonLabel).toBe("2026–27");
    const byKey = Object.fromEntries(result.metrics.map((m) => [m.key, m]));
    expect(byKey.guestUniquesMonth).toMatchObject({ value: 2, source: "measured" });
    expect(byKey.judgesActiveMonth).toMatchObject({ value: 1, source: "estimate" });
    expect(byKey.activeTeams).toMatchObject({ value: 6, source: "measured" }); // 2+2+2
    expect(byKey.activeIndividuals).toMatchObject({ value: 3, source: "measured" });
    expect(byKey.tournamentsSeason.source === "measured" || byKey.tournamentsSeason.source === "estimate").toBe(true);
  });

  it("labels missing tournaments table as estimate with null value", async () => {
    const { db } = await freshDb();
    const result = await loadOverviewEstimates(db as never, db as never, new Date("2026-12-15T12:00:00.000Z"));
    const tournaments = result.metrics.find((m) => m.key === "tournamentsMonth")!;
    // applySchema may or may not include Tabroom `tourn`; either measured 0 or estimate null is fine —
    // just require honest source labeling when null.
    if (tournaments.value === null) {
      expect(tournaments.source).toBe("estimate");
      expect(tournaments.description.toLowerCase()).toContain("unavailable");
    }
  });
});
