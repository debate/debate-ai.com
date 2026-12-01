-- Organization homepages and blogs: the About section an organization's public
-- page shows (`organization_profiles`) and the posts it publishes
-- (`organization_posts`). Mirrors ORGANIZATION_BLOG_DDL in
-- lib/organizations/ensure-tables.ts and the definitions in
-- lib/database/schema.ts. Every statement is idempotent.

CREATE TABLE IF NOT EXISTS "organization_profiles" (
  "organization_id" text PRIMARY KEY NOT NULL REFERENCES "organization"("id") ON DELETE cascade,
  "description" text DEFAULT '' NOT NULL,
  "website" text,
  "location" text,
  "links" text DEFAULT '[]' NOT NULL,
  "is_public" integer DEFAULT 0 NOT NULL,
  "members_can_publish" integer DEFAULT 0 NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
);

CREATE TABLE IF NOT EXISTS "organization_posts" (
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
);

CREATE UNIQUE INDEX IF NOT EXISTS "organization_posts_org_slug_unique" ON "organization_posts" ("organization_id", "slug");

CREATE INDEX IF NOT EXISTS "idx_organization_posts_org_feed" ON "organization_posts" ("organization_id", "status", "published_at");

CREATE INDEX IF NOT EXISTS "idx_organization_posts_feed" ON "organization_posts" ("status", "published_at");

CREATE INDEX IF NOT EXISTS "idx_organization_posts_author" ON "organization_posts" ("author_id", "updated_at");
