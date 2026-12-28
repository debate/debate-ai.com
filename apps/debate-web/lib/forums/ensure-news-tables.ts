/**
 * @fileoverview Per-isolate safety net creating the Forums News Feed tables
 * when a D1 database has not yet run `migrations/0023_forum_news_stories.sql`.
 *
 * On a migrated database this costs one `sqlite_master` read per isolate and
 * sends zero DDL writes (see `lib/database/schema-guard.ts`).
 *
 * @module lib/forums/ensure-news-tables
 */

import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";

export const FORUM_NEWS_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "forum_news_stories" (
  "id" text PRIMARY KEY NOT NULL,
  "title" text NOT NULL,
  "summary" text NOT NULL,
  "url" text,
  "source_name" text DEFAULT 'Debate AI' NOT NULL,
  "topic" text DEFAULT 'community' NOT NULL,
  "author_id" text REFERENCES "user"("id") ON DELETE set null,
  "author_name" text DEFAULT 'Debate AI' NOT NULL,
  "vote_count" integer DEFAULT 0 NOT NULL,
  "featured_at" integer,
  "deleted_at" integer,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS "idx_forum_news_stories_created" ON "forum_news_stories" ("created_at", "id")`,
  `CREATE INDEX IF NOT EXISTS "idx_forum_news_stories_votes" ON "forum_news_stories" ("vote_count", "created_at", "id")`,
  `CREATE INDEX IF NOT EXISTS "idx_forum_news_stories_topic" ON "forum_news_stories" ("topic", "created_at", "id")`,
  `CREATE INDEX IF NOT EXISTS "idx_forum_news_stories_author" ON "forum_news_stories" ("author_id", "created_at")`,
  `CREATE TABLE IF NOT EXISTS "forum_news_story_votes" (
  "story_id" text NOT NULL REFERENCES "forum_news_stories"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  PRIMARY KEY ("story_id", "user_id")
)`,
  `CREATE INDEX IF NOT EXISTS "idx_forum_news_story_votes_story" ON "forum_news_story_votes" ("story_id")`,
];

const GUARD_KEY = "forum-news-tables";

/** Ensures the Forums News Feed tables and indexes exist once per isolate. */
export function ensureForumNewsTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(GUARD_KEY, async () => {
    await createMissingSchemaObjects(db, FORUM_NEWS_DDL);
  });
}

/** Test-only: clear the memoized schema guard. */
export function resetEnsuredForumNewsTables(): void {
  forgetSchemaGuard(GUARD_KEY);
}
