/**
 * @fileoverview Empty-corpus migrate path: schema.ts bootstrap, then every
 * tracked package migration — the sequence `.github/scripts/migrate-d1.ts`
 * runs when `debate-ai-db-corpus` has no `user` table.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { BENIGN_ALTER_ERROR, planMigration } from "../migration-sql";
import { schemaBootstrapSteps } from "../schema-bootstrap";

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const REPO_ROOT = resolve(APP_ROOT, "../..");

const PACKAGE_MIGRATION_DIRS: Record<string, string> = {
  "debate-web": join(APP_ROOT, "migrations"),
  "debate-tournaments": join(REPO_ROOT, "packages/debate-tournaments/migrations"),
  "debate-predictions": join(REPO_ROOT, "packages/debate-predictions/migrations"),
  "debate-data-sync": join(REPO_ROOT, "packages/debate-videos-admin/migrations"),
  "debate-videos": join(REPO_ROOT, "packages/debate-videos/migrations"),
  "debate-file-market": join(REPO_ROOT, "packages/debate-file-market/migrations"),
  "debate-webview": join(REPO_ROOT, "packages/debate-webview/migrations"),
  "debate-help-docs": join(REPO_ROOT, "packages/debate-help-docs/migrations"),
  "debate-rankings": join(REPO_ROOT, "packages/debate-rankings/migrations"),
};

const sqlFiles = (dir: string) =>
  existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith(".sql")).sort() : [];

const trackedMigrations = Object.entries(PACKAGE_MIGRATION_DIRS).flatMap(([pkg, dir]) =>
  sqlFiles(dir).map((file) => ({
    name: `${pkg}/${file}`,
    path: join(dir, file),
  })),
);

function applyTracked(db: DatabaseSync) {
  for (const { name, path } of trackedMigrations) {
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
  });

  it("bootstraps schema.ts then applies every tracked migration on an empty database", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = OFF;");

    for (const sql of await schemaBootstrapSteps()) {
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
