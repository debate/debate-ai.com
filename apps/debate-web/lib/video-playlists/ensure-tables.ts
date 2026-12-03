/**
 * @fileoverview Creates the `video_playlists` table on a live D1.
 *
 * Playlist share routes run this once per isolate before their first query.
 * Every statement is idempotent. The DDL matches `videoPlaylists` in
 * `lib/database/schema.ts` (and `migrations/0007_video_playlists.sql`).
 *
 * @module lib/video-playlists/ensure-tables
 */
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { videoPlaylists } from "@/lib/database/schema";

export const VIDEO_PLAYLISTS_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "video_playlists" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "video_ids" text DEFAULT '[]' NOT NULL,
  "is_public" integer DEFAULT 0 NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS "idx_video_playlists_user" ON "video_playlists" ("user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_video_playlists_public" ON "video_playlists" ("is_public")`,
];

const GUARD_KEY = "video-playlist-tables";

/** Creates the table (and any column added since) once per isolate. */
export function ensureVideoPlaylistTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(GUARD_KEY, async () => {
    await createMissingSchemaObjects(db, VIDEO_PLAYLISTS_DDL);
    await ensureTableColumns(db, videoPlaylists);
  });
}

/** Test-only: forget that the table was already created. */
export function resetEnsuredVideoPlaylistTables(): void {
  forgetSchemaGuard(GUARD_KEY);
}
