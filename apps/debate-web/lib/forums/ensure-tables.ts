/**
 * @fileoverview Creates the forum's tables on a live D1 and adds the columns
 * categories, thread likes and moderation brought with them.
 *
 * The tracked migration `apps/debate-web/migrations/0002_forum_community.sql`
 * applies the same DDL on deploy; this is the per-isolate safety net for a
 * database that has not been migrated yet. Drizzle names every column in a
 * `select()`, so one missing column would fail the whole feed with
 * `no such column`. Every statement is idempotent (`IF NOT EXISTS`, and the
 * column adds go through `ensureTableColumns`), so a migrated database pays
 * one `sqlite_master` read and one `PRAGMA` per isolate and nothing else.
 *
 * The DDL matches the forum tables in lib/database/schema.ts; an operator can
 * also run {@link FORUM_DDL} by hand with `wrangler d1 execute`.
 *
 * @module lib/forums/ensure-tables
 */
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { forumThreads } from "@/lib/database/schema";

export const FORUM_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "comments" (
  "id" text PRIMARY KEY NOT NULL,
  "resource_type" text NOT NULL,
  "resource_id" text NOT NULL,
  "parent_id" text REFERENCES "comments"("id") ON DELETE cascade,
  "author_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "body" text NOT NULL,
  "deleted_at" integer,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS "idx_comments_resource" ON "comments" ("resource_type", "resource_id", "created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_comments_parent" ON "comments" ("parent_id", "created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_comments_author" ON "comments" ("author_id", "created_at")`,
  `CREATE TABLE IF NOT EXISTS "comment_likes" (
  "comment_id" text NOT NULL REFERENCES "comments"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  PRIMARY KEY ("comment_id", "user_id")
)`,
  `CREATE INDEX IF NOT EXISTS "idx_comment_likes_comment" ON "comment_likes" ("comment_id")`,
  `CREATE TABLE IF NOT EXISTS "forum_threads" (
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
)`,
  `CREATE INDEX IF NOT EXISTS "idx_forum_threads_activity" ON "forum_threads" ("last_activity_at", "id")`,
  `CREATE INDEX IF NOT EXISTS "idx_forum_threads_author" ON "forum_threads" ("author_id", "created_at")`,
  `CREATE TABLE IF NOT EXISTS "forum_thread_likes" (
  "thread_id" text NOT NULL REFERENCES "forum_threads"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  PRIMARY KEY ("thread_id", "user_id")
)`,
  `CREATE INDEX IF NOT EXISTS "idx_forum_thread_likes_thread" ON "forum_thread_likes" ("thread_id")`,
  `CREATE TABLE IF NOT EXISTS "forum_reactions" (
  "target_type" text NOT NULL,
  "target_id" text NOT NULL,
  "thread_id" text NOT NULL REFERENCES "forum_threads"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "emoji" text NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  PRIMARY KEY ("target_type", "target_id", "user_id", "emoji")
)`,
  `CREATE INDEX IF NOT EXISTS "idx_forum_reactions_thread" ON "forum_reactions" ("thread_id")`,
  `CREATE TABLE IF NOT EXISTS "forum_reports" (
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
)`,
  `CREATE INDEX IF NOT EXISTS "idx_forum_reports_status" ON "forum_reports" ("status", "created_at")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "idx_forum_reports_reporter_target" ON "forum_reports" ("reporter_id", "target_type", "target_id")`,
  `CREATE TABLE IF NOT EXISTS "forum_thread_reads" (
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "thread_id" text NOT NULL REFERENCES "forum_threads"("id") ON DELETE cascade,
  "last_read_at" integer NOT NULL,
  PRIMARY KEY ("user_id", "thread_id")
)`,
  `CREATE TABLE IF NOT EXISTS "forum_channel_reads" (
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "category" text NOT NULL,
  "last_read_at" integer NOT NULL,
  PRIMARY KEY ("user_id", "category")
)`,
];

/**
 * Created after the column adds: an index on `category` cannot be built on a
 * `forum_threads` that predates the column, and the `CREATE TABLE` above is a
 * no-op on exactly that table.
 */
export const FORUM_POST_COLUMN_DDL: readonly string[] = [
  `CREATE INDEX IF NOT EXISTS "idx_forum_threads_category" ON "forum_threads" ("category", "last_activity_at", "id")`,
];

const GUARD_KEY = "forum-tables";

/** Creates the forum tables and adds missing columns once per isolate, sending DDL only for a missing object; a failure is retried after a cooldown. */
export function ensureForumTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(GUARD_KEY, async () => {
    await createMissingSchemaObjects(db, FORUM_DDL);
    await ensureTableColumns(db, forumThreads);
    await createMissingSchemaObjects(db, FORUM_POST_COLUMN_DDL);
  });
}

/** Test-only: forget that the tables were already created. */
export function resetEnsuredForumTables(): void {
  forgetSchemaGuard(GUARD_KEY);
}
