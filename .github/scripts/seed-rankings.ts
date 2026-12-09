/**
 * @fileoverview Loads `packages/debate-rankings/data` rankings JSON into the
 * NPDL and NDT D1 tables.
 *
 * The JSON files stay the offline/sync source of truth (`bun run sync-npdl`,
 * `bun run build-ndt-history`); this script projects them into SQL so the
 * Worker can serve rankings from D1 without bundling the snapshots.
 *
 * Usage (from `apps/debate-web`):
 * ```
 * bun run db:seed:rankings            # write drizzle/seed/rankings-seed.sql + apply locally
 * bun run db:seed:rankings --sql-only # write the SQL file only
 * bun run db:seed:rankings:d1         # write the file, then apply it to Cloudflare D1
 * ```
 * @module .github/scripts/seed-rankings
 */

import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { NdtSchoolHistory } from "../../packages/debate-rankings/src/sync/ndt-school-history";
import type { NpdlSeasonRankings } from "../../packages/debate-rankings/src/sync/sync-npdl-rankings";
import {
  buildRankingsSeedStatements,
  RANKINGS_DDL,
} from "../../apps/debate-web/lib/rankings/rankings-seed-sql";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const APP_DIR = join(REPO_ROOT, "apps", "debate-web");
const DATA_DIR = join(REPO_ROOT, "packages", "debate-rankings", "data");
const SEED_FILE = join(APP_DIR, "drizzle", "seed", "rankings-seed.sql");

function loadNpdl(): Record<string, NpdlSeasonRankings> {
  const path = join(DATA_DIR, "npdl-rankings.json");
  if (!existsSync(path)) throw new Error(`rankings: missing ${path}`);
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, NpdlSeasonRankings>;
}

function loadNdt(): NdtSchoolHistory[] {
  const path = join(DATA_DIR, "ndt-school-history.json");
  if (!existsSync(path)) throw new Error(`rankings: missing ${path}`);
  return JSON.parse(readFileSync(path, "utf8")) as NdtSchoolHistory[];
}

async function applyLocally(statements: string[]) {
  const driver = createRequire(join(APP_DIR, "package.json")).resolve("@libsql/client");
  const { createClient } = (await import(pathToFileURL(driver).href)) as {
    createClient(config: { url: string; authToken?: string }): {
      execute(statement: string): Promise<unknown>;
      batch(statements: string[], mode: "write"): Promise<unknown>;
      close(): void;
    };
  };
  const client = createClient({
    url: process.env.DATABASE_URL || `file:${join(APP_DIR, "data", "db.sqlite")}`,
    authToken: process.env.DATABASE_AUTH_TOKEN,
  });
  try {
    for (const statement of RANKINGS_DDL) await client.execute(statement);
    const chunk = 40;
    for (let i = 0; i < statements.length; i += chunk) {
      await client.batch(statements.slice(i, i + chunk), "write");
    }
  } finally {
    client.close();
  }
}

async function main() {
  const sqlOnly = process.argv.slice(2).includes("--sql-only");
  const npdl = loadNpdl();
  const ndt = loadNdt();
  const npdlSeasons = Object.keys(npdl).length;
  const npdlRows = Object.values(npdl).reduce((n, s) => n + s.teams.length + s.schools.length, 0);
  console.log(`rankings: npdl ${npdlSeasons} seasons / ${npdlRows} rows; ndt ${ndt.length} schools`);

  const statements = buildRankingsSeedStatements(npdl, ndt);
  const sql = `${statements.join(";\n\n")};\n`;
  await mkdir(dirname(SEED_FILE), { recursive: true });
  await writeFile(SEED_FILE, sql, "utf-8");
  console.log(`rankings: wrote ${SEED_FILE} (${(sql.length / 1024 / 1024).toFixed(2)} MB, ${statements.length} statements)`);

  if (sqlOnly) {
    console.log("rankings: --sql-only, skipping local apply");
    return;
  }

  try {
    await applyLocally(statements.filter((s) => !RANKINGS_DDL.includes(s)));
    console.log("rankings: applied to the local SQLite database");
  } catch (error) {
    console.error("rankings: local apply failed (the SQL file is still written)", error);
    process.exitCode = 1;
  }
}

await main();
