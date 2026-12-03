-- Publicly shareable video playlists (private by default until an LLM-approved name).
CREATE TABLE IF NOT EXISTS "video_playlists" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "video_ids" text DEFAULT '[]' NOT NULL,
  "is_public" integer DEFAULT 0 NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_video_playlists_user" ON "video_playlists" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_video_playlists_public" ON "video_playlists" ("is_public");
