-- The auth schema better-auth's plugins read and write on every request:
-- the organization plugin's tables (lib/organizations/ensure-tables.ts), the
-- passkey and two-factor tables (lib/auth/ensure-security-tables.ts), and the
-- `user` / `session` columns the anonymous, admin, organization and
-- two-factor plugins name in every query.
--
-- `getAuth()` used to send all of this as DDL on the first request of every
-- Worker isolate. Applied here on deploy (.github/scripts/migrate-d1.ts), the
-- runtime check only reads `sqlite_master` / `PRAGMA table_info` and finds
-- nothing to do. Every statement is idempotent: creates are IF NOT EXISTS and
-- the runner forgives "duplicate column name" on a column add.

CREATE TABLE IF NOT EXISTS "organization" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "logo" text,
  "created_at" integer NOT NULL,
  "metadata" text
);

CREATE UNIQUE INDEX IF NOT EXISTS "organization_slug_unique" ON "organization" ("slug");

CREATE TABLE IF NOT EXISTS "member" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "role" text DEFAULT 'member' NOT NULL,
  "created_at" integer NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_member_organization" ON "member" ("organization_id");

CREATE INDEX IF NOT EXISTS "idx_member_user" ON "member" ("user_id");

CREATE TABLE IF NOT EXISTS "invitation" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE cascade,
  "email" text NOT NULL,
  "role" text,
  "status" text DEFAULT 'pending' NOT NULL,
  "expires_at" integer NOT NULL,
  "created_at" integer NOT NULL,
  "inviter_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade
);

CREATE INDEX IF NOT EXISTS "idx_invitation_organization" ON "invitation" ("organization_id");

CREATE INDEX IF NOT EXISTS "idx_invitation_email" ON "invitation" ("email");

CREATE TABLE IF NOT EXISTS "passkey" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text,
  "public_key" text NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "credential_id" text NOT NULL,
  "counter" integer NOT NULL,
  "device_type" text NOT NULL,
  "backed_up" integer NOT NULL,
  "transports" text,
  "created_at" integer,
  "aaguid" text
);

CREATE INDEX IF NOT EXISTS "idx_passkey_user" ON "passkey" ("user_id");

CREATE INDEX IF NOT EXISTS "idx_passkey_credential" ON "passkey" ("credential_id");

CREATE TABLE IF NOT EXISTS "two_factor" (
  "id" text PRIMARY KEY NOT NULL,
  "secret" text NOT NULL,
  "backup_codes" text NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "verified" integer DEFAULT 1,
  "failed_verification_count" integer DEFAULT 0,
  "locked_until" integer
);

CREATE INDEX IF NOT EXISTS "idx_two_factor_user" ON "two_factor" ("user_id");

CREATE INDEX IF NOT EXISTS "idx_two_factor_secret" ON "two_factor" ("secret");

ALTER TABLE "user" ADD COLUMN "is_anonymous" integer DEFAULT 0 NOT NULL;

ALTER TABLE "user" ADD COLUMN "role" text;

ALTER TABLE "user" ADD COLUMN "banned" integer DEFAULT 0;

ALTER TABLE "user" ADD COLUMN "ban_reason" text;

ALTER TABLE "user" ADD COLUMN "ban_expires" integer;

ALTER TABLE "user" ADD COLUMN "two_factor_enabled" integer DEFAULT 0;

ALTER TABLE "session" ADD COLUMN "active_organization_id" text;

ALTER TABLE "session" ADD COLUMN "impersonated_by" text;
