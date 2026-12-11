/**
 * @fileoverview Admin endpoint behind Debate cards → Duplicates: scans the
 * corpus for near-duplicate cuts (same body, different highlighting or
 * summary tags) with TF-vector cosine similarity and writes `bucket_id`
 * without changing read counts (`duplicate_count`).
 *
 * `GET` → `{ total, withBucket, multiCardBuckets }`.
 *
 * `POST { afterId?, limit?, reset?, threshold? }` → one page
 * (`{ processed, cardsUpdated, bucketsFormed, pageUpdated, nextAfterId, done, sample }`).
 *
 * @module app/api/admin/debate-cards/duplicate-buckets/route
 */

import { NextRequest, NextResponse } from "next/server";
import { authorizeCardImport } from "@/lib/admin/debate-card-import";
import {
  DEFAULT_DUPLICATE_BUCKET_PAGE,
  MAX_DUPLICATE_BUCKET_PAGE,
  readDuplicateBucketStats,
  scanDuplicateBucketsPage,
} from "@/lib/admin/card-duplicate-buckets";
import { getCorpusDBFromContext } from "@/lib/database/context";
import { getCardTextBucket } from "@/lib/search/card-text-store";

export async function GET(request: NextRequest) {
  const access = await authorizeCardImport(request);
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const db = await getCorpusDBFromContext();
    const stats = await readDuplicateBucketStats(db);
    return NextResponse.json(stats, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("duplicate-buckets: stats failed", error);
    return NextResponse.json(
      { error: "Failed to count card buckets.", details: (error as Error).message },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const access = await authorizeCardImport(request);
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  let body: { afterId?: unknown; limit?: unknown; reset?: unknown; threshold?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    // Empty body starts from the beginning with defaults.
  }

  const afterId = Math.max(0, Math.trunc(Number(body.afterId) || 0));
  const limit = Math.min(
    MAX_DUPLICATE_BUCKET_PAGE,
    Math.max(1, Math.trunc(Number(body.limit) || DEFAULT_DUPLICATE_BUCKET_PAGE)),
  );
  const reset = Boolean(body.reset) || afterId <= 0;
  const threshold =
    body.threshold === undefined || body.threshold === null || body.threshold === ""
      ? undefined
      : Number(body.threshold);

  try {
    const db = await getCorpusDBFromContext();
    const bucket = getCardTextBucket();
    const page = await scanDuplicateBucketsPage(db, bucket, afterId, limit, {
      reset,
      threshold: Number.isFinite(threshold) ? threshold : undefined,
    });
    return NextResponse.json(page);
  } catch (error) {
    console.error("duplicate-buckets: page failed", error);
    return NextResponse.json(
      { error: "Failed to bucket near-duplicate cards.", details: (error as Error).message },
      { status: 500 },
    );
  }
}
