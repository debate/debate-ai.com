/**
 * @fileoverview Verifies `migrations/0023_forum_news_stories.sql` against the
 * runtime DDL in `ensure-news-tables.ts`: creates every table and index, seeds
 * Debate AI starter stories idempotently, re-applies cleanly, and leaves
 * `ensureForumNewsTables` sending only reads.
 */

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { BENIGN_ALTER_ERROR, planMigration, splitStatements } from "@/lib/database/migration-sql";
import { resetSchemaGuards } from "@/lib/database/schema-guard";
import { ensureForumNewsTables, FORUM_NEWS_DDL } from "../ensure-news-tables";

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const MIGRATION = readFileSync(join(APP_ROOT, "migrations/0023_forum_news_stories.sql"), "utf8");

const normalize = (statement: string) => statement.replace(/\s+/g, " ").trim();

async function applyMigration(client: ReturnType<typeof createClient>) {
  for (const step of planMigration(MIGRATION)) {
    try {
      await client.executeMultiple(`${step.sql};`);
    } catch (error) {
      if (!(step.tolerateDuplicateColumn && BENIGN_ALTER_ERROR.test(String(error)))) throw error;
    }
  }
}

beforeEach(() => {
  resetSchemaGuards();
});

describe("migrations/0023_forum_news_stories.sql", () => {
  it("contains every table and index in FORUM_NEWS_DDL", () => {
    const statements = splitStatements(MIGRATION).map(normalize);
    for (const ddl of FORUM_NEWS_DDL) {
      expect(statements).toContain(normalize(ddl));
    }
  });

  it("applies idempotently, seeds starter stories once, and leaves ensureForumNewsTables read-only", async () => {
    const client = createClient({ url: ":memory:" });
    await client.execute(
      `CREATE TABLE "user" ("id" text PRIMARY KEY NOT NULL, "name" text NOT NULL, "email" text NOT NULL, "image" text)`,
    );

    await applyMigration(client);
    await applyMigration(client);

    const rows = await client.execute(`SELECT id, title, topic FROM "forum_news_stories" ORDER BY id`);
    expect(rows.rows.length).toBe(6);

    const sent: string[] = [];
    const execute = client.execute.bind(client);
    client.execute = ((statement: string | { sql: string }) => {
      sent.push(typeof statement === "string" ? statement : statement.sql);
      return execute(statement as never);
    }) as typeof client.execute;

    await ensureForumNewsTables(drizzle(client, { schema }));
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.filter((statement) => /^\s*(CREATE|ALTER|INSERT|UPDATE|DELETE)/i.test(statement))).toEqual([]);
  });
});
