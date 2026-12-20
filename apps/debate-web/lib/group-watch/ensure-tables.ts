/**
 * @fileoverview Creates the group-watch tables on a live D1.
 *
 * The tracked migration `migrations/0020_group_watch_sessions.sql` applies the
 * same DDL on deploy; this is the per-isolate safety net for a database that
 * has not been migrated yet.
 *
 * @module lib/group-watch/ensure-tables
 */
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { groupWatchSessions } from "@/lib/database/schema";

const GUARD = "group-watch-tables";

export const GROUP_WATCH_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "group_watch_sessions" (
  "id" text PRIMARY KEY NOT NULL,
  "host_user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "host_name" text NOT NULL,
  "organization_id" text,
  "join_code" text NOT NULL,
  "title" text NOT NULL,
  "video_id" text NOT NULL,
  "video_title" text NOT NULL,
  "video_kind" text NOT NULL,
  "status" text DEFAULT 'scheduled' NOT NULL,
  "scheduled_date" text,
  "scheduled_time" text,
  "playing" integer DEFAULT 0 NOT NULL,
  "position_seconds" real DEFAULT 0 NOT NULL,
  "playback_updated_at" integer DEFAULT 0 NOT NULL,
  "created_at" integer NOT NULL,
  "updated_at" integer NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS "idx_group_watch_sessions_host" ON "group_watch_sessions" ("host_user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_group_watch_sessions_org" ON "group_watch_sessions" ("organization_id")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "idx_group_watch_sessions_join_code" ON "group_watch_sessions" ("join_code")`,
  `CREATE INDEX IF NOT EXISTS "idx_group_watch_sessions_date" ON "group_watch_sessions" ("scheduled_date")`,
  `CREATE TABLE IF NOT EXISTS "group_watch_session_members" (
  "session_id" text NOT NULL REFERENCES "group_watch_sessions"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "display_name" text NOT NULL,
  "joined_at" integer NOT NULL,
  PRIMARY KEY ("session_id", "user_id")
)`,
  `CREATE INDEX IF NOT EXISTS "idx_group_watch_session_members_user" ON "group_watch_session_members" ("user_id")`,
  `CREATE TABLE IF NOT EXISTS "group_watch_messages" (
  "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  "session_id" text NOT NULL REFERENCES "group_watch_sessions"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "display_name" text NOT NULL,
  "body" text NOT NULL,
  "created_at" integer NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS "idx_group_watch_messages_session" ON "group_watch_messages" ("session_id", "created_at")`,
];

export function ensureGroupWatchTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(GUARD, async () => {
    await createMissingSchemaObjects(db, GROUP_WATCH_DDL);
  });
}

export function resetEnsuredGroupWatchTables(): void {
  forgetSchemaGuard(GUARD);
}

void groupWatchSessions;
