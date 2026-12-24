/**
 * @fileoverview The `documents` indexes My Files reads depend on, and an
 * admin-only way to check and build them.
 *
 * `GET /api/doc/documents/file-index` and `GET /api/doc/documents` read one
 * owner's rows newest first (`WHERE user_id = ? ORDER BY updated_at DESC`).
 * `idx_documents_user_id_updated_at` serves that as an index walk with no
 * sort; without it (and without `idx_documents_user_id`) D1 scans every
 * document — content included, which is stored inline — on each request.
 * Both are declared in `lib/database/schema.ts`, but D1 only has what a
 * migration created, so `GET /api/admin/file-stats` reports any that are
 * missing and `POST /api/admin/file-stats?action=indexes` builds them.
 *
 * The two original indexes are not built from a request: building an index
 * over a large table holds the database for the length of the build. The
 * covering list index is created by `migrations/0022_d1_hot_path_schema.sql`
 * at deploy; the admin action can still build any that are missing.
 *
 * @module lib/file-stats/document-indexes
 */

import { sql } from "drizzle-orm";
import { withD1Retry } from "@/lib/database/d1-retry";
import { planMissingSchemaObjects, schemaObjectOf } from "@/lib/database/schema-guard";

/** Statements creating the indexes. Each is idempotent; same names as `schema.ts`. */
export const DOCUMENT_INDEX_STATEMENTS = [
  `CREATE INDEX IF NOT EXISTS "idx_documents_user_id" ON "documents" ("user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_documents_user_id_updated_at" ON "documents" ("user_id", "updated_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_documents_user_updated_list" ON "documents" ("user_id", "updated_at", "id", "title", "format", "parent_id", "is_folder", "previous_slug", "author", "quote_count", "block_count", "page_count", "char_count", "created_at")`,
] as const;

/** The index names {@link DOCUMENT_INDEX_STATEMENTS} create. */
export const DOCUMENT_INDEXES = DOCUMENT_INDEX_STATEMENTS.map((statement) => schemaObjectOf(statement)!.name);

type RawDB = {
  all(query: ReturnType<typeof sql>): Promise<unknown>;
  run(query: ReturnType<typeof sql.raw>): Promise<unknown>;
};

async function existingDocumentIndexes(db: unknown): Promise<string[]> {
  const result = await withD1Retry(
    () => (db as RawDB).all(sql`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'documents'`),
    { label: "documents indexes", timeoutMs: 3000 },
  );
  const rows = (Array.isArray(result) ? result : ((result as { results?: unknown[] })?.results ?? [])) as Array<{
    name?: unknown;
  }>;
  return rows.map((row) => String(row.name));
}

/** The wanted `documents` indexes that do not exist. */
export async function missingDocumentIndexes(db: unknown): Promise<string[]> {
  const existing = new Set(await existingDocumentIndexes(db));
  return DOCUMENT_INDEXES.filter((name) => !existing.has(name));
}

/** Builds the missing `documents` indexes, one statement at a time. Returns the names it built. */
export async function ensureDocumentIndexes(db: unknown): Promise<string[]> {
  const pending = planMissingSchemaObjects(DOCUMENT_INDEX_STATEMENTS, await existingDocumentIndexes(db));
  for (const statement of pending) await (db as RawDB).run(sql.raw(statement));
  return pending.map((statement) => schemaObjectOf(statement)!.name);
}
