/**
 * @fileoverview Verifies `migrations/0024_forum_news_story_dates.sql`: after
 * 0023 it moves the six starter stories from Dec 2025 to Dec 2026, a re-run
 * changes nothing, and edited rows and member-posted stories are left alone.
 */

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, type Client } from "@libsql/client";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { planMigration } from "@/lib/database/migration-sql";

const MIGRATIONS = resolve(dirname(fileURLToPath(import.meta.url)), "../../../migrations");
const SEED = readFileSync(join(MIGRATIONS, "0023_forum_news_stories.sql"), "utf8");
const DATES = readFileSync(join(MIGRATIONS, "0024_forum_news_story_dates.sql"), "utf8");

const YEAR = 31_536_000;
const starter = (n: number) => `10000000-0000-4000-8000-00000000000${n}`;

interface Dates {
  id: string;
  created: number;
  updated: number;
  featured: number | null;
}

let client: Client;

async function apply(sql: string) {
  for (const step of planMigration(sql)) await client.executeMultiple(`${step.sql};`);
}

async function readDates(): Promise<Dates[]> {
  const { rows } = await client.execute(
    `SELECT id, created_at, updated_at, featured_at FROM "forum_news_stories" ORDER BY id`,
  );
  return rows.map((row) => ({
    id: String(row.id),
    created: Number(row.created_at),
    updated: Number(row.updated_at),
    featured: row.featured_at === null ? null : Number(row.featured_at),
  }));
}

const month = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 7);

beforeEach(async () => {
  client = createClient({ url: ":memory:" });
  await client.execute(`CREATE TABLE "user" ("id" text PRIMARY KEY NOT NULL)`);
  await apply(SEED);
});

describe("migrations/0024_forum_news_story_dates.sql", () => {
  it("moves every seeded date forward exactly one year, into Dec 2026", async () => {
    const before = await readDates();
    expect(before).toHaveLength(6);
    expect(new Set(before.map((row) => month(row.created)))).toEqual(new Set(["2025-12"]));

    await apply(DATES);

    const after = await readDates();
    expect(after).toEqual(
      before.map((row) => ({
        ...row,
        created: row.created + YEAR,
        updated: row.updated + YEAR,
        featured: row.featured === null ? null : row.featured + YEAR,
      })),
    );
    for (const row of after) {
      expect(month(row.created)).toBe("2026-12");
      expect(month(row.updated)).toBe("2026-12");
    }
    expect(after.filter((row) => row.featured !== null).map((row) => row.id)).toEqual([starter(1)]);
    expect(month(after[0].featured!)).toBe("2026-12");
  });

  it("changes nothing when it runs again", async () => {
    await apply(DATES);
    const once = await readDates();
    await apply(DATES);
    expect(await readDates()).toEqual(once);
  });

  it("keeps edited values and still fixes the untouched columns of the same row", async () => {
    const seeded = await readDates();
    // Removing a story rewrites updated_at; the other columns could be edited by hand in D1.
    await client.execute(`UPDATE "forum_news_stories" SET updated_at = 1798444800 WHERE id = '${starter(2)}'`);
    await client.execute(`UPDATE "forum_news_stories" SET created_at = 1790000000 WHERE id = '${starter(3)}'`);
    await client.execute(`UPDATE "forum_news_stories" SET featured_at = NULL WHERE id = '${starter(1)}'`);
    // Another starter story's seeded value is not this story's original value.
    await client.execute(
      `UPDATE "forum_news_stories" SET created_at = ${seeded[0].created} WHERE id = '${starter(4)}'`,
    );

    await apply(DATES);

    const after = await readDates();
    expect(after[0]).toMatchObject({ created: seeded[0].created + YEAR, featured: null });
    expect(after[1]).toMatchObject({ created: seeded[1].created + YEAR, updated: 1798444800 });
    expect(after[2]).toMatchObject({ created: 1790000000, updated: seeded[2].updated + YEAR });
    expect(after[3]).toMatchObject({ created: seeded[0].created, updated: seeded[3].updated + YEAR });
  });

  it("leaves other stories alone, even with the same timestamps", async () => {
    const id = "20000000-0000-4000-8000-000000000001";
    const at = 1766707200;
    await client.execute(
      `INSERT INTO "forum_news_stories" (id, title, summary, featured_at, created_at, updated_at)
       VALUES ('${id}', 'Member story', 'Posted by a member.', ${at}, ${at}, ${at})`,
    );

    await apply(DATES);

    expect((await readDates()).find((row) => row.id === id)).toEqual({ id, created: at, updated: at, featured: at });
  });
});
