/**
 * @fileoverview The tracked migration `0002_organization_blogs.sql`, the runtime
 * safety-net DDL and `schema.ts` must create the same tables, and both paths
 * must be safe to run over a database that already has them.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { planMigration } from "@/lib/database/migration-sql";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { ORGANIZATION_BLOG_DDL, ensureOrganizationBlogTables, resetEnsuredOrganizationBlogTables } from "../ensure-tables";

const MIGRATION = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../migrations/0002_organization_blogs.sql"), "utf8");

/** A database that has the auth tables the blog tables point at, and nothing else. */
async function authOnlyClient(): Promise<Client> {
  const client = createClient({ url: ":memory:" });
  await client.executeMultiple(`
    CREATE TABLE "user" ("id" text PRIMARY KEY NOT NULL);
    CREATE TABLE "organization" ("id" text PRIMARY KEY NOT NULL);
  `);
  return client;
}

async function shape(client: Client) {
  const out: Record<string, unknown> = {};
  for (const table of ["organization_profiles", "organization_posts"]) {
    const info = await client.execute(`PRAGMA table_info("${table}")`);
    out[table] = info.rows.map((r) => [r.name, r.type, r.notnull, r.dflt_value === "false" ? "0" : r.dflt_value, r.pk]);
    const indexes = await client.execute(`PRAGMA index_list("${table}")`);
    out[`${table}:indexes`] = indexes.rows.map((r) => [r.name, r.unique]).sort();
  }
  return out;
}

beforeEach(() => resetEnsuredOrganizationBlogTables());

describe("organization blog tables", () => {
  it("are created identically by the migration, the safety net and schema.ts", async () => {
    const migrated = await authOnlyClient();
    for (const step of planMigration(MIGRATION)) await migrated.executeMultiple(`${step.sql};`);

    const ensured = await authOnlyClient();
    await ensureOrganizationBlogTables(drizzle(ensured));

    const reference = await shape(await freshSchemaClient());
    expect(await shape(migrated)).toEqual(reference);
    expect(await shape(ensured)).toEqual(reference);
  });

  it("can be applied again over existing tables", async () => {
    const client = await authOnlyClient();
    for (const sql of ORGANIZATION_BLOG_DDL) await client.execute(sql);
    for (const step of planMigration(MIGRATION)) await client.executeMultiple(`${step.sql};`);
    resetEnsuredOrganizationBlogTables();
    await expect(ensureOrganizationBlogTables(drizzle(client))).resolves.toBeUndefined();
  });
});
