/**
 * @fileoverview Pages of Novice & Introductory lectures are re-filed: clear
 * tournament round titles become rounds (style set), and skill-specific titles
 * move onto classifier shelves. Admin-edited rows and still-Novice titles stay.
 */

import { describe, expect, it } from "vite-plus/test";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import * as schema from "../../database/schema";
import { freshSchemaClient } from "../../database/__tests__/schema-sql";
import { videos, type VideoTableInsert } from "../../database/schema";
import { reclassifyNoviceLectures } from "../reclassify-novice-lectures";
import { normalizeCategoryKey } from "@debate-ai/videos/src/data/video-rows";
import mapping from "@debate-ai/videos/src/data/novice-reclassify-mapping.json";

async function setup() {
  const client = await freshSchemaClient();
  return { client, db: drizzle(client, { schema }) };
}

function noviceRow(id: string, title: string, extra: Partial<VideoTableInsert> = {}): VideoTableInsert {
  return {
    videoId: id,
    source: "lecture",
    title,
    publishedAt: "2024-01-01",
    publishedMs: Date.parse("2024-01-01"),
    channel: "Camp",
    viewCount: 1,
    description: "",
    style: null,
    category: "Novice & Introductory",
    categoryKey: normalizeCategoryKey("Novice & Introductory"),
    seasonYear: 2024,
    searchText: title.toLowerCase(),
    adminEdited: false,
    ...extra,
  };
}

describe("reclassifyNoviceLectures", () => {
  it("promotes tournament rounds and moves skill lectures off Novice", async () => {
    const { db } = await setup();
    await db.insert(videos).values([
      noviceRow("aaaaaaaaaaa", "2024 Ivy Street RR - Blake OR v Durham HH"),
      noviceRow("bbbbbbbbbbb", "GDS 2020 - Intro to DAs - O'Gorman"),
      noviceRow("ccccccccccc", "Intro to policy debate"),
      noviceRow("ddddddddddd", "Original Oratory Crash Course - Intro to OO"),
    ]);

    const result = await reclassifyNoviceLectures(db, { limit: 50 });

    expect(result.stillNovice).toBe(1);
    expect(result.updated.map((u) => [u.videoId, u.to])).toEqual(
      expect.arrayContaining([
        ["aaaaaaaaaaa", expect.stringMatching(/^round:style=/)],
        ["bbbbbbbbbbb", "Disadvantages"],
        ["ddddddddddd", "Original Oratory"],
      ]),
    );

    const rows = await db.select().from(videos).orderBy(videos.videoId);
    expect(rows.find((r) => r.videoId === "aaaaaaaaaaa")).toMatchObject({
      style: expect.any(Number),
      category: null,
      categoryKey: null,
      adminEdited: true,
    });
    expect(rows.find((r) => r.videoId === "bbbbbbbbbbb")).toMatchObject({
      category: "Disadvantages",
      categoryKey: "disadvantages",
      style: null,
    });
    expect(rows.find((r) => r.videoId === "ccccccccccc")).toMatchObject({
      category: "Novice & Introductory",
      categoryKey: "novice___introductory",
    });
    expect(rows.find((r) => r.videoId === "ddddddddddd")).toMatchObject({
      category: "Original Oratory",
      categoryKey: "original_oratory",
    });
  });

  it("skips admin-edited rows and supports dry-run", async () => {
    const { db } = await setup();
    await db.insert(videos).values([
      noviceRow("eeeeeeeeeee", "Cap K walkthrough", { adminEdited: true }),
      noviceRow("fffffffffff", "Writing a 1AC"),
    ]);

    const dry = await reclassifyNoviceLectures(db, { dryRun: true });
    expect(dry.skippedAdminEdited).toBe(1);
    expect(dry.updated).toEqual([
      expect.objectContaining({ videoId: "fffffffffff", to: "Affirmative Strategy" }),
    ]);
    const before = await db.select().from(videos).where(eq(videos.videoId, "fffffffffff"));
    expect(before[0]?.category).toBe("Novice & Introductory");

    await reclassifyNoviceLectures(db, {});
    const after = await db.select().from(videos).where(eq(videos.videoId, "fffffffffff"));
    expect(after[0]).toMatchObject({
      category: "Affirmative Strategy",
      categoryKey: "affirmative_strategy",
    });
  });
});

describe("novice-reclassify-mapping", () => {
  it("records the production remapping without inventing new categories", () => {
    expect(mapping.source_key).toBe("novice___introductory");
    expect(mapping.new_categories_added).toEqual([]);
    expect(mapping.moved).toBeGreaterThan(600);
    expect(mapping.total).toBe(722);
    const kept =
      (mapping.destinations["Novice & Introductory (kept)"] ?? 0) +
      (mapping.destinations["Novice & Introductory (admin kept)"] ?? 0);
    expect(kept).toBeGreaterThan(50);
    expect(kept).toBeLessThan(120);
  });
});
