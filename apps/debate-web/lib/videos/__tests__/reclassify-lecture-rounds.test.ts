/**
 * @fileoverview Clears hybrid style+category rounds off lecture shelves and
 * promotes high-confidence tournament titles still filed as lectures.
 */

import { describe, expect, it } from "vite-plus/test";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "../../database/schema";
import { freshSchemaClient } from "../../database/__tests__/schema-sql";
import { videos, type VideoTableInsert } from "../../database/schema";
import { reclassifyLectureRounds } from "../reclassify-lecture-rounds";
import { normalizeCategoryKey } from "@debate-ai/videos/src/data/video-rows";

async function setup() {
  const client = await freshSchemaClient();
  return { client, db: drizzle(client, { schema }) };
}

function row(id: string, extra: Partial<VideoTableInsert> = {}): VideoTableInsert {
  return {
    videoId: id,
    source: "lecture",
    title: "Untitled",
    publishedAt: "2024-01-01",
    publishedMs: Date.parse("2024-01-01"),
    channel: "Lily Severson",
    viewCount: 1,
    description: "",
    style: null,
    category: "Novice & Introductory",
    categoryKey: normalizeCategoryKey("Novice & Introductory"),
    seasonYear: 2024,
    searchText: "untitled",
    adminEdited: false,
    ...extra,
  };
}

describe("reclassifyLectureRounds", () => {
  it("clears leftover lecture categories on styled rounds and keeps dual-shelf keys", async () => {
    const { db } = await setup();
    await db.insert(videos).values([
      row("harvard00001", {
        title: "2026 Harvard Octofinals- Iowa EW vs Northwestern CY",
        style: 4,
        source: "lecture",
        adminEdited: true,
      }),
      row("wake00000001", {
        title: "2026 Wake Octofinals- UTD HD vs Michigan CS",
        style: 4,
        source: "round",
        adminEdited: true,
      }),
      row("parli0000001", {
        title: "2024 NPDA Finals Rice vs Berkeley",
        style: 8,
        category: "Parli",
        categoryKey: "parli",
        source: "round",
      }),
      row("congress0001", {
        title: "2024 Congress Finals",
        style: 9,
        category: "Congress",
        categoryKey: "congress",
        source: "round",
      }),
      row("lesson000001", {
        title: "Argumentation 101 - Lesson 1 of Debate Basics",
        style: null,
        category: "Novice & Introductory",
        categoryKey: normalizeCategoryKey("Novice & Introductory"),
      }),
    ]);

    const cleared = await reclassifyLectureRounds(db, { mode: "clear-hybrids", limit: 50 });
    expect(cleared.updated.map((u) => u.videoId).sort()).toEqual([
      "harvard00001",
      "parli0000001",
      "wake00000001",
    ]);
    expect(cleared.destinations["clear-category"]).toBe(3);

    const rows = await db.select().from(videos).orderBy(videos.videoId);
    expect(rows.find((r) => r.videoId === "harvard00001")).toMatchObject({
      style: 4,
      category: null,
      categoryKey: null,
      source: "round",
    });
    expect(rows.find((r) => r.videoId === "wake00000001")).toMatchObject({
      style: 4,
      category: null,
      categoryKey: null,
    });
    // Parli rounds leave the lecture shelf so `/lectures/parli` lists lectures only.
    expect(rows.find((r) => r.videoId === "parli0000001")).toMatchObject({
      style: 8,
      category: null,
      categoryKey: null,
      source: "round",
    });
    expect(rows.find((r) => r.videoId === "congress0001")).toMatchObject({
      style: 9,
      category: "Congress",
      categoryKey: "congress",
    });
    expect(rows.find((r) => r.videoId === "lesson000001")).toMatchObject({
      style: null,
      category: "Novice & Introductory",
    });
  });

  it("promotes style-null tournament titles into rounds and leaves real lessons alone", async () => {
    const { db } = await setup();
    await db.insert(videos).values([
      row("greenhill001", {
        title: "Greenhill RR: Sacred Heart AT v  Clements RG",
        source: "round",
        category: null,
        categoryKey: null,
      }),
      row("shirley0001", {
        title: "2026 Shirley: UTD HD vs Michigan CS",
      }),
      row("lesson000002", {
        title: "Argumentation 101 - Lesson 1 of Debate Basics Unit 1",
      }),
      row("adminkeep01", {
        title: "Greenhill 2017 Semis - Immaculate Heart DD v Klein Oak AG",
        adminEdited: true,
      }),
    ]);

    const promoted = await reclassifyLectureRounds(db, { mode: "promote-rounds", limit: 50 });
    expect(promoted.updated.map((u) => u.videoId).sort()).toEqual(["greenhill001", "shirley0001"]);

    const rows = await db.select().from(videos).orderBy(videos.videoId);
    expect(rows.find((r) => r.videoId === "greenhill001")).toMatchObject({
      style: expect.any(Number),
      category: null,
      categoryKey: null,
      source: "round",
    });
    expect(rows.find((r) => r.videoId === "shirley0001")).toMatchObject({
      style: expect.any(Number),
      category: null,
      source: "round",
    });
    expect(rows.find((r) => r.videoId === "lesson000002")).toMatchObject({
      style: null,
      category: "Novice & Introductory",
    });
    expect(rows.find((r) => r.videoId === "adminkeep01")).toMatchObject({
      style: null,
      adminEdited: true,
    });
  });

  it("supports dry-run without writing", async () => {
    const { db } = await setup();
    await db.insert(videos).values([
      row("dryrun00001", {
        title: "2026 Harvard Octofinals- Iowa EW vs Northwestern CY",
        style: 4,
        adminEdited: true,
      }),
    ]);

    const dry = await reclassifyLectureRounds(db, { mode: "clear-hybrids", dryRun: true });
    expect(dry.updated).toEqual([
      expect.objectContaining({ videoId: "dryrun00001", action: "clear-category" }),
    ]);
    const before = await db.select().from(videos);
    expect(before[0]?.categoryKey).toBe(normalizeCategoryKey("Novice & Introductory"));
  });
});
