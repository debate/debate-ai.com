/**
 * @fileoverview Pages of Miscellaneous / unsorted lectures are re-filed by
 * the keyword classifier; admin-edited rows and still-Misc titles are left
 * alone, and dry-run reports without writing.
 */

import { describe, expect, it } from "vite-plus/test";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import * as schema from "../../database/schema";
import { freshSchemaClient } from "../../database/__tests__/schema-sql";
import { videos, type VideoTableInsert } from "../../database/schema";
import { reclassifyUnsortedLectures } from "../reclassify-unsorted-lectures";

async function setup() {
  const client = await freshSchemaClient();
  return { client, db: drizzle(client, { schema }) };
}

function lectureRow(id: string, title: string, extra: Partial<VideoTableInsert> = {}): VideoTableInsert {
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
    category: null,
    categoryKey: null,
    seasonYear: 2024,
    searchText: title.toLowerCase(),
    adminEdited: false,
    ...extra,
  };
}

describe("reclassifyUnsortedLectures", () => {
  it("moves unsorted lectures onto classifier shelves and leaves Misc alone", async () => {
    const { db } = await setup();
    await db.insert(videos).values([
      lectureRow("aaaaaaaaaaa", "2024 Topic Analysis"),
      lectureRow("bbbbbbbbbbb", "Theory Group #2 pt 4"),
      lectureRow("ccccccccccc", "Random upload", {
        category: "Miscellaneous",
        categoryKey: "miscellaneous",
      }),
      lectureRow("ddddddddddd", "Cap K walkthrough", {
        channel: "National Speech & Debate Association",
        searchText: "cap k walkthrough national speech",
      }),
    ]);

    const result = await reclassifyUnsortedLectures(db, { limit: 50 });

    expect(result.stillMisc).toBe(1);
    expect(result.updated.map((u) => [u.videoId, u.to])).toEqual(
      expect.arrayContaining([
        ["aaaaaaaaaaa", "Topic Lectures"],
        ["bbbbbbbbbbb", "Theory"],
        // NSDA channel no longer forces a shelf — Cap K files as Critique.
        ["ddddddddddd", "Critique / Critical Theory"],
      ]),
    );
    expect(result.nextCursor).toBeNull();

    const rows = await db.select().from(videos).orderBy(videos.videoId);
    expect(rows.find((r) => r.videoId === "aaaaaaaaaaa")).toMatchObject({
      category: "Topic Lectures",
      categoryKey: "topic_lectures",
      adminEdited: true,
    });
    expect(rows.find((r) => r.videoId === "ccccccccccc")).toMatchObject({
      category: "Miscellaneous",
      categoryKey: "miscellaneous",
    });
  });

  it("skips admin-edited rows and supports dry-run", async () => {
    const { db } = await setup();
    await db.insert(videos).values([
      lectureRow("eeeeeeeeeee", "Intro to policy debate", { adminEdited: true }),
      lectureRow("fffffffffff", "Writing a 1AC"),
    ]);

    const dry = await reclassifyUnsortedLectures(db, { dryRun: true });
    expect(dry.skippedAdminEdited).toBe(1);
    expect(dry.updated).toEqual([
      expect.objectContaining({ videoId: "fffffffffff", to: "Affirmative Strategy" }),
    ]);
    const before = await db.select().from(videos).where(eq(videos.videoId, "fffffffffff"));
    expect(before[0]?.category).toBeNull();

    await reclassifyUnsortedLectures(db, {});
    const after = await db.select().from(videos).where(eq(videos.videoId, "fffffffffff"));
    expect(after[0]).toMatchObject({
      category: "Affirmative Strategy",
      categoryKey: "affirmative_strategy",
    });
    const edited = await db.select().from(videos).where(eq(videos.videoId, "eeeeeeeeeee"));
    expect(edited[0]?.category).toBeNull();
  });
});
