#!/usr/bin/env bun
/**
 * Applies `drizzle/*.sql` and package migrations to each D1 database, once
 * each, and fails the deploy if any of them does not apply.
 *
 * The shell loop this replaces —
 *
 *   for f in drizzle/*.sql; do wrangler d1 execute debate-ai-db --remote --file=$f || true; done
 *
 * — re-ran every migration on every deploy, so the already-applied ones failed
 * with "table already exists", and the `|| true` that made *that* survivable
 * swallowed genuine failures along with it. Worse, wrangler abandons a file at
 * its first failing statement, so a file whose opening `CREATE TABLE` collided
 * never reached the statements after it either. Production drifted 26
 * migrations behind `master` without a single red deploy: 20 tables and 16
 * columns were simply absent, and every route that touched one — the admin
 * user directory among them — answered 500 "no such table".
 *
 * This runner instead:
 *
 *  1. Records each applied file in `_d1_applied_migrations`, so a migration
 *     runs exactly once and a steady-state deploy is one read.
 *  2. Rewrites creates to `IF NOT EXISTS` and isolates column adds, so a
 *     database that already holds part of a file still converges (see
 *     apps/debate-web/lib/database/migration-sql.ts).
 *  3. Exits non-zero on any other error, stopping `npm run deploy` before it
 *     ships a build whose schema never landed.
 *  4. Applies the same migration set to every database in
 *     `D1_DATABASE_NAMES` (default: `debate-ai-db` and `debate-ai-db-corpus`)
 *     so the app DB and the content corpus stay schema-aligned.
 *  5. On an empty database (no `user` table — the corpus D1 after create, or
 *     any fresh Miniflare DB), bootstraps every `schema.ts` CREATE first.
 *     `drizzle/` is gitignored, so CI cannot replay that history; without
 *     this step tracked migrations that ALTER `user` / `prediction_markets`
 *     / UPDATE `videos` fail with "no such table". A populated app DB skips
 *     bootstrap and is unchanged.
 *
 * Usage: bun run .github/scripts/migrate-d1.ts [--local] [--dry-run]
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BENIGN_ALTER_ERROR, planMigration } from "../../apps/debate-web/lib/database/migration-sql";
import { d1DatabaseNamesForMigrate } from "../../apps/debate-web/lib/database/d1-roles";
import {
  SCHEMA_BOOTSTRAP_BATCH,
  formatSchemaBootstrapBatches,
  schemaBootstrapSteps,
} from "../../apps/debate-web/lib/database/schema-bootstrap";

// This script lives in `.github/scripts`, not in the app whose migrations it
// applies, so the app root is named explicitly rather than derived from its
// own folder.
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const APP_ROOT = join(REPO_ROOT, "apps", "debate-web");
const MIGRATIONS_DIR = join(APP_ROOT, "drizzle");
// Workspace packages that own tables in the same database ship their own
// migrations; each is tracked under "<package>/<file>" so names never clash.
const PACKAGE_MIGRATION_DIRS: Record<string, string> = {
  // The app's own tracked migrations (unlike `drizzle/`, committed to git), so
  // a CI deploy applies them: the auth schema `getAuth()` used to create at
  // runtime on every cold isolate.
  "debate-web": join(APP_ROOT, "migrations"),
  // Schema DDL from debate-tournaments `sync-upstream` is gitignored; the demo
  // tournament seed (`demo_tournament.sql`) is tracked so deploy loads it.
  // Schema files are skipped when missing; demo seed skips when `tourn` is absent
  // (e.g. empty corpus D1 without a prior Tabroom migrate).
  "debate-tournaments": join(REPO_ROOT, "packages/tournaments/debate-tournaments/migrations"),
  "debate-predictions": join(REPO_ROOT, "packages/tournaments/debate-predictions/migrations"),
  // The video sync migrations moved from debate-data-sync to debate-videos-admin;
  // they keep the "debate-data-sync/<file>" tracking key so applied ones are not re-run.
  "debate-data-sync": join(REPO_ROOT, "packages/videos/debate-videos-admin/migrations"),
  "debate-videos": join(REPO_ROOT, "packages/videos/debate-videos/migrations"),
  "debate-file-market": join(REPO_ROOT, "packages/community/debate-file-market/migrations"),
  "debate-webview": join(REPO_ROOT, "packages/platform/debate-webview/migrations"),
  "debate-help-docs": join(REPO_ROOT, "packages/platform/debate-help-docs/migrations"),
  "debate-rankings": join(REPO_ROOT, "packages/rankings/debate-rankings/migrations"),
};
const TRACKING_TABLE = "_d1_applied_migrations";

const args = new Set(process.argv.slice(2));
const TARGET = args.has("--local") ? "--local" : "--remote";
const DRY_RUN = args.has("--dry-run");
const DATABASES = d1DatabaseNamesForMigrate();

const scratch = mkdtempSync(join(tmpdir(), "d1-migrate-"));
process.on("exit", () => rmSync(scratch, { recursive: true, force: true }));

interface Result {
  ok: boolean;
  output: string;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** Extra hint when Wrangler is rejected with Cloudflare Authentication error 10000. */
function authHint(output: string): string {
  if (!/Authentication error|\[code: 10000\]|"code":\s*10000/.test(output)) return "";
  return [
    "",
    "Cloudflare rejected Wrangler credentials (Authentication error [code: 10000]).",
    "This is not a migration SQL bug, and the D1 database id in wrangler.jsonc is unrelated.",
    "Fix GitHub Actions secrets for the Build workflow:",
    "  Preferred: CLOUDFLARE_API_TOKEN (API Token with Account D1 Edit + Workers Scripts Edit + R2 Edit)",
    "             + CLOUDFLARE_ACCOUNT_ID; leave CLOUDFLARE_API_KEY / CLOUDFLARE_EMAIL unset.",
    "  Legacy:    CLOUDFLARE_API_KEY (Global API Key, 37 hex chars) + CLOUDFLARE_EMAIL",
    "             + CLOUDFLARE_ACCOUNT_ID.",
    "Do not store an API Token in CLOUDFLARE_API_KEY — Wrangler sends it as X-Auth-Key and Cloudflare returns 10000.",
    "See packages/platform/debate-help-docs/dev-docs/setup/deploy.md (Continuous deployment).",
  ].join("\n");
}

function failWrangler(label: string, output: string): never {
  fail(`${label}:\n${output}${authHint(output)}`);
}

/** Parse wrangler `--json` SELECT results into row objects. */
function wranglerRows(output: string): Array<Record<string, unknown>> {
  try {
    const parsed = JSON.parse(output.slice(output.indexOf("[")));
    return parsed[0]?.results ?? [];
  } catch {
    return [];
  }
}

/** A tracked migration name → its file: `0001_x.sql` or `<package>/0001_x.sql`. */
function migrationPath(name: string): string {
  const slash = name.indexOf("/");
  if (slash === -1) return join(MIGRATIONS_DIR, name);
  return join(PACKAGE_MIGRATION_DIRS[name.slice(0, slash)], name.slice(slash + 1));
}

// `apps/debate-web/drizzle/` is no longer tracked in git (it is kept on disk
// locally), so a fresh checkout such as a CI or Workers build has none: skip
// those migrations there rather than fail the deploy on ENOENT.
const sqlFiles = (dir: string) => {
  if (!existsSync(dir)) {
    console.warn(`! ${dir} does not exist; skipping its migrations.`);
    return [];
  }
  return readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();
};

// App migrations first, then each package's, each in file order.
const migrations = [
  ...sqlFiles(MIGRATIONS_DIR),
  ...Object.entries(PACKAGE_MIGRATION_DIRS).flatMap(([pkg, dir]) => sqlFiles(dir).map((file) => `${pkg}/${file}`)),
];

async function migrateDatabase(database: string): Promise<void> {
  /** Runs wrangler against this database. */
  function wrangler(extraArgs: string[]): Result {
    const argv = ["d1", "execute", database, TARGET, "--json", ...extraArgs];
    try {
      return { ok: true, output: execFileSync("wrangler", argv, { encoding: "utf8" }) };
    } catch (error) {
      const failure = error as { stdout?: string; stderr?: string };
      return { ok: false, output: `${failure.stdout ?? ""}${failure.stderr ?? ""}` || String(error) };
    }
  }

  function run(sql: string, file?: string): Result {
    if (!file) return wrangler(["--command", sql]);
    const path = join(scratch, `${database.replace(/[^\w.-]+/g, "_")}-${file}`);
    writeFileSync(path, sql);
    return wrangler(["--file", path]);
  }

  function readApplied(): Set<string> {
    const created = run(
      `CREATE TABLE IF NOT EXISTS ${TRACKING_TABLE} (name text PRIMARY KEY NOT NULL, applied_at integer NOT NULL DEFAULT (unixepoch()))`,
    );
    if (!created.ok) failWrangler(`Could not create ${TRACKING_TABLE} on ${database}`, created.output);

    const listed = run(`SELECT name FROM ${TRACKING_TABLE}`);
    if (!listed.ok) failWrangler(`Could not read ${TRACKING_TABLE} on ${database}`, listed.output);

    return new Set<string>(wranglerRows(listed.output).map((row) => String(row.name)));
  }

  /** True when this D1 has never received the app schema (fresh corpus / empty local). */
  function needsSchemaBootstrap(): boolean {
    const listed = run(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'user' LIMIT 1`,
    );
    if (!listed.ok) failWrangler(`Could not inspect schema on ${database}`, listed.output);
    return wranglerRows(listed.output).length === 0;
  }

  /**
   * Applies every `schema.ts` CREATE so tracked migrations that ALTER / UPDATE
   * app tables have something to attach to. Statements are batched so a fresh
   * corpus D1 is not one wrangler round-trip per CREATE, while each batch stays
   * small enough for D1's per-request SQL size limits.
   */
  async function bootstrapSchema(): Promise<void> {
    const steps = await schemaBootstrapSteps();
    const files = formatSchemaBootstrapBatches(steps, SCHEMA_BOOTSTRAP_BATCH);
    console.log(`  bootstrapping schema.ts (${steps.length} statements in ${files.length} batch(es)) …`);
    for (const [index, sql] of files.entries()) {
      const offset = index * SCHEMA_BOOTSTRAP_BATCH;
      const result = run(sql, `bootstrap-${String(offset).padStart(4, "0")}.sql`);
      if (!result.ok) {
        // First non-empty line of the batch — full CREATE, not a mid-column slice.
        const preview = sql.trimStart().split(/\n/)[0] ?? "";
        failWrangler(
          `\n✗ ${database}: schema bootstrap failed on batch starting at statement ${offset}:\n  ${preview}`,
          result.output,
        );
      }
    }
    console.log(`  bootstrapped ${steps.length} schema.ts statement(s).`);
  }

  function applyMigration(name: string): boolean {
    const steps = planMigration(readFileSync(migrationPath(name), "utf8"));

    for (const [index, step] of steps.entries()) {
      // Batched runs go through a file; a lone column add through --command, so
      // its "duplicate column name" can be judged on its own.
      const result = step.tolerateDuplicateColumn
        ? run(step.sql)
        : run(`${step.sql};\n`, `${index}-${name.replace(/\//g, "__")}`);
      if (result.ok) continue;
      if (step.tolerateDuplicateColumn && BENIGN_ALTER_ERROR.test(result.output)) continue;

      console.error(`\n✗ ${database}: ${name} failed on:\n  ${step.sql.slice(0, 300)}\n${result.output}`);
      return false;
    }

    return true;
  }

  /** True when Tabroom's `tourn` table exists (demo seed and related data need it). */
  function hasTabroomTournTable(): boolean {
    const listed = run(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'tourn' LIMIT 1`,
    );
    if (!listed.ok) failWrangler(`Could not inspect Tabroom tables on ${database}`, listed.output);
    return wranglerRows(listed.output).length > 0;
  }

  /**
   * Demo tournament data (`demo_tournament.sql`) assumes Tabroom DDL already
   * landed. Schema files create those tables; skip the seed when they are gone
   * (fresh corpus D1, or a checkout that never ran sync-upstream).
   */
  function shouldSkipPending(name: string): boolean {
    if (!name.startsWith("debate-tournaments/")) return false;
    if (/tabroom_schema/.test(name)) return false;
    if (!/demo/.test(name)) return false;
    return !hasTabroomTournTable();
  }

  const applied = readApplied();
  const pending = migrations.filter((name) => !applied.has(name));
  const bootstrap = needsSchemaBootstrap();

  console.log(
    `${migrations.length} migrations, ${applied.size} already applied, ${pending.length} pending` +
      `${bootstrap ? ", schema bootstrap needed" : ""} (${database} ${TARGET}).`,
  );

  if (DRY_RUN) {
    if (bootstrap) console.log(`  would bootstrap schema.ts`);
    for (const name of pending) {
      if (shouldSkipPending(name)) {
        console.log(`  would skip ${name} (no Tabroom tourn table)`);
        continue;
      }
      console.log(`  would apply ${name}`);
    }
    return;
  }

  if (bootstrap) await bootstrapSchema();

  for (const name of pending) {
    process.stdout.write(`  ${name} … `);
    if (shouldSkipPending(name)) {
      console.log("skipped (no Tabroom tourn table)");
      continue;
    }
    if (!applyMigration(name)) process.exit(1);

    const recorded = run(
      `INSERT OR REPLACE INTO ${TRACKING_TABLE} (name, applied_at) VALUES ('${name}', unixepoch())`,
    );
    if (!recorded.ok) failWrangler(`\n✗ applied ${name} on ${database} but could not record it`, recorded.output);
    console.log("ok");
  }

  console.log(
    pending.length
      ? `Applied ${pending.length} migration(s) to ${database}.`
      : `Schema up to date on ${database}.`,
  );
}

console.log(`Migrating ${DATABASES.length} D1 database(s): ${DATABASES.join(", ")}`);
for (const database of DATABASES) {
  await migrateDatabase(database);
}
