/**
 * @fileoverview Admin scan that assigns `debate_cards.bucket_id` for
 * near-duplicate cuts (same body, different highlighting or summary tags)
 * via TF-vector cosine similarity from
 * `@debate-ai/research-evidence`'s `card-duplicate-buckets`, without
 * rewriting each card's read count (`duplicate_count`).
 *
 * Each POST handles one page of cards: hydrate `fulltext` from D1 or the
 * `CARD_TEXT` R2 bucket, merge with representatives kept in
 * `admin/duplicate-bucket-state.json` in that same bucket, write only
 * changed `bucket_id` values, and return progress for the panel loop.
 *
 * @module lib/admin/card-duplicate-buckets
 */

import { asc, gt, inArray, sql } from "drizzle-orm";
import {
  DEFAULT_DUPLICATE_COSINE_THRESHOLD,
  mergeDuplicateBucketPage,
  type DuplicateBucketAssignment,
  type DuplicateBucketCard,
} from "@debate-ai/research-evidence";
import { debateCards } from "@/lib/database/schema";
import {
  type CardTextBucket,
  hydrateCardText,
} from "@/lib/search/card-text-store";

/** Cards compared in one Worker invocation. */
export const DEFAULT_DUPLICATE_BUCKET_PAGE = 80;
export const MAX_DUPLICATE_BUCKET_PAGE = 150;

/** R2 object that carries representatives across paged scan calls. */
export const DUPLICATE_BUCKET_STATE_KEY = "admin/duplicate-bucket-state.json";

/** How many prior representatives to keep in the R2 state (memory bound). */
const MAX_STATE_CARDS = 4_000;

/**
 * One `debate_cards` projection for the scan. Explicit because `db` is typed
 * `any` here — without this, `hydrateCardText` collapses the row to its
 * `{ id, fulltext, markup }` constraint and drops `spoken` / counts.
 */
type DuplicateBucketScanRow = {
  id: number;
  fulltext: string;
  markup: string;
  spoken: string;
  duplicateCount: number;
  bucketId: number;
};

interface DuplicateBucketState {
  cards: DuplicateBucketCard[];
  processed: number;
  bucketsFormed: number;
  cardsUpdated: number;
  threshold: number;
}

export interface DuplicateBucketStats {
  total: number;
  withBucket: number;
  multiCardBuckets: number;
}

export interface DuplicateBucketPageResult {
  processed: number;
  cardsUpdated: number;
  bucketsFormed: number;
  pageUpdated: number;
  nextAfterId: number;
  done: boolean;
  sample: Array<{ id: number; bucketId: number; duplicateCount: number; similarity: number }>;
}

function emptyState(threshold: number): DuplicateBucketState {
  return {
    cards: [],
    processed: 0,
    bucketsFormed: 0,
    cardsUpdated: 0,
    threshold,
  };
}

async function readState(bucket: CardTextBucket | null, threshold: number): Promise<DuplicateBucketState> {
  if (!bucket) return emptyState(threshold);
  try {
    const object = await bucket.get(DUPLICATE_BUCKET_STATE_KEY);
    if (!object) return emptyState(threshold);
    const parsed = JSON.parse(await object.text()) as Partial<DuplicateBucketState>;
    if (!Array.isArray(parsed.cards)) return emptyState(threshold);
    return {
      cards: parsed.cards
        .map((card) => ({
          id: Math.trunc(Number(card.id) || 0),
          fulltext: String(card.fulltext ?? ""),
          duplicateCount: Math.trunc(Number(card.duplicateCount) || 0),
          bucketId: Math.trunc(Number(card.bucketId) || 0),
        }))
        .filter((card) => card.id > 0),
      processed: Math.max(0, Math.trunc(Number(parsed.processed) || 0)),
      bucketsFormed: Math.max(0, Math.trunc(Number(parsed.bucketsFormed) || 0)),
      cardsUpdated: Math.max(0, Math.trunc(Number(parsed.cardsUpdated) || 0)),
      threshold: Number(parsed.threshold) || threshold,
    };
  } catch {
    return emptyState(threshold);
  }
}

async function writeState(bucket: CardTextBucket | null, state: DuplicateBucketState): Promise<void> {
  if (!bucket) return;
  await bucket.put(DUPLICATE_BUCKET_STATE_KEY, JSON.stringify(state), {
    httpMetadata: { contentType: "application/json" },
  });
}

async function clearState(bucket: CardTextBucket | null): Promise<void> {
  if (!bucket?.delete) return;
  try {
    await bucket.delete(DUPLICATE_BUCKET_STATE_KEY);
  } catch {
    // Older bindings without delete still finish the scan; the next Start
    // overwrites the object via put.
  }
}

/** Counts how many cards already share a non-zero bucket id. */
export async function readDuplicateBucketStats(db: any): Promise<DuplicateBucketStats> {
  const [totals] = await db
    .select({
      total: sql<number>`count(*)`,
      withBucket: sql<number>`sum(case when ${debateCards.bucketId} > 0 then 1 else 0 end)`,
      multiCardBuckets: sql<number>`count(distinct case when ${debateCards.bucketId} > 0 then ${debateCards.bucketId} end)`,
    })
    .from(debateCards);

  return {
    total: Number(totals?.total ?? 0),
    withBucket: Number(totals?.withBucket ?? 0),
    multiCardBuckets: Number(totals?.multiCardBuckets ?? 0),
  };
}

/** Cards per `UPDATE … SET bucket_id = CASE id …` — 2 bound values per card + ids. */
const BUCKET_ROWS_PER_STATEMENT = 30;

/**
 * Writes only `bucket_id` for the given assignments. Never touches
 * `duplicate_count` (read count).
 */
export function buildBucketIdStatements(
  db: any,
  updates: readonly Pick<DuplicateBucketAssignment, "id" | "bucketId">[],
): unknown[] {
  const statements: unknown[] = [];
  for (let start = 0; start < updates.length; start += BUCKET_ROWS_PER_STATEMENT) {
    const slice = updates.slice(start, start + BUCKET_ROWS_PER_STATEMENT);
    const cases = sql.join(
      slice.map((update) => sql`WHEN ${update.id} THEN ${update.bucketId}`),
      sql` `,
    );
    statements.push(
      db
        .update(debateCards)
        .set({ bucketId: sql`CASE ${debateCards.id} ${cases} ELSE ${debateCards.bucketId} END` })
        .where(inArray(debateCards.id, slice.map((update) => update.id))),
    );
  }
  return statements;
}

/**
 * One page of the near-duplicate bucket scan.
 *
 * @param db - Drizzle handle.
 * @param bucket - `CARD_TEXT` R2 bucket for hydration and scan state; null keeps
 *   text in D1 and holds state only for this call (no cross-page memory).
 * @param afterId - Exclusive id cursor.
 * @param limit - Page size.
 * @param options.reset - Drop prior scan state and start from `afterId`.
 * @param options.threshold - Cosine threshold (default 0.92).
 */
export async function scanDuplicateBucketsPage(
  db: any,
  bucket: CardTextBucket | null,
  afterId: number,
  limit: number,
  options: { reset?: boolean; threshold?: number } = {},
): Promise<DuplicateBucketPageResult> {
  const threshold =
    typeof options.threshold === "number" && Number.isFinite(options.threshold)
      ? Math.min(1, Math.max(0.5, options.threshold))
      : DEFAULT_DUPLICATE_COSINE_THRESHOLD;

  if (options.reset || afterId <= 0) {
    await clearState(bucket);
  }

  const state =
    options.reset || afterId <= 0
      ? emptyState(threshold)
      : await readState(bucket, threshold);

  const rows = (await db
    .select({
      id: debateCards.id,
      fulltext: debateCards.fulltext,
      markup: debateCards.markup,
      spoken: debateCards.spoken,
      duplicateCount: debateCards.duplicateCount,
      bucketId: debateCards.bucketId,
    })
    .from(debateCards)
    .where(gt(debateCards.id, afterId))
    .orderBy(asc(debateCards.id))
    .limit(limit)) as DuplicateBucketScanRow[];

  if (rows.length === 0) {
    await clearState(bucket);
    return {
      processed: state.processed,
      cardsUpdated: state.cardsUpdated,
      bucketsFormed: state.bucketsFormed,
      pageUpdated: 0,
      nextAfterId: afterId,
      done: true,
      sample: [],
    };
  }

  const hydrated = await hydrateCardText<DuplicateBucketScanRow>(rows, bucket);
  const page: DuplicateBucketCard[] = hydrated.map((row) => ({
    id: row.id,
    // Prefer unhighlighted fulltext; fall back to spoken only when the body
    // was never stored (tag-only cards). Highlighting variants still share
    // fulltext when it exists.
    fulltext: row.fulltext || row.spoken || "",
    duplicateCount: Number(row.duplicateCount) || 0,
    bucketId: Number(row.bucketId) || 0,
  }));

  const merged = mergeDuplicateBucketPage(state.cards, page, threshold);
  const priorById = new Map<number, DuplicateBucketCard>();
  for (const card of state.cards) priorById.set(card.id, card);
  for (const card of page) priorById.set(card.id, card);

  // Update every card whose bucket changed in this merge — including an
  // earlier seed that only becomes a multi-card bucket when a later page
  // joins it — so cross-page groups stay consistent.
  const updates = merged.assignments.filter((row) => {
    const prior = priorById.get(row.id);
    return prior !== undefined && prior.bucketId !== row.bucketId;
  });

  if (updates.length > 0) {
    const statements = buildBucketIdStatements(db, updates);
    // Prefer batch when the driver exposes it; otherwise run sequentially.
    if (typeof db.batch === "function") {
      await db.batch(statements);
    } else {
      for (const statement of statements) {
        await statement;
      }
    }
  }

  const pageIds = new Set(page.map((card) => card.id));
  const pageAssignments = merged.assignments.filter((row) => pageIds.has(row.id));

  // Keep representatives for later pages: prior state plus this page, capped.
  const nextCardsById = new Map<number, DuplicateBucketCard>();
  for (const assignment of merged.assignments) {
    const source = priorById.get(assignment.id);
    if (!source) continue;
    nextCardsById.set(assignment.id, {
      id: assignment.id,
      fulltext: source.fulltext,
      duplicateCount: assignment.duplicateCount,
      bucketId: assignment.bucketId,
    });
  }
  let nextCards = [...nextCardsById.values()].sort((a, b) => a.id - b.id);
  if (nextCards.length > MAX_STATE_CARDS) {
    nextCards = nextCards.slice(nextCards.length - MAX_STATE_CARDS);
  }

  const nextAfterId = rows[rows.length - 1]!.id;
  const done = rows.length < limit;
  const nextState: DuplicateBucketState = {
    cards: nextCards,
    processed: state.processed + page.length,
    bucketsFormed: merged.bucketsFormed,
    cardsUpdated: state.cardsUpdated + updates.length,
    threshold,
  };

  if (done) await clearState(bucket);
  else await writeState(bucket, nextState);

  return {
    processed: nextState.processed,
    cardsUpdated: nextState.cardsUpdated,
    bucketsFormed: nextState.bucketsFormed,
    pageUpdated: updates.length,
    nextAfterId,
    done,
    sample: pageAssignments
      .filter((row) => row.bucketId > 0)
      .slice(0, 8)
      .map((row) => ({
        id: row.id,
        bucketId: row.bucketId,
        duplicateCount: row.duplicateCount,
        similarity: row.similarity,
      })),
  };
}
