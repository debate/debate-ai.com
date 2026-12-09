/**
 * @fileoverview Loads the bundled video JSON assets into the `videos` table
 * from inside the Worker.
 *
 * The CLI script (`.github/scripts/seed-videos.ts`) needs a machine with wrangler
 * credentials; this runs the same shared statements against the request's own
 * D1 binding, so a deploy can be seeded from the admin page instead. Both
 * paths build their SQL with `buildVideoSeedStatements`, so they load
 * identical data.
 * @module lib/videos/seed-videos-to-db
 */

import { sql } from "drizzle-orm";
import { buildVideoSeedStatements } from "@debate-ai/videos-admin/src/sync/videos/video-seed-sql";
import {
  getVideoRowsFromJson,
  isVideoJsonFixtureFallback,
} from "@debate-ai/webview/lib/videos/video-json-source";
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { videos } from "@/lib/database/schema";

/** Outcome of one seed run. */
export interface VideoSeedResult {
  /** Rows built from the JSON assets and upserted. */
  rows: number;
  /** Number of SQL statements executed (upsert batches plus the prune). */
  statements: number;
  /** Milliseconds the run took. */
  durationMs: number;
}

/**
 * Batching limits. Values are inlined rather than bound, so D1's per-query
 * parameter limit does not apply — but its 100 KB statement limit does, and
 * descriptions vary enough that only a byte budget reliably stays under it.
 */
const SEED_BATCH = { maxRows: 100, maxBytes: 50_000 };

/**
 * Upserts every video from the bundled JSON assets into the `videos` table,
 * then prunes rows the assets no longer carry.
 *
 * Safe to re-run: rows are keyed by video id, and the prune only removes rows
 * this run did not touch.
 *
 * @param db - Drizzle handle bound to D1 (or local SQLite in development).
 * @returns Counts and timing for the run. See {@link VideoSeedResult}.
 */
export async function seedVideosIntoDb(db: any): Promise<VideoSeedResult> {
  const startedAt = Date.now();
  // The compact smoke/dev fixture set is for `/api/videos` JSON fallback only.
  // Seeding from it would upsert a handful of ids and prune everything else.
  if (isVideoJsonFixtureFallback()) {
    throw new Error(
      "videos: JSON source is the smoke/dev fixture set, not full library assets; refusing to prune the videos table",
    );
  }
  const rows = await getVideoRowsFromJson();
  // The statements end in a prune of every row this run did not upsert, so
  // seeding from no rows would empty the table. That is what happens once the
  // JSON assets are gone, so refuse instead.
  if (rows.length === 0) {
    throw new Error("videos: no JSON assets to seed from; refusing to prune the videos table");
  }
  // The upsert clears `computed_title` when a round's fields change, so the
  // column has to exist on a table created before it.
  await ensureTableColumns(db, videos);
  const statements = buildVideoSeedStatements(rows, Math.floor(startedAt / 1000), SEED_BATCH);

  // Run every upsert/prune statement as one atomic batch rather than
  // sequential awaited `db.run()` calls, so a run that fails partway (an
  // oversized statement, a dropped connection) leaves the table exactly as
  // it was instead of committing whatever ran before the failure. `db.run()`
  // returns an unexecuted query builder when not awaited, which is what
  // `db.batch()` expects — both the D1 driver and the local libSQL driver
  // `getDB()` can return support `.batch()`.
  await db.batch(statements.map((statement) => db.run(sql.raw(statement))));

  return {
    rows: rows.length,
    statements: statements.length,
    durationMs: Date.now() - startedAt,
  };
}
