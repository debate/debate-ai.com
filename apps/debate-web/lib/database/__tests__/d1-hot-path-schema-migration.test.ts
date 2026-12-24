/**
 * @fileoverview `migrations/0022_d1_hot_path_schema.sql` creates
 * `guest_video_watches` and the documents covering list index on a database
 * that already has the tables.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { describe, expect, it } from "vite-plus/test";

import { applySchema } from "./schema-sql";
import { splitStatements } from "../migration-sql";

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const MIGRATION = readFileSync(join(APP_ROOT, "migrations/0022_d1_hot_path_schema.sql"), "utf8");

describe("migrations/0022_d1_hot_path_schema.sql", () => {
  it("creates the guest watch table, covering documents index, and is safe to apply twice", async () => {
    const client = createClient({ url: ":memory:" });
    await applySchema(client);
    await client.execute("DROP INDEX IF EXISTS idx_documents_user_updated_list");

    const apply = async () => {
      for (const statement of splitStatements(MIGRATION)) {
        try {
          await client.execute(`${statement};`);
        } catch (error) {
          if (!/duplicate column name/i.test(String(error))) throw error;
        }
      }
    };
    await apply();
    await apply();

    const names = (await client.execute(`SELECT name FROM sqlite_master WHERE type IN ('table', 'index')`)).rows.map(
      (row) => row.name,
    );
    expect(names).toEqual(
      expect.arrayContaining([
        "guest_video_watches",
        "idx_guest_video_watches_ip",
        "idx_guest_video_watches_watched",
        "idx_documents_user_updated_list",
      ]),
    );
    const columns = (await client.execute(`PRAGMA table_info(guest_video_watches)`)).rows.map((row) => row.name);
    expect(columns).toEqual(
      expect.arrayContaining(["city", "region", "country", "watched_seconds"]),
    );
  });
});
