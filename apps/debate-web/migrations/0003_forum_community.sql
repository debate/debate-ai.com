-- The forums' tables: threads and their likes, the comments their replies are
-- stored in, and what the Discord-style Forums tab added — emoji reactions,
-- reports, read tracking, and the pin / lock / edit columns on threads.
--
-- `lib/forums/ensure-tables.ts` holds the same DDL as a per-isolate safety net;
-- applied here on deploy (.github/scripts/migrate-d1.ts), that check only reads
-- `sqlite_master` / `PRAGMA table_info` and finds nothing to do. Every
-- statement is idempotent: creates are IF NOT EXISTS and the runner forgives
-- "duplicate column name" on a column add.

CREATE TABLE IF NOT EXISTS "comments" (
  "id" text PRIMARY KEY NOT NULL,
  "resource_type" text NOT NULL,
  "resource_id" text NOT NULL,
  "parent_id" text REFERENCES "comments"("id") ON DELETE cascade,
  "author_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "body" text NOT NULL,
  "deleted_at" integer,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_comments_resource" ON "comments" ("resource_type", "resource_id", "created_at");

CREATE INDEX IF NOT EXISTS "idx_comments_parent" ON "comments" ("parent_id", "created_at");

CREATE INDEX IF NOT EXISTS "idx_comments_author" ON "comments" ("author_id", "created_at");

CREATE TABLE IF NOT EXISTS "comment_likes" (
  "comment_id" text NOT NULL REFERENCES "comments"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  PRIMARY KEY ("comment_id", "user_id")
);

CREATE INDEX IF NOT EXISTS "idx_comment_likes_comment" ON "comment_likes" ("comment_id");

CREATE TABLE IF NOT EXISTS "forum_threads" (
  "id" text PRIMARY KEY NOT NULL,
  "title" text NOT NULL,
  "body" text NOT NULL,
  "category" text DEFAULT 'general' NOT NULL,
  "like_count" integer DEFAULT 0 NOT NULL,
  "author_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "deleted_at" integer,
  "pinned_at" integer,
  "locked_at" integer,
  "edited_at" integer,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL,
  "last_activity_at" integer DEFAULT (unixepoch()) NOT NULL
);

-- A `forum_threads` created before categories, likes or moderation existed.
ALTER TABLE "forum_threads" ADD COLUMN "category" text DEFAULT 'general' NOT NULL;

ALTER TABLE "forum_threads" ADD COLUMN "like_count" integer DEFAULT 0 NOT NULL;

ALTER TABLE "forum_threads" ADD COLUMN "pinned_at" integer;

ALTER TABLE "forum_threads" ADD COLUMN "locked_at" integer;

ALTER TABLE "forum_threads" ADD COLUMN "edited_at" integer;

CREATE INDEX IF NOT EXISTS "idx_forum_threads_activity" ON "forum_threads" ("last_activity_at", "id");

CREATE INDEX IF NOT EXISTS "idx_forum_threads_author" ON "forum_threads" ("author_id", "created_at");

CREATE INDEX IF NOT EXISTS "idx_forum_threads_category" ON "forum_threads" ("category", "last_activity_at", "id");

CREATE TABLE IF NOT EXISTS "forum_thread_likes" (
  "thread_id" text NOT NULL REFERENCES "forum_threads"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  PRIMARY KEY ("thread_id", "user_id")
);

CREATE INDEX IF NOT EXISTS "idx_forum_thread_likes_thread" ON "forum_thread_likes" ("thread_id");

CREATE TABLE IF NOT EXISTS "forum_reactions" (
  "target_type" text NOT NULL,
  "target_id" text NOT NULL,
  "thread_id" text NOT NULL REFERENCES "forum_threads"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "emoji" text NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  PRIMARY KEY ("target_type", "target_id", "user_id", "emoji")
);

CREATE INDEX IF NOT EXISTS "idx_forum_reactions_thread" ON "forum_reactions" ("thread_id");

CREATE TABLE IF NOT EXISTS "forum_reports" (
  "id" text PRIMARY KEY NOT NULL,
  "target_type" text NOT NULL,
  "target_id" text NOT NULL,
  "thread_id" text NOT NULL REFERENCES "forum_threads"("id") ON DELETE cascade,
  "reporter_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "reason" text NOT NULL,
  "details" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'open' NOT NULL,
  "resolved_by" text,
  "resolved_at" integer,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_forum_reports_status" ON "forum_reports" ("status", "created_at");

CREATE UNIQUE INDEX IF NOT EXISTS "idx_forum_reports_reporter_target" ON "forum_reports" ("reporter_id", "target_type", "target_id");

CREATE TABLE IF NOT EXISTS "forum_thread_reads" (
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "thread_id" text NOT NULL REFERENCES "forum_threads"("id") ON DELETE cascade,
  "last_read_at" integer NOT NULL,
  PRIMARY KEY ("user_id", "thread_id")
);

CREATE TABLE IF NOT EXISTS "forum_channel_reads" (
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "category" text NOT NULL,
  "last_read_at" integer NOT NULL,
  PRIMARY KEY ("user_id", "category")
);
