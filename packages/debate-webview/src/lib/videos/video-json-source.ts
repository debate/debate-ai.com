/**
 * @fileoverview JSON fallback for the video feed.
 *
 * `/api/videos` serves from the `videos` SQL table (D1 in production, local
 * SQLite in development). Until that table has been seeded — a fresh clone, a
 * fresh preview database, or local `wrangler dev --local` smoke without remote
 * D1 — this module rebuilds enough rows for the API and the deploy smoke gate
 * to exercise the data path. The full `@debate-ai/data-sync/data/videos/*.json`
 * assets were removed from the repo; this is a compact stand-in, not the
 * production library.
 * @module lib/videos/video-json-source
 */

import type { VideoRow } from "@debate-ai/videos/src/data/video-rows";
import {
  getVideoJsonFixtureRows,
  VIDEO_JSON_IS_FIXTURE_FALLBACK,
} from "./video-json-fixture";

export { VIDEO_JSON_IS_FIXTURE_FALLBACK };

/**
 * True when the JSON source is the compact smoke/dev fixture set rather than
 * the full library assets. Seed paths must refuse this source so a prune
 * cannot wipe production D1 down to a handful of fixture ids.
 */
export function isVideoJsonFixtureFallback(): boolean {
  return VIDEO_JSON_IS_FIXTURE_FALLBACK;
}

/**
 * Loads every video row available without SQL.
 *
 * @returns The compact fixture library when full JSON assets are absent.
 */
export async function getVideoRowsFromJson(): Promise<VideoRow[]> {
  return getVideoJsonFixtureRows();
}
