/**
 * @fileoverview Creates the better-auth `organization` plugin's tables on a
 * live D1 and adds `session.active_organization_id`.
 *
 * The app ships no migrations folder (`drizzle/` is untracked, so a deploy
 * applies none — see lib/database/ensure-columns.ts), and Drizzle names every
 * column in an insert: with the plugin registered, better-auth writes
 * `active_organization_id` on every new session, so a D1 without that column
 * would fail every sign-in. The tracked migration
 * `apps/debate-web/migrations/0001_auth_schema.sql` creates them on deploy;
 * `getAuth()` still checks once per isolate as a safety net, but only sends
 * DDL for an object `sqlite_master` does not list (lib/database/schema-guard.ts),
 * so a migrated database pays one read and no writes.
 *
 * The DDL matches the `organization`, `member` and `invitation` definitions in
 * lib/database/schema.ts; an operator can also run {@link ORGANIZATION_DDL}
 * by hand with `wrangler d1 execute`.
 */
import { ensureTableColumns } from "@/lib/database/ensure-columns"
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard"
import { session } from "@/lib/database/schema"

export const ORGANIZATION_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "organization" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "logo" text,
  "created_at" integer NOT NULL,
  "metadata" text
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "organization_slug_unique" ON "organization" ("slug")`,
  `CREATE TABLE IF NOT EXISTS "member" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "role" text DEFAULT 'member' NOT NULL,
  "created_at" integer NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS "idx_member_organization" ON "member" ("organization_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_member_user" ON "member" ("user_id")`,
  `CREATE TABLE IF NOT EXISTS "invitation" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE cascade,
  "email" text NOT NULL,
  "role" text,
  "status" text DEFAULT 'pending' NOT NULL,
  "expires_at" integer NOT NULL,
  "created_at" integer NOT NULL,
  "inviter_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade
)`,
  `CREATE INDEX IF NOT EXISTS "idx_invitation_organization" ON "invitation" ("organization_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_invitation_email" ON "invitation" ("email")`,
]

/** The `ensureSchemaOnce` key; `getAuth()` reads it to know the check finished. */
export const ORGANIZATION_TABLES_GUARD = "organization-tables"

/**
 * Creates whichever organization tables are missing and adds the session
 * column, once per isolate. On a migrated database this is one
 * `sqlite_master` read and one `PRAGMA`; a failure is retried only after a
 * cooldown (lib/database/schema-guard.ts).
 */
export function ensureOrganizationTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(ORGANIZATION_TABLES_GUARD, async () => {
    await createMissingSchemaObjects(db, ORGANIZATION_DDL)
    await ensureTableColumns(db, session)
  })
}

/** Test-only: forget that the tables were already created. */
export function resetEnsuredOrganizationTables(): void {
  forgetSchemaGuard(ORGANIZATION_TABLES_GUARD)
}

/**
 * The organization homepage and blog tables (`organization_profiles` and
 * `organization_posts` in lib/database/schema.ts), also created by the tracked
 * migration `migrations/0002_organization_blogs.sql`. The blog routes and pages
 * run {@link ensureOrganizationBlogTables} as the safety net for a database the
 * migration has not reached yet; on a migrated one it is one `sqlite_master` read.
 */
export const ORGANIZATION_BLOG_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "organization_profiles" (
  "organization_id" text PRIMARY KEY NOT NULL REFERENCES "organization"("id") ON DELETE cascade,
  "description" text DEFAULT '' NOT NULL,
  "website" text,
  "location" text,
  "links" text DEFAULT '[]' NOT NULL,
  "is_public" integer DEFAULT 0 NOT NULL,
  "members_can_publish" integer DEFAULT 0 NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS "organization_posts" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE cascade,
  "author_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "slug" text NOT NULL,
  "title" text NOT NULL,
  "excerpt" text DEFAULT '' NOT NULL,
  "body" text NOT NULL,
  "cover_image" text,
  "status" text DEFAULT 'draft' NOT NULL,
  "published_at" integer,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "organization_posts_org_slug_unique" ON "organization_posts" ("organization_id", "slug")`,
  `CREATE INDEX IF NOT EXISTS "idx_organization_posts_org_feed" ON "organization_posts" ("organization_id", "status", "published_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_organization_posts_feed" ON "organization_posts" ("status", "published_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_organization_posts_author" ON "organization_posts" ("author_id", "updated_at")`,
]

const ORGANIZATION_BLOG_GUARD = "organization-blog-tables"

/** Creates whichever blog tables are missing, once per isolate. */
export function ensureOrganizationBlogTables(db: unknown): Promise<void> {
  return ensureSchemaOnce(ORGANIZATION_BLOG_GUARD, async () => {
    await createMissingSchemaObjects(db, ORGANIZATION_BLOG_DDL)
  })
}

/** Test-only: forget that the blog tables were already created. */
export function resetEnsuredOrganizationBlogTables(): void {
  forgetSchemaGuard(ORGANIZATION_BLOG_GUARD)
}
