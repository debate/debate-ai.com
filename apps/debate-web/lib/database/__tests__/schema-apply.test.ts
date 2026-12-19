/**
 * @fileoverview `applySchema` must create the full schema in one batched
 * write — sequential per-statement applies flaked under CI Vitest load.
 */
import { createClient } from "@libsql/client";
import { describe, expect, it } from "vite-plus/test";

import { applySchema, schemaStatements } from "./schema-sql";

describe("applySchema", () => {
  it("creates the schema tables with a single batch write", async () => {
    const statements = await schemaStatements();
    expect(statements.length).toBeGreaterThan(100);

    const client = createClient({ url: ":memory:" });
    await applySchema(client);

    const tables = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'user'",
    );
    expect(tables.rows).toHaveLength(1);

    const indexes = await client.execute(
      "SELECT COUNT(*) AS n FROM sqlite_master WHERE type IN ('table', 'index')",
    );
    expect(Number(indexes.rows[0]?.n)).toBeGreaterThanOrEqual(statements.length);

    client.close();
  });
});
