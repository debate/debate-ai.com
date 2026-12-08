-- Synergy Slayer journal MDX pages, served at request time via @fumadocs/mdx-remote.
CREATE TABLE IF NOT EXISTS "synergy_slayer_mdx" (
  "slug" text PRIMARY KEY NOT NULL,
  "title" text DEFAULT '' NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "content" text NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_synergy_slayer_mdx_updated" ON "synergy_slayer_mdx" ("updated_at");
