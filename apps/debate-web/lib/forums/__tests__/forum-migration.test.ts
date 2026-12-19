/**
 * @fileoverview `migrations/0003_forum_community.sql` against the runtime
 * forum DDL: it creates every table and index `ensureForumTables` knows, adds
 * every `forum_threads` column a pre-category table lacks, applies to such a
 * table and on top of itself, and leaves the runtime check nothing to write.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { planMissingColumnAdds, resetEnsuredColumns } from "@/lib/database/ensure-columns";
import { BENIGN_ALTER_ERROR, planMigration, splitStatements } from "@/lib/database/migration-sql";
import { resetSchemaGuards } from "@/lib/database/schema-guard";
import { ensureForumTables, FORUM_DDL, FORUM_POST_COLUMN_DDL } from "../ensure-tables";

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const MIGRATION = readFileSync(join(APP_ROOT, "migrations/0003_forum_community.sql"), "utf8");

/** The columns `forum_threads` had before categories, likes and moderation. */
const LEGACY_THREAD_COLUMNS = ["id", "title", "body", "author_id", "deleted_at", "created_at", "updated_at", "last_activity_at"];

const normalize = (statement: string) => statement.replace(/\s+/g, " ").trim();

/** A D1 with `user` and the original `forum_threads`, from before this change. */
async function legacyClient() {
  const client = createClient({ url: ":memory:" });
  await client.execute(`CREATE TABLE "user" ("id" text PRIMARY KEY NOT NULL, "name" text NOT NULL, "email" text NOT NULL, "image" text)`);
  await client.execute(`CREATE TABLE "forum_threads" (
    "id" text PRIMARY KEY NOT NULL, "title" text NOT NULL, "body" text NOT NULL,
    "author_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade, "deleted_at" integer,
    "created_at" integer DEFAULT (unixepoch()) NOT NULL, "updated_at" integer DEFAULT (unixepoch()) NOT NULL,
    "last_activity_at" integer DEFAULT (unixepoch()) NOT NULL
  )`);
  return client;
}

/** Applies the migration the way `.github/scripts/migrate-d1.ts` does. */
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
  resetEnsuredColumns();
});

describe("migrations/0003_forum_community.sql", () => {
  it("creates every table and index the runtime forum check knows", () => {
    const statements = splitStatements(MIGRATION).map(normalize);
    for (const ddl of [...FORUM_DDL, ...FORUM_POST_COLUMN_DDL]) expect(statements).toContain(normalize(ddl));
  });

  it("adds every forum_threads column a pre-category table lacks", () => {
    const statements = splitStatements(MIGRATION).map(normalize);
    const config = getTableConfig(schema.forumThreads);
    for (const add of planMissingColumnAdds(config.name, config.columns as never, LEGACY_THREAD_COLUMNS)) {
      expect(statements).toContain(normalize(add));
    }
  });

  it("applies to a legacy database and again on top of itself, leaving the runtime check only reads", async () => {
    const client = await legacyClient();
    await applyMigration(client);
    await applyMigration(client);

    const sent: string[] = [];
    const execute = client.execute.bind(client);
    client.execute = ((statement: string | { sql: string }) => {
      sent.push(typeof statement === "string" ? statement : statement.sql);
      return execute(statement as never);
    }) as typeof client.execute;

    await ensureForumTables(drizzle(client, { schema }));
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.filter((statement) => /^\s*(CREATE|ALTER|INSERT|UPDATE|DELETE)/i.test(statement))).toEqual([]);
  });
});
