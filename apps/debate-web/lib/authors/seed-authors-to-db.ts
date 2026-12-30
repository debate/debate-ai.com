/**
 * @fileoverview Loads the authors dataset into the `authors`, `citations` and
 * `citation_authors` tables from inside the Worker.
 *
 * The CLI script (`.github/scripts/sync-authors.ts`) rebuilds the dataset from
 * the docs MDX. The Worker cannot read those files, so admin sync rebuilds
 * from the docs when Node `fs` is available and otherwise re-applies the rows
 * already in SQL. Both paths build their SQL with `buildAuthorSeedStatements`.
 *
 * @module lib/authors/seed-authors-to-db
 */
import { sql } from "drizzle-orm";
import type { AuthorsDataset } from "@debate-ai/help-docs/lib/authors/types";
import { ensureAuthorTables } from "./ensure-tables";
import { loadAuthorsDatasetFromDb } from "./load-authors-dataset";
import { buildAuthorSeedStatements } from "./seed-sql";

export interface AuthorSeedResult {
  authors: number;
  citations: number;
  links: number;
  /** SQL statements run (three deletes plus the insert batches). */
  statements: number;
  durationMs: number;
}

async function datasetFromDocs(): Promise<AuthorsDataset | null> {
  try {
    const { buildAuthorsDataset } = await import("@debate-ai/help-docs/lib/authors/collect-authors");
    const dataset = buildAuthorsDataset();
    return dataset.authors.length > 0 ? dataset : null;
  } catch {
    return null;
  }
}

/**
 * Dataset for a seed: docs MDX when the process can read them, otherwise the
 * rows already in SQL. Empty tables with no docs throw so a seed cannot wipe
 * a populated database with nothing.
 */
export async function resolveAuthorsDatasetForSeed(db: any): Promise<AuthorsDataset> {
  const fromDocs = await datasetFromDocs();
  if (fromDocs) return fromDocs;
  const fromSql = await loadAuthorsDatasetFromDb(db);
  if (fromSql.authors.length > 0 && fromSql.citations.length > 0) return fromSql;
  throw new Error("Authors tables are empty and the docs could not be read; run bun run db:sync:authors.");
}

/**
 * Replaces the contents of the three tables with `dataset` (or the resolved
 * seed dataset). Safe to re-run: the whole swap runs as one atomic batch, so
 * a failure leaves the tables as they were.
 */
export async function seedAuthorsIntoDb(db: any, dataset?: AuthorsDataset): Promise<AuthorSeedResult> {
  const startedAt = Date.now();
  const data = dataset ?? (await resolveAuthorsDatasetForSeed(db));
  if (data.authors.length === 0) throw new Error("The authors dataset is empty, so the tables were left as they were.");
  const statements = buildAuthorSeedStatements(data);
  await ensureAuthorTables(db);
  await db.batch(statements.map((statement) => db.run(sql.raw(statement))));
  return {
    authors: data.authors.length,
    citations: data.citations.length,
    links: data.citations.reduce((total, citation) => total + citation.authors.length, 0),
    statements: statements.length,
    durationMs: Date.now() - startedAt,
  };
}
