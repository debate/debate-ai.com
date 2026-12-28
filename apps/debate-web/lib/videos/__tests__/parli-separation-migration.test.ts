/**
 * @fileoverview Verifies migration `0023_separate_parli_lectures_and_rounds.sql`
 * and the SQL read path (`getVideoPage`, `getVideoMeta`) keep Parliamentary
 * lectures on `/lectures/parli` and actual Parliamentary rounds on `/videos/parli`.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it, vi } from "vite-plus/test";
import * as schema from "@/lib/database/schema";
import { videos, type VideoTableInsert } from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let activeDb: ReturnType<typeof drizzle<typeof schema>>;

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => activeDb,
  getCorpusDBFromContext: async () => activeDb,
}));

const { getVideoPage, getVideoMeta, resetVideoReadCaches } = await import("../video-repository");

const MIGRATION_SQL = readFileSync(
  resolve(import.meta.dirname, "../../../migrations/0023_separate_parli_lectures_and_rounds.sql"),
  "utf8",
);

function sqlStatements(sql: string): string[] {
  return sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((chunk) =>
      chunk
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter(Boolean);
}

function makeRow(id: string, extra: Partial<VideoTableInsert> = {}): VideoTableInsert {
  const title = extra.title ?? "Untitled";
  return {
    videoId: id,
    source: "round",
    title,
    publishedAt: "2024-08-01",
    publishedMs: Date.parse("2024-08-01"),
    channel: "Outreach Debate",
    viewCount: 1000,
    description: "",
    style: 8,
    category: "Parli",
    categoryKey: "parli",
    tournament: null,
    roundLevel: null,
    affTeam: null,
    negTeam: null,
    seasonYear: 2024,
    searchText: title.toLowerCase(),
    adminEdited: false,
    ...extra,
  };
}

describe("0023_separate_parli_lectures_and_rounds migration & SQL queries", () => {
  it("keeps every LIKE pattern under Cloudflare D1's 50-byte limit", () => {
    const patterns = [...MIGRATION_SQL.matchAll(/\bLIKE\s+'([^']*)'/gi)].map((m) => m[1]);
    expect(patterns.length).toBeGreaterThan(0);
    for (const pattern of patterns) {
      expect(Buffer.byteLength(pattern, "utf8"), pattern).toBeLessThanOrEqual(45);
    }
  });

  it("moves all 6 reported videos and general misfiled Parli lectures to /lectures/parli while keeping Parli rounds on /videos/parli", async () => {
    const client = await freshSchemaClient();
    activeDb = drizzle(client, { schema });
    resetVideoReadCaches();

    await activeDb.insert(videos).values([
      // The 6 specific reported videos (seeded as misfiled style-8 rounds,
      // including admin_edited = true and stale round fields).
      makeRow("lec_aarav", {
        title: "Lay Debate Lecture | Aarav Motivala",
        channel: "Outreach Debate",
        style: 8,
        category: "Parli",
        categoryKey: "parli",
        tournament: "Outreach",
        roundLevel: "Finals",
        adminEdited: true,
      }),
      makeRow("lec_siona_prep", {
        title: "Prepping in Parliamentary Debate | Siona Belawat",
        channel: "Outreach Debate",
        style: 8,
        category: null,
        categoryKey: null,
      }),
      makeRow("lec_siona_lay", {
        title: "Lay Debate in Parliamentary Debate | Siona Belawat",
        channel: "Outreach Debate",
        style: 8,
        category: "Parli",
        categoryKey: "parli",
      }),
      makeRow("lec_siona_speeches", {
        title: "Introduction to Speeches in Parliamentary Debate | Siona Belawat",
        channel: "Outreach Debate",
        style: 8,
        category: "Parli",
        categoryKey: "parli",
      }),
      makeRow("lec_siona_structure", {
        title: "Structure of Parliamentary Debate | Siona Belawat",
        channel: "Outreach Debate",
        style: 8,
        category: "Parli",
        categoryKey: "parli",
      }),
      makeRow("lec_sudeep", {
        title: "Lay Debate Lecture | Sudeep Vattikuti",
        channel: "Debate Channel",
        style: 8,
        category: null,
        categoryKey: null,
        adminEdited: true,
      }),
      // Additional general misfiled Parli lectures
      makeRow("lec_general_whatis", {
        title: "What is NPDA: DebateSensei NPDA S1:E1",
        channel: "DebateSensei",
        style: 8,
        category: "Parli",
        categoryKey: "parli",
      }),
      makeRow("lec_outreach_misc", {
        title: "Speaker Roles | Coach Name",
        channel: "Outreach Debate",
        style: 8,
        category: null,
        categoryKey: null,
      }),
      // Actual Parli debate rounds (some with legacy category_key = 'parli')
      makeRow("rnd_npda_final", {
        title: "2024 NPDA Parliamentary Final: UoP GG vs Saint Marys MP",
        channel: "NPDA",
        style: 8,
        category: "Parli",
        categoryKey: "parli",
        tournament: "NPDA",
        roundLevel: "Final",
        affTeam: "UoP GG",
        negTeam: "Saint Marys MP",
      }),
      makeRow("rnd_apda_final", {
        title: "Final UChicago APDA",
        channel: "UChicago Debate",
        style: 8,
        category: "Parli",
        categoryKey: "parli",
        tournament: "UChicago APDA",
        roundLevel: "Final",
      }),
      makeRow("rnd_outreach_tourney", {
        title: "Outreach Debate Summer Camp Tournament Finals: Team A vs Team B",
        channel: "Outreach Debate",
        style: 8,
        category: "Parli",
        categoryKey: "parli",
        tournament: "Outreach Debate Summer Camp",
        roundLevel: "Finals",
        affTeam: "Team A",
        negTeam: "Team B",
      }),
    ]);

    const statements = sqlStatements(MIGRATION_SQL);
    expect(statements.length).toBeGreaterThanOrEqual(3);
    for (const stmt of statements) {
      await client.execute(stmt);
    }
    // Idempotent when re-run
    for (const stmt of statements) {
      await client.execute(stmt);
    }

    const allRows = await activeDb.select().from(videos);
    const byId = new Map(allRows.map((r) => [r.videoId, r]));

    const expectedLectureIds = [
      "lec_aarav",
      "lec_siona_prep",
      "lec_siona_lay",
      "lec_siona_speeches",
      "lec_siona_structure",
      "lec_sudeep",
      "lec_general_whatis",
      "lec_outreach_misc",
    ];
    for (const id of expectedLectureIds) {
      expect(byId.get(id), id).toMatchObject({
        source: "lecture",
        style: null,
        category: "Parli",
        categoryKey: "parli",
        tournament: null,
        roundLevel: null,
        affTeam: null,
        negTeam: null,
      });
    }

    const expectedRoundIds = ["rnd_npda_final", "rnd_apda_final", "rnd_outreach_tourney"];
    for (const id of expectedRoundIds) {
      expect(byId.get(id), id).toMatchObject({
        source: "round",
        style: 8,
        category: null,
        categoryKey: null,
      });
    }

    resetVideoReadCaches();

    // `/videos/parli` → style 8 rounds only
    const parliRoundsPage = await getVideoPage({ style: 8, limit: 50 });
    expect(parliRoundsPage.videos.map((v) => v[0]).sort()).toEqual([...expectedRoundIds].sort());

    // `/videos/rounds` → rounds only
    const watchDebatesPage = await getVideoPage({ source: "round", limit: 50 });
    expect(watchDebatesPage.videos.map((v) => v[0]).sort()).toEqual([...expectedRoundIds].sort());

    // `/lectures/parli` → Parli lectures only
    const parliLecturesPage = await getVideoPage({ categoryKey: "parli", lecturesOnly: true, limit: 50 });
    expect(parliLecturesPage.videos.map((v) => v[0]).sort()).toEqual([...expectedLectureIds].sort());

    // Meta counts keep style-8 rounds (3) and Parli lectures (8) strictly separate
    const meta = await getVideoMeta();
    expect(meta.counts.byStyle[8]).toBe(expectedRoundIds.length);
    expect(meta.counts.rounds).toBe(expectedRoundIds.length);
    expect(meta.counts.lectures).toBe(expectedLectureIds.length);
    expect(meta.lectureCategories.find((c) => c.key === "parli")?.count).toBe(expectedLectureIds.length);
  });
});
