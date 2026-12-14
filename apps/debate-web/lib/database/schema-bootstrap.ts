/**
 * @fileoverview Builds CREATE statements for every table in `schema.ts`.
 *
 * `apps/debate-web/drizzle/` is gitignored, so a CI / Workers checkout has no
 * historical migration SQL for the app tables. Production `debate-ai-db`
 * already has them from earlier deploys; a brand-new D1 such as
 * `debate-ai-db-corpus` does not. `.github/scripts/migrate-d1.ts` therefore
 * applies this bootstrap once when the target is missing the base `user`
 * table (the same step operators used to run by hand with `drizzle-kit
 * export`), then runs the tracked package migrations on top.
 *
 * Tests reuse the same statements via {@link applySchema} /
 * {@link freshSchemaClient}.
 */
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

import * as schema from "./schema";
import { makeIdempotent } from "./migration-sql";

let statements: Promise<string[]> | undefined;

/**
 * Statements per wrangler `--file` when bootstrapping an empty D1.
 * Keep each file small enough for D1's request payload; count is secondary
 * to not double-terminating statements (see {@link formatSchemaBootstrapBatches}).
 */
export const SCHEMA_BOOTSTRAP_BATCH = 40;

/** Every statement needed to create the schema's tables, in dependency order. Built once per process. */
export function schemaStatements(): Promise<string[]> {
  statements ??= (async () => {
    const { generateSQLiteDrizzleJson, generateSQLiteMigration } = await import("drizzle-kit/api");
    const empty = await generateSQLiteDrizzleJson({});
    const current = await generateSQLiteDrizzleJson(schema as Record<string, unknown>);
    return generateSQLiteMigration(empty, current);
  })();
  return statements;
}

/**
 * drizzle-kit's export already ends each statement with `;`. Callers that
 * join with `;\n` for wrangler `--file` must strip that first, or wrangler
 * sees empty statements between the real ones and fails with
 * "SQL code did not contain a statement."
 */
function withoutTrailingSemicolon(statement: string): string {
  return statement.replace(/;\s*$/, "").trim();
}

/**
 * Idempotent CREATE steps for an empty D1: each statement rewritten with
 * `IF NOT EXISTS` so a partly-applied bootstrap still converges.
 *
 * Statements never end with `;` — {@link formatSchemaBootstrapBatches} and
 * migrate-d1 add the terminator when writing the wrangler file.
 */
export async function schemaBootstrapSteps(): Promise<string[]> {
  return (await schemaStatements()).map((statement) =>
    makeIdempotent(withoutTrailingSemicolon(statement)),
  );
}

/**
 * Joins bootstrap CREATE steps into wrangler-ready SQL file bodies.
 *
 * Wrangler / D1 remote `--file` splits on `;`. If a step still carried its
 * drizzle terminator, `join(";\n")` produced `;;` and empty splits — the
 * failure mode on empty `debate-ai-db-corpus` after #2802.
 */
export function formatSchemaBootstrapBatches(
  steps: string[],
  batchSize = SCHEMA_BOOTSTRAP_BATCH,
): string[] {
  const size = Math.max(1, batchSize);
  const files: string[] = [];
  for (let offset = 0; offset < steps.length; offset += size) {
    const batch = steps.slice(offset, offset + size).map(withoutTrailingSemicolon).filter(Boolean);
    if (batch.length === 0) continue;
    files.push(`${batch.join(";\n")};\n`);
  }
  return files;
}

/**
 * Creates every table in `schema.ts` on `client`.
 *
 * One batched write, not 300+ sequential `execute` round-trips: under Vitest
 * file parallelism a file-backed libSQL `beforeAll` that applied statement by
 * statement intermittently hit the 10 s hook timeout in CI.
 */
export async function applySchema(client: Client): Promise<void> {
  const statements = await schemaStatements();
  if (statements.length === 0) return;
  await client.batch(
    statements.map((sql) => ({ sql })),
    "write",
  );
}

/** A fresh libSQL database (in memory unless `url` says otherwise) holding the whole schema. */
export async function freshSchemaClient(url = ":memory:"): Promise<Client> {
  const client = createClient({ url });
  await applySchema(client);
  return client;
}

/** {@link freshSchemaClient}, wrapped in drizzle with the app schema. */
export async function freshSchemaDb(url = ":memory:") {
  return drizzle(await freshSchemaClient(url), { schema });
}
