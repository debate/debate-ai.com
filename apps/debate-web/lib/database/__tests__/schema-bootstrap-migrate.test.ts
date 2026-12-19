/**
 * @fileoverview Empty-corpus migrate path: schema.ts bootstrap, then every
 * tracked package migration — the sequence `.github/scripts/migrate-d1.ts`
 * runs when `debate-ai-db-corpus` has no `user` table.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vite-plus/test";
import { BENIGN_ALTER_ERROR, planMigration } from "../migration-sql";
import {
  SCHEMA_BOOTSTRAP_BATCH,
  formatSchemaBootstrapBatches,
  schemaBootstrapSteps,
} from "../schema-bootstrap";

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const REPO_ROOT = resolve(APP_ROOT, "../..");

const PACKAGE_MIGRATION_DIRS: Record<string, string> = {
  "debate-web": join(APP_ROOT, "migrations"),
  "debate-tournaments": join(REPO_ROOT, "packages/tournaments/debate-tournaments/migrations"),
  "debate-predictions": join(REPO_ROOT, "packages/tournaments/debate-predictions/migrations"),
  "debate-data-sync": join(REPO_ROOT, "packages/videos/debate-videos-admin/migrations"),
  "debate-videos": join(REPO_ROOT, "packages/videos/debate-videos/migrations"),
  "debate-file-market": join(REPO_ROOT, "packages/community/debate-file-market/migrations"),
  "debate-webview": join(REPO_ROOT, "packages/platform/debate-webview/migrations"),
  "debate-help-docs": join(REPO_ROOT, "packages/platform/debate-help-docs/migrations"),
  "debate-rankings": join(REPO_ROOT, "packages/rankings/debate-rankings/migrations"),
};

const sqlFiles = (dir: string) =>
  existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith(".sql")).sort() : [];

const trackedMigrations = Object.entries(PACKAGE_MIGRATION_DIRS).flatMap(([pkg, dir]) =>
  sqlFiles(dir).map((file) => ({
    name: `${pkg}/${file}`,
    path: join(dir, file),
  })),
);

function hasTabroomTourn(db: DatabaseSync): boolean {
  return (
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'tourn' LIMIT 1").get() !=
    null
  );
}

/** Mirrors migrate-d1: demo tournament seed needs Tabroom DDL already present. */
function shouldSkipTournamentsDemo(name: string, db: DatabaseSync): boolean {
  return (
    name.startsWith("debate-tournaments/") &&
    /demo/.test(name) &&
    !/tabroom_schema/.test(name) &&
    !hasTabroomTourn(db)
  );
}

function applyTracked(db: DatabaseSync) {
  for (const { name, path } of trackedMigrations) {
    if (shouldSkipTournamentsDemo(name, db)) continue;
    for (const step of planMigration(readFileSync(path, "utf8"))) {
      try {
        db.exec(step.sql);
      } catch (error) {
        const message = (error as Error).message;
        if (step.tolerateDuplicateColumn && BENIGN_ALTER_ERROR.test(message)) continue;
        throw new Error(`${name}: ${message}\n  ${step.sql.slice(0, 200)}`);
      }
    }
  }
}

describe("empty corpus D1 migrate path", () => {
  it("lists the tracked migrations CI applies (no gitignored drizzle/)", () => {
    expect(trackedMigrations.length).toBeGreaterThanOrEqual(19);
    expect(trackedMigrations.some((m) => m.name === "debate-web/0001_auth_schema.sql")).toBe(true);
    expect(trackedMigrations.some((m) => m.name === "debate-tournaments/demo_tournament.sql")).toBe(
      true,
    );
  });

  // drizzle-kit ends every CREATE with `;`. Joining those with `;\n` for
  // wrangler `--file` produced empty splits and remote D1 answered
  // "SQL code did not contain a statement" on the first corpus bootstrap batch.
  it("writes wrangler bootstrap batches without empty semicolon splits", async () => {
    const steps = await schemaBootstrapSteps();
    expect(steps.length).toBeGreaterThan(100);
    for (const step of steps) {
      expect(step, step.slice(0, 60)).not.toMatch(/;\s*$/);
    }

    const files = formatSchemaBootstrapBatches(steps, SCHEMA_BOOTSTRAP_BATCH);
    expect(files.length).toBe(Math.ceil(steps.length / SCHEMA_BOOTSTRAP_BATCH));

    let executed = 0;
    for (const sql of files) {
      const parts = sql.split(";").map((part) => part.trim());
      const empty = parts.filter((part) => part.length === 0);
      // A trailing empty from the final `;` is normal; mid-file empties are not.
      expect(empty.length, sql.slice(0, 80)).toBe(1);
      expect(empty.at(-1)).toBe("");
      executed += parts.filter(Boolean).length;
    }
    expect(executed).toBe(steps.length);
  });

  it("applies wrangler-shaped bootstrap batches then every tracked migration", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = OFF;");

    for (const sql of formatSchemaBootstrapBatches(await schemaBootstrapSteps())) {
      db.exec(sql);
    }

    expect(() => applyTracked(db)).not.toThrow();

    const tables = (
      db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]
    ).map((row) => row.name);

    for (const table of ["user", "session", "videos", "debate_cards", "prediction_markets", "organization"]) {
      expect(tables, table).toContain(table);
    }

    // Plugin columns landed even when bootstrap already created them (ALTER
    // duplicate forgiven) or when only the base CREATE from 0001 ran.
    const userCols = (
      db.prepare("SELECT name FROM pragma_table_info('user')").all() as { name: string }[]
    ).map((row) => row.name);
    expect(userCols).toContain("is_anonymous");

    db.close();
  });
});
