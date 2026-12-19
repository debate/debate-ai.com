/**
 * @fileoverview Topic Lectures / NSDA Speech re-file onto format and
 * speech-event shelves; admin-edited rows and already-correct shelves stay put.
 */

import { describe, expect, it } from "vite-plus/test";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import * as schema from "../../database/schema";
import { freshSchemaClient } from "../../database/__tests__/schema-sql";
import { videos, type VideoTableInsert } from "../../database/schema";
import { reclassifyTopicNsdaLectures } from "../reclassify-topic-nsda-lectures";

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
    category: "Topic Lectures",
    categoryKey: "topic_lectures",
    seasonYear: 2024,
    searchText: title.toLowerCase(),
    adminEdited: false,
    ...extra,
  };
}

describe("reclassifyTopicNsdaLectures", () => {
  it("splits Topic Lectures and NSDA Speech onto specific shelves", async () => {
    const { db } = await setup();
    await db.insert(videos).values([
      lectureRow("aaaaaaaaaaa", "January 2025 Public Forum Debate Topic Lecture"),
      lectureRow("bbbbbbbbbbb", "LD Jan/Feb 2024 Topic Lecture Reduce Military Presence"),
      lectureRow("ccccccccccc", "Space Militarization pt 10"),
      lectureRow("ddddddddddd", "Michigan Debate Institutes Topic Lecture"),
      lectureRow("eeeeeeeeeee", "JJ Kapur Let's Dance - Original Oratory - Nationals 2017", {
        category: "NSDA Speech",
        categoryKey: "nsda_speech",
        channel: "National Speech & Debate Association",
      }),
      lectureRow("fffffffffff", "World Schools Debate Motions", {
        category: "NSDA Speech",
        categoryKey: "nsda_speech",
        channel: "National Speech & Debate Association",
      }),
      lectureRow("ggggggggggg", "NSDA Campus Instructions for Judges", {
        category: "NSDA Speech",
        categoryKey: "nsda_speech",
        channel: "National Speech & Debate Association",
      }),
    ]);

    const result = await reclassifyTopicNsdaLectures(db, { limit: 50 });

    expect(result.updated.map((u) => [u.videoId, u.to])).toEqual(
      expect.arrayContaining([
        ["aaaaaaaaaaa", "PF Topic Lectures"],
        ["bbbbbbbbbbb", "LD Topic Lectures"],
        ["ccccccccccc", "Policy Topic Lectures"],
        ["eeeeeeeeeee", "Original Oratory"],
        ["fffffffffff", "WSD"],
      ]),
    );
    expect(result.unchanged).toBeGreaterThanOrEqual(1);
    expect(result.nextCursor).toBeNull();

    const rows = await db.select().from(videos).orderBy(videos.videoId);
    expect(rows.find((r) => r.videoId === "aaaaaaaaaaa")).toMatchObject({
      category: "PF Topic Lectures",
      categoryKey: "pf_topic_lectures",
    });
    expect(rows.find((r) => r.videoId === "eeeeeeeeeee")).toMatchObject({
      category: "Original Oratory",
      categoryKey: "original_oratory",
    });
    expect(rows.find((r) => r.videoId === "ggggggggggg")).toMatchObject({
      category: "NSDA Speech",
      categoryKey: "nsda_speech",
    });
  });

  it("skips admin-edited rows and supports dry-run", async () => {
    const { db } = await setup();
    await db.insert(videos).values([
      lectureRow("hhhhhhhhhhh", "PF Nov/Dec 2023 Topic Lecture", { adminEdited: true }),
      lectureRow("iiiiiiiiiii", "PF Nov/Dec 2023 Topic Lecture Student Loan Forgiveness"),
    ]);

    const dry = await reclassifyTopicNsdaLectures(db, { dryRun: true });
    expect(dry.skippedAdminEdited).toBe(1);
    expect(dry.updated).toEqual([
      expect.objectContaining({ videoId: "iiiiiiiiiii", to: "PF Topic Lectures" }),
    ]);
    const before = await db.select().from(videos).where(eq(videos.videoId, "iiiiiiiiiii"));
    expect(before[0]?.category).toBe("Topic Lectures");

    await reclassifyTopicNsdaLectures(db, {});
    const after = await db.select().from(videos).where(eq(videos.videoId, "iiiiiiiiiii"));
    expect(after[0]).toMatchObject({
      category: "PF Topic Lectures",
      categoryKey: "pf_topic_lectures",
    });
  });
});
