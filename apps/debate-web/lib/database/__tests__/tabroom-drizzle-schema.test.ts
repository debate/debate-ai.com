/**
 * The Tabroom Drizzle catalog is a conversion of the vendored kysely-codegen
 * types. These tests keep that conversion honest: every table and column, the
 * string unions, Decimal-as-text, the sensitive password column, and a SQLite
 * apply of the generated DDL. Nothing here opens a Tabroom database.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { getTableColumns, getTableName } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import {
  KYSELY_TABROOM_SCHEMA_REL,
  TABROOM_SENSITIVE_COLUMNS,
  parseKyselyTabroomSchema,
  renderTabroomDrizzleDoc,
  renderTabroomDrizzleSchema,
} from "../tabroom-drizzle-convert";
import {
  person,
  tabroomDrizzleSchema,
  tabroomSession,
  TABROOM_DRIZZLE_TABLE_NAMES,
} from "../tabroom-schema";

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const REPO_ROOT = resolve(APP_ROOT, "../..");
const kyselySource = readFileSync(join(REPO_ROOT, KYSELY_TABROOM_SCHEMA_REL), "utf8");
const kysely = parseKyselyTabroomSchema(kyselySource);
const committedSchema = readFileSync(join(APP_ROOT, "lib/database/tabroom-schema.ts"), "utf8");
const committedDoc = readFileSync(
  join(REPO_ROOT, "packages/platform/debate-help-docs/dev-docs/database/tabroom-drizzle-schema.md"),
  "utf8",
);
const sqlDoc = readFileSync(
  join(REPO_ROOT, "packages/platform/debate-help-docs/dev-docs/database/tabroom-schema.md"),
  "utf8",
);
const drizzleConfig = readFileSync(join(APP_ROOT, "drizzle.config.ts"), "utf8");

const ENUM_COLUMNS = [
  ["event", "code_style"],
  ["event", "level"],
  ["event", "type"],
  ["nsda_category", "type"],
  ["rating", "type"],
  ["rating_tier", "type"],
  ["result_set", "entity"],
  ["result_set", "tag"],
  ["server", "status"],
  ["setting", "value_type"],
  ["shift", "type"],
  ["student_vote", "tag"],
  ["sweep_award", "period"],
  ["sweep_award", "target"],
  ["sweep_event", "event_level"],
  ["sweep_event", "event_type"],
  ["tiebreak", "chair"],
  ["tiebreak", "result"],
] as const;

describe("Tabroom kysely → Drizzle conversion", () => {
  it("covers every table in the kysely DB map, including session", () => {
    expect(kysely.tables.map((table) => table.sqlName)).toEqual(TABROOM_DRIZZLE_TABLE_NAMES);
    expect(TABROOM_DRIZZLE_TABLE_NAMES).toContain("session");
    expect(TABROOM_DRIZZLE_TABLE_NAMES).toContain("tourn");
    expect(TABROOM_DRIZZLE_TABLE_NAMES).toContain("weekend");
    expect(getTableName(tabroomSession)).toBe("session");
    expect(tabroomDrizzleSchema.session).toBe(tabroomSession);
  });

  it("maps every kysely column onto the matching Drizzle table", () => {
    for (const table of kysely.tables) {
      const drizzleTable = tabroomDrizzleSchema[table.sqlName as keyof typeof tabroomDrizzleSchema];
      expect(drizzleTable, table.sqlName).toBeDefined();
      const columns = getTableColumns(drizzleTable);
      const drizzleNames = Object.values(columns)
        .map((column) => column.name)
        .sort();
      const kyselyNames = table.columns.map((column) => column.name).sort();
      expect(drizzleNames, table.sqlName).toEqual(kyselyNames);
    }
  });

  it("keeps Decimal columns as text and Date columns as text", () => {
    for (const table of kysely.tables) {
      const drizzleTable = tabroomDrizzleSchema[table.sqlName as keyof typeof tabroomDrizzleSchema];
      const columns = getTableColumns(drizzleTable);
      for (const column of table.columns) {
        const drizzleColumn = Object.values(columns).find((entry) => entry.name === column.name);
        expect(drizzleColumn, `${table.sqlName}.${column.name}`).toBeDefined();
        if (column.base === "number") expect(drizzleColumn?.dataType).toBe("number");
        else expect(drizzleColumn?.dataType).toBe("string");
        if (column.name === "id") {
          expect(drizzleColumn?.primary).toBe(true);
        } else {
          expect(Boolean(drizzleColumn?.notNull)).toBe(!column.nullable);
        }
      }
    }
  });

  it("records the kysely string unions on the Drizzle columns", () => {
    for (const [tableName, columnName] of ENUM_COLUMNS) {
      const table = kysely.tables.find((entry) => entry.sqlName === tableName);
      const kyselyColumn = table?.columns.find((column) => column.name === columnName);
      expect(kyselyColumn?.enumValues?.length, `${tableName}.${columnName}`).toBeGreaterThan(1);
      const drizzleTable = tabroomDrizzleSchema[tableName];
      const drizzleColumn = Object.values(getTableColumns(drizzleTable)).find(
        (column) => column.name === columnName,
      );
      expect(drizzleColumn?.enumValues).toEqual(kyselyColumn?.enumValues);
    }
  });

  it("treats person.password as a sensitive nullable column with no invented default", () => {
    expect(TABROOM_SENSITIVE_COLUMNS).toEqual([
      expect.objectContaining({ table: "person", column: "password" }),
    ]);
    const password = getTableColumns(person).password;
    expect(password.notNull).toBe(false);
    expect(password.hasDefault).toBe(false);
    expect(password.default).toBeUndefined();
    expect(committedSchema).toMatch(/password: text\("password"\), \/\/ Generated; sensitive credential/);
    expect(committedSchema).not.toMatch(/password: text\("password"\).*default/);
    expect(committedDoc).toContain("Sensitive: Tabroom password hash");
  });

  it("does not add a live Tabroom connection or credentials", () => {
    for (const source of [committedSchema, committedDoc, drizzleConfig]) {
      expect(source).not.toMatch(/mysql:\/\//i);
      expect(source).not.toMatch(/TABROOM_DATABASE/);
      expect(source).not.toMatch(/createConnection/);
    }
    expect(drizzleConfig).toContain('schema: "./lib/database/schema.ts"');
    expect(drizzleConfig).not.toContain("tabroom-schema");
  });

  it("matches a fresh render of the kysely types and the docs page", () => {
    expect(committedSchema).toBe(renderTabroomDrizzleSchema(kysely));
    expect(committedDoc).toBe(renderTabroomDrizzleDoc(kysely, sqlDoc));
  });

  it("applies as SQLite DDL and stores a person row without a password value", async () => {
    const { generateSQLiteDrizzleJson, generateSQLiteMigration } = await import("drizzle-kit/api");
    const empty = await generateSQLiteDrizzleJson({});
    const current = await generateSQLiteDrizzleJson(tabroomDrizzleSchema as Record<string, unknown>);
    const statements = await generateSQLiteMigration(empty, current);
    expect(statements.some((sql) => /CREATE TABLE [`"]person[`"]/.test(sql))).toBe(true);
    expect(statements.some((sql) => /CREATE TABLE [`"]session[`"]/.test(sql))).toBe(true);

    const client = createClient({ url: ":memory:" });
    for (const statement of statements) await client.execute(statement);

    await client.execute("INSERT INTO person (id, email, first, last) VALUES (1, 'host@example.com', 'Host', 'Person')");
    const row = await client.execute("SELECT email, password FROM person WHERE id = 1");
    expect(row.rows[0]?.email).toBe("host@example.com");
    expect(row.rows[0]?.password).toBeNull();

    const tables = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    expect(tables.rows.map((entry) => entry.name)).toEqual([...TABROOM_DRIZZLE_TABLE_NAMES].sort());
    client.close();
  });
});
