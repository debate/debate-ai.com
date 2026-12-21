/**
 * @fileoverview `migrations/0021_d1_query_indexes.sql` adds the NOCASE
 * caselist indexes and `idx_debate_cards_source_url` on a database that
 * already has the tables.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { describe, expect, it } from "vite-plus/test";

import { applySchema } from "./schema-sql";
import { splitStatements } from "../migration-sql";

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const MIGRATION = readFileSync(join(APP_ROOT, "migrations/0021_d1_query_indexes.sql"), "utf8");

describe("migrations/0021_d1_query_indexes.sql", () => {
  it("creates the missing indexes and is safe to apply twice", async () => {
    const client = createClient({ url: ":memory:" });
    await applySchema(client);
    await client.execute("DROP INDEX IF EXISTS idx_caselist_documents_school_nocase");
    await client.execute("DROP INDEX IF EXISTS idx_caselist_documents_team_nocase");
    await client.execute("DROP INDEX IF EXISTS idx_debate_cards_source_url");

    const apply = async () => {
      for (const statement of splitStatements(MIGRATION)) {
        await client.execute(`${statement};`);
      }
    };
    await apply();
    await apply();

    const names = (await client.execute(`SELECT name FROM sqlite_master WHERE type = 'index'`)).rows.map(
      (row) => row.name,
    );
    expect(names).toEqual(
      expect.arrayContaining([
        "idx_caselist_documents_school_nocase",
        "idx_caselist_documents_team_nocase",
        "idx_debate_cards_source_url",
      ]),
    );
  });
});
