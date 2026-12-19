/**
 * Converts the vendored Tabroom kysely-codegen types into a Drizzle SQLite
 * schema. The kysely file is the source of truth for table and column names;
 * this module only maps types. It never opens a database.
 *
 * Mapping (SQLite dialect, same as `schema.ts`):
 * - `number` → `integer`
 * - `string` / string union / `Date` / `Decimal` → `text`
 *   (`Decimal` is `ColumnType<string, …>` in the codegen; `Date` is ISO text
 *   the way the rest of this app's Tabroom D1 tables store dates)
 * - `id: Generated<number>` → integer primary key, autoincrement
 * - `| null` → nullable; otherwise `.notNull()`
 * - string unions → Drizzle `{ enum: [...] }` (TypeScript only; SQLite has no enum)
 * - `Generated<…>` marks a database default. `person.password` is the
 *   exception: it is sensitive, so the conversion never invents a default.
 *
 * Other Generated non-null columns get the same stand-in defaults the
 * tournaments test helper already uses for this codegen (`0`, `''`,
 * `CURRENT_TIMESTAMP`), except enum columns, whose default is not in the
 * kysely types.
 */

export const KYSELY_TABROOM_SCHEMA_REL =
  "packages/tournaments/debate-tabroom/src/indexcards/api/data/schema.ts";

export const TABROOM_SENSITIVE_COLUMNS = [
  {
    table: "person",
    column: "password",
    reason:
      "Tabroom password hash. Treat as a credential: never log it, never invent a value, never copy it into fixtures.",
  },
] as const;

export type KyselyColumn = {
  name: string;
  rawType: string;
  generated: boolean;
  nullable: boolean;
  base: "number" | "string" | "Date" | "Decimal" | "enum";
  enumValues: string[] | null;
};

export type KyselyTable = {
  sqlName: string;
  interfaceName: string;
  columns: KyselyColumn[];
};

export type KyselySchema = {
  tables: KyselyTable[];
};

const INTERFACE_RE = /export interface (\w+) \{([\s\S]*?)\n\}/g;
const COLUMN_RE = /^\s*(\w+)\??:\s*(.+);\s*$/;

function unwrapGenerated(type: string): { generated: boolean; inner: string } {
  const match = /^Generated<(.*)>$/.exec(type.trim());
  if (!match) return { generated: false, inner: type.trim() };
  return { generated: true, inner: match[1].trim() };
}

function parseEnum(inner: string): string[] | null {
  if (!inner.includes('"')) return null;
  const values = [...inner.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  return values.length ? values : null;
}

export function parseKyselyColumn(name: string, rawType: string): KyselyColumn {
  const { generated, inner: generatedInner } = unwrapGenerated(rawType);
  const nullable = /\|\s*null\b/.test(generatedInner);
  const inner = generatedInner.replace(/\|\s*null\b/g, "").trim();
  const enumValues = parseEnum(inner);
  let base: KyselyColumn["base"];
  if (enumValues) base = "enum";
  else if (inner === "number") base = "number";
  else if (inner === "string") base = "string";
  else if (inner === "Date") base = "Date";
  else if (inner === "Decimal") base = "Decimal";
  else {
    throw new Error(`Unsupported kysely type for ${name}: ${rawType}`);
  }
  return { name, rawType, generated, nullable, base, enumValues };
}

export function parseKyselyTabroomSchema(source: string): KyselySchema {
  const interfaces = new Map<string, KyselyColumn[]>();
  for (const match of source.matchAll(INTERFACE_RE)) {
    const name = match[1];
    if (name === "DB") continue;
    const columns: KyselyColumn[] = [];
    for (const line of match[2].split("\n")) {
      const column = COLUMN_RE.exec(line);
      if (column) columns.push(parseKyselyColumn(column[1], column[2]));
    }
    interfaces.set(name, columns);
  }

  const dbMatch = /export interface DB \{([\s\S]*?)\n\}/.exec(source);
  if (!dbMatch) throw new Error("kysely schema is missing the DB interface");

  const tables: KyselyTable[] = [];
  for (const line of dbMatch[1].split("\n")) {
    const entry = /^\s*(\w+):\s*(\w+);/.exec(line);
    if (!entry) continue;
    const columns = interfaces.get(entry[2]);
    if (!columns) throw new Error(`DB.${entry[1]} references missing interface ${entry[2]}`);
    tables.push({ sqlName: entry[1], interfaceName: entry[2], columns });
  }
  if (!tables.length) throw new Error("kysely DB interface listed no tables");
  return { tables };
}

export function drizzleExportName(sqlName: string): string {
  if (sqlName === "session") return "tabroomSession";
  return sqlName.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

function drizzlePropertyName(column: string): string {
  return column.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

function isSensitive(table: string, column: string): boolean {
  return TABROOM_SENSITIVE_COLUMNS.some((entry) => entry.table === table && entry.column === column);
}

function defaultClause(table: string, column: KyselyColumn): string {
  if (!column.generated || column.nullable || column.name === "id") return "";
  if (isSensitive(table, column.name)) return "";
  if (column.base === "enum") return "";
  if (column.base === "Date") return `.default(sql\`CURRENT_TIMESTAMP\`)`;
  if (column.base === "number") return `.default(0)`;
  if (column.base === "Decimal") return `.default("0")`;
  if (column.base === "string") return `.default("")`;
  return "";
}

function renderColumn(table: string, column: KyselyColumn): string {
  const prop = drizzlePropertyName(column.name);
  if (column.name === "id" && column.base === "number") {
    return `  ${prop}: integer("id").primaryKey({ autoIncrement: true }),`;
  }

  let expr: string;
  if (column.base === "number") {
    expr = `integer("${column.name}")`;
  } else if (column.base === "enum" && column.enumValues) {
    const listed = column.enumValues.map((value) => `"${value}"`).join(", ");
    expr = `text("${column.name}", { enum: [${listed}] })`;
  } else {
    expr = `text("${column.name}")`;
  }

  if (!column.nullable) expr += ".notNull()";
  expr += defaultClause(table, column);

  const notes: string[] = [];
  if (column.generated) notes.push("Generated");
  if (column.base === "Decimal") notes.push("Decimal as text");
  if (column.base === "Date") notes.push("Date as ISO text");
  if (isSensitive(table, column.name)) {
    notes.push("sensitive credential — do not invent a value");
  }
  const comment = notes.length ? ` // ${notes.join("; ")}` : "";
  return `  ${prop}: ${expr},${comment}`;
}

export function renderTabroomDrizzleSchema(schema: KyselySchema): string {
  const tables = schema.tables
    .map((table) => {
      const exportName = drizzleExportName(table.sqlName);
      const columns = table.columns.map((column) => renderColumn(table.sqlName, column)).join("\n");
      const sessionNote =
        table.sqlName === "session"
          ? "// Tabroom `session`, not better-auth's `session` in schema.ts. Export name is tabroomSession so both files can be imported together.\n"
          : "";
      return `${sessionNote}export const ${exportName} = sqliteTable("${table.sqlName}", {\n${columns}\n});`;
    })
    .join("\n\n");

  const mapEntries = schema.tables
    .map((table) => `  ${JSON.stringify(table.sqlName)}: ${drizzleExportName(table.sqlName)},`)
    .join("\n");

  return `/**
 * Tabroom tournament tables as Drizzle SQLite schema, converted from the
 * kysely-codegen types in \`${KYSELY_TABROOM_SCHEMA_REL}\`.
 *
 * This file is a typed catalog of those tables. It does not open a Tabroom
 * database and it holds no credentials. drizzle-kit stays pointed at
 * \`schema.ts\`; these tables are not part of the app bootstrap.
 *
 * Regenerated by \`bun .github/scripts/write-tabroom-drizzle.ts\`.
 * \`person.password\` is a sensitive credential column.
 */

import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

${tables}

/** Every converted table, keyed by the upstream SQL name. */
export const tabroomDrizzleSchema = {
${mapEntries}
} as const;

export const TABROOM_DRIZZLE_TABLE_NAMES = Object.keys(tabroomDrizzleSchema);
`;
}

type DocColumn = { purpose: string };
type DocTable = { blurb: string; columns: Map<string, DocColumn> };

/** Pulls hand-written blurbs and column purposes out of the SQL schema page. */
export function parseTabroomSqlDoc(markdown: string): Map<string, DocTable> {
  const tables = new Map<string, DocTable>();
  const sections = markdown.split(/^### /m).slice(1);
  for (const section of sections) {
    const newline = section.indexOf("\n");
    const sqlName = section.slice(0, newline).trim();
    const body = section.slice(newline + 1);
    const blurb = body
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith("|") && !line.startsWith("Indexes:")) ?? "";
    const columns = new Map<string, DocColumn>();
    for (const line of body.split("\n")) {
      const row = /^\| `([^`]+)` \| [^|]+ \| [^|]+ \| (.*) \|$/.exec(line);
      if (row) columns.set(row[1], { purpose: row[2].trim() });
    }
    tables.set(sqlName, { blurb, columns });
  }
  return tables;
}

function drizzleTypeLabel(column: KyselyColumn): string {
  if (column.base === "number") return "integer";
  if (column.base === "enum") return `text (${column.enumValues?.map((v) => `\`${v}\``).join(", ")})`;
  if (column.base === "Decimal") return "text (Decimal)";
  if (column.base === "Date") return "text (Date)";
  return "text";
}

function defaultLabel(table: string, column: KyselyColumn): string {
  if (column.name === "id") return "autoincrement";
  if (isSensitive(table, column.name)) return "";
  if (!column.generated || column.nullable || column.base === "enum") {
    return column.generated ? "Generated" : "";
  }
  if (column.base === "Date") return "`CURRENT_TIMESTAMP`";
  if (column.base === "number") return "`0`";
  if (column.base === "Decimal") return '`"0"`';
  if (column.base === "string") return '`""`';
  return "Generated";
}

export function renderTabroomDrizzleDoc(schema: KyselySchema, sqlDocMarkdown: string): string {
  const docs = parseTabroomSqlDoc(sqlDocMarkdown);
  const toc = schema.tables.map((table) => `[\`${table.sqlName}\`](#${table.sqlName})`).join(", ");

  const sections = schema.tables
    .map((table) => {
      const documented = docs.get(table.sqlName);
      const exportName = drizzleExportName(table.sqlName);
      const blurb =
        documented?.blurb ||
        (table.sqlName === "session"
          ? "Tabroom login sessions. Distinct from better-auth's `session` table."
          : "");
      const extra =
        table.sqlName === "session"
          ? "\n\nDrizzle export `tabroomSession`, SQL name `session`. Not the app auth table.\n"
          : "";
      const rows = table.columns
        .map((column) => {
          const purpose =
            table.sqlName === "person" && column.name === "password"
              ? "Sensitive: Tabroom password hash. Never log, invent, or copy into fixtures."
              : documented?.columns.get(column.name)?.purpose || "";
          const nullable = column.nullable ? "yes" : "no";
          return `| \`${column.name}\` | ${drizzleTypeLabel(column)} | ${nullable} | ${defaultLabel(table.sqlName, column)} | ${purpose} |`;
        })
        .join("\n");
      return `### ${table.sqlName}

${blurb}${extra}

_Drizzle export \`${exportName}\`, \`tabroom-schema.ts\`._

| Column | Type | Null | Default | Purpose |
| --- | --- | --- | --- | --- |
${rows}
`;
    })
    .join("\n");

  return `---
title: Tabroom Drizzle schema
description: Drizzle SQLite tables converted from the Tabroom kysely-codegen types, beside the app schema
---

# Tabroom Drizzle schema

Typed Drizzle tables for the Tabroom kysely-codegen schema, documented next to
[the app tables](./app-schema.md). Source of truth for names and nullability:
\`${KYSELY_TABROOM_SCHEMA_REL}\`. Converted catalog:
\`apps/debate-web/lib/database/tabroom-schema.ts\`.

This page is the Drizzle view of those types. The D1 migration view (indexes,
CHECKs, skipped tables) stays on [Tabroom tables](./tabroom-schema.md).

- **Dialect:** SQLite, same as \`schema.ts\`. \`number\` is \`integer\`;
  \`string\`, \`Date\`, \`Decimal\`, and string unions are \`text\`.
- **\`Decimal\`:** kysely \`ColumnType<string, number | string>\` — stored and
  read as text.
- **\`Generated\`:** the column has a database default and is optional on
  insert. \`id\` is an autoincrement primary key. \`person.password\` is
  Generated and nullable; conversion leaves it without a default and without
  a sample value.
- **String unions:** \`event.code_style\`, \`event.level\`, \`event.type\`,
  \`nsda_category.type\`, \`rating.type\`, \`rating_tier.type\`,
  \`result_set.entity\`, \`result_set.tag\`, \`server.status\`,
  \`setting.value_type\`, \`shift.type\`, \`student_vote.tag\`,
  \`sweep_award.period\`, \`sweep_award.target\`, \`sweep_event.event_level\`,
  \`sweep_event.event_type\`, \`tiebreak.chair\`, \`tiebreak.result\`.
- **No live connection.** This catalog does not add a Tabroom database client,
  DSN, or credentials. \`drizzle.config.ts\` still points only at \`schema.ts\`.
- **Name clash:** Tabroom \`session\` is exported as \`tabroomSession\`. The
  app's better-auth table remains \`session\` in \`schema.ts\`. The D1
  migration still skips Tabroom \`session\`, \`server\`, and \`campus_log\`;
  this conversion keeps them because they are in the kysely \`DB\` map.
- **Accounts:** \`person\` is a Tabroom person, not \`user\`.

## Tables

${toc}

${sections}`;
}
