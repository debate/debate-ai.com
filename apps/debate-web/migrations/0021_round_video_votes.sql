-- Community ballots on round and redo videos. One row per (video, user).
-- `reason` is returned only to the voter; the public answer is the Aff/Neg tally.
CREATE TABLE IF NOT EXISTS "round_video_votes" (
  "video_id" text NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "side" text NOT NULL,
  "reason" text NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL,
  PRIMARY KEY ("video_id", "user_id")
);
CREATE INDEX IF NOT EXISTS "idx_round_video_votes_video" ON "round_video_votes" ("video_id");
