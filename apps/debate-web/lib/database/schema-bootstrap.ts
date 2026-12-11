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
 * Idempotent CREATE steps for an empty D1: each statement rewritten with
 * `IF NOT EXISTS` so a partly-applied bootstrap still converges.
 */
export async function schemaBootstrapSteps(): Promise<string[]> {
  return (await schemaStatements()).map((statement) => makeIdempotent(statement));
}

/** Creates every table in `schema.ts` on `client`. */
export async function applySchema(client: Client): Promise<void> {
  for (const statement of await schemaStatements()) await client.execute(statement);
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
