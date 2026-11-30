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
