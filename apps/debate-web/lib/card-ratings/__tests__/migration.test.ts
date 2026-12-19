/**
 * @fileoverview `migrations/0005_card_ratings.sql` matches the runtime DDL
 * `ensureCardRatingsTables` knows, and applies cleanly (twice) on an empty DB.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { planMigration, splitStatements } from "@/lib/database/migration-sql";
import { resetSchemaGuards } from "@/lib/database/schema-guard";
import { CARD_RATINGS_DDL, ensureCardRatingsTables, resetEnsuredCardRatingsTables } from "../ensure-tables";

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const MIGRATION = readFileSync(join(APP_ROOT, "migrations/0005_card_ratings.sql"), "utf8");

const normalize = (statement: string) => statement.replace(/\s+/g, " ").trim();

beforeEach(() => {
  resetSchemaGuards();
  resetEnsuredCardRatingsTables();
});

describe("migrations/0005_card_ratings.sql", () => {
  it("creates every table and index the runtime check knows", () => {
    const statements = splitStatements(MIGRATION).map(normalize);
    for (const ddl of CARD_RATINGS_DDL) expect(statements).toContain(normalize(ddl));
  });

  it("applies twice and leaves ensureCardRatingsTables with only reads", async () => {
    const client = createClient({ url: ":memory:" });
    await client.execute(
      `CREATE TABLE "user" ("id" text PRIMARY KEY NOT NULL, "name" text NOT NULL, "email" text NOT NULL)`,
    );
    for (const step of planMigration(MIGRATION)) {
      await client.executeMultiple(`${step.sql};`);
    }
    for (const step of planMigration(MIGRATION)) {
      await client.executeMultiple(`${step.sql};`);
    }

    const sent: string[] = [];
    const execute = client.execute.bind(client);
    client.execute = ((statement: string | { sql: string }) => {
      sent.push(typeof statement === "string" ? statement : statement.sql);
      return execute(statement as never);
    }) as typeof client.execute;

    await ensureCardRatingsTables(drizzle(client, { schema }));
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.filter((statement) => /^\s*(CREATE|ALTER|INSERT|UPDATE|DELETE)/i.test(statement))).toEqual([]);
  });
});
