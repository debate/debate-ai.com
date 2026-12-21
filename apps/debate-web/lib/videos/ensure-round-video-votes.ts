/**
 * @fileoverview Creates `round_video_votes` on a live D1.
 *
 * The tracked migration `migrations/0021_round_video_votes.sql` applies the
 * same DDL on deploy; this is the per-isolate safety net for a database that
 * has not been migrated yet.
 *
 * @module lib/videos/ensure-round-video-votes
 */
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";

const GUARD = "round-video-votes";

export const ROUND_VIDEO_VOTES_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "round_video_votes" (
  "video_id" text NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "side" text NOT NULL,
  "reason" text NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL,
  PRIMARY KEY ("video_id", "user_id")
)`,
  `CREATE INDEX IF NOT EXISTS "idx_round_video_votes_video" ON "round_video_votes" ("video_id")`,
];

export function ensureRoundVideoVotesTable(db: unknown): Promise<void> {
  return ensureSchemaOnce(GUARD, async () => {
    await createMissingSchemaObjects(db, ROUND_VIDEO_VOTES_DDL);
  });
}

export function resetEnsuredRoundVideoVotesTable(): void {
  forgetSchemaGuard(GUARD);
}
