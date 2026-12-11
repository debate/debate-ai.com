/**
 * @fileoverview Loads the authors snapshot into Shared Cites (`debate_cards`).
 *
 * The `/authors` pages keep their own tables; Shared Cites search only reads
 * `debate_cards`. This writes each References citation as a card (stable
 * hashed ids under `authors-ref:…` source files) so journal evidence shows up
 * in `/research/cards` and `/api/search` without a one-off search index.
 *
 * @module lib/authors/ingest-authors-shared-cites
 */
import { like, sql } from "drizzle-orm";
import type { AuthorsDataset } from "@debate-ai/help-docs/lib/authors/types";
import { newImportId } from "@debate-ai/webview/lib/admin/import-log";
import { recordCardImportBatch, writeDebateCardBatch } from "@/lib/admin/debate-card-import";
import type { getDBFromContext, getCorpusDBFromContext } from "@/lib/database/context";
import { debateCards } from "@/lib/database/schema";
import type { CardTextBucket } from "@/lib/search/card-text-store";
import { loadAuthorsSnapshot } from "./author-repository";
import {
  AUTHORS_REF_SOURCE_PREFIX,
  authorsDatasetToDebateCardBatches,
} from "./authors-to-debate-cards";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

export interface AuthorsSharedCitesSeedResult {
  imported: number;
  skipped: number;
  batches: number;
  cards: number;
  importId: string;
  durationMs: number;
  seeded: boolean;
}

/** How many Shared Cites rows came from the authors snapshot. */
export async function countAuthorsSharedCiteCards(db: Database): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(debateCards)
    .where(like(debateCards.sourceFile, `${AUTHORS_REF_SOURCE_PREFIX}%`));
  return Number(row?.n ?? 0);
}

/**
 * Upserts the dataset's citations into `debate_cards` via the same write path
 * Parquet and caselist imports use (FTS triggers stay in sync).
 */
export async function seedAuthorsSharedCites(
  db: Database,
  dataset: AuthorsDataset,
  options: { actor?: string; textBucket?: CardTextBucket | null } = {},
): Promise<AuthorsSharedCitesSeedResult> {
  const startedAt = Date.now();
  const batches = authorsDatasetToDebateCardBatches(dataset);
  if (batches.length === 0) {
    throw new Error("The authors snapshot has no searchable citations to load into Shared Cites.");
  }

  const importId = newImportId();
  const actor = options.actor ?? "authors-shared-cites";
  const textBucket = options.textBucket ?? null;
  let imported = 0;
  let skipped = 0;
  let cards = 0;

  for (const batch of batches) {
    cards += batch.cards.length;
    const write = await writeDebateCardBatch(db, batch.cards, batch.sourceFile, textBucket);
    imported += write.imported;
    skipped += write.skipped;
    await recordCardImportBatch(db, {
      fileName: batch.sourceFile,
      imported: write.imported,
      skipped: write.skipped,
      importId,
      actor,
    });
  }

  return {
    imported,
    skipped,
    batches: batches.length,
    cards,
    importId,
    durationMs: Date.now() - startedAt,
    seeded: true,
  };
}

/** Loads the committed snapshot and upserts it into Shared Cites. */
export async function seedAuthorsSharedCitesFromBundle(
  db: Database,
  options: { actor?: string; textBucket?: CardTextBucket | null } = {},
): Promise<AuthorsSharedCitesSeedResult> {
  const dataset = await loadAuthorsSnapshot();
  if (dataset.citations.length === 0) {
    throw new Error("The authors snapshot could not be loaded, so Shared Cites was left as it was.");
  }
  return seedAuthorsSharedCites(db, dataset, options);
}

/**
 * When no authors-ref cards exist yet, seed from the bundled snapshot so
 * Shared Cites search includes journal References after a fresh D1 without a
 * manual admin run.
 */
export async function ensureAuthorsSharedCitesSeeded(
  db: Database,
  options: { actor?: string; textBucket?: CardTextBucket | null } = {},
): Promise<AuthorsSharedCitesSeedResult & { alreadyPresent: boolean }> {
  const existing = await countAuthorsSharedCiteCards(db);
  if (existing > 0) {
    return {
      imported: 0,
      skipped: 0,
      batches: 0,
      cards: existing,
      importId: "",
      durationMs: 0,
      seeded: false,
      alreadyPresent: true,
    };
  }
  const result = await seedAuthorsSharedCitesFromBundle(db, options);
  return { ...result, alreadyPresent: false };
}
