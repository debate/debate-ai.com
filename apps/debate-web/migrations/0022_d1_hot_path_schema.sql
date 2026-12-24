-- One-time schema for hot request paths that used to CREATE / ALTER / PRAGMA
-- on live traffic.
--
-- `guest_video_watches` was created on the first beacon of each isolate, then
-- four `ALTER TABLE … ADD COLUMN` statements ran and failed with "duplicate
-- column name" on production (the columns already exist). The CREATE below
-- is the current shape; the ALTERs bring an older table up to it. The
-- migration runner isolates each ADD COLUMN and treats "duplicate column
-- name" as success.
--
-- `idx_documents_user_updated_list` covers the My Files list columns so
-- `GET /api/doc/documents` and `/file-index` do not walk overflow pages of
-- inline `content` after `idx_documents_user_id_updated_at` finds the rows.
-- Production EXPLAIN was an index SEARCH that still took 5–19 s per anonymous
-- list. Building the index holds D1 for the length of the build; that belongs
-- on deploy, not on a request.

CREATE TABLE IF NOT EXISTS "guest_video_watches" (
  "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  "ip_hash" text NOT NULL,
  "video_id" text NOT NULL,
  "city" text,
  "region" text,
  "country" text,
  "watched_seconds" integer DEFAULT 0 NOT NULL,
  "watched_at" integer DEFAULT (unixepoch()) NOT NULL,
  UNIQUE("ip_hash", "video_id")
);
CREATE INDEX IF NOT EXISTS "idx_guest_video_watches_ip" ON "guest_video_watches" ("ip_hash", "watched_at");
CREATE INDEX IF NOT EXISTS "idx_guest_video_watches_watched" ON "guest_video_watches" ("watched_at");
ALTER TABLE "guest_video_watches" ADD COLUMN "city" text;
ALTER TABLE "guest_video_watches" ADD COLUMN "region" text;
ALTER TABLE "guest_video_watches" ADD COLUMN "country" text;
ALTER TABLE "guest_video_watches" ADD COLUMN "watched_seconds" integer DEFAULT 0 NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_documents_user_updated_list" ON "documents" (
  "user_id",
  "updated_at",
  "id",
  "title",
  "format",
  "parent_id",
  "is_folder",
  "previous_slug",
  "author",
  "quote_count",
  "block_count",
  "page_count",
  "char_count",
  "created_at"
);
