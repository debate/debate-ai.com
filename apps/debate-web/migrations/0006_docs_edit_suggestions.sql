-- Docs / journal page edits suggested from the docs toolbar.
CREATE TABLE IF NOT EXISTS "docs_edit_suggestions" (
  "id" text PRIMARY KEY NOT NULL,
  "page" text NOT NULL,
  "title" text DEFAULT '' NOT NULL,
  "original" text NOT NULL,
  "proposed" text NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "user_id" text,
  "ip_hash" text,
  "user_agent" text,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "resolved_by" text,
  "resolved_at" integer
);
CREATE INDEX IF NOT EXISTS "idx_docs_edit_suggestions_page" ON "docs_edit_suggestions" ("page", "status");
CREATE INDEX IF NOT EXISTS "idx_docs_edit_suggestions_status" ON "docs_edit_suggestions" ("status", "created_at");
CREATE INDEX IF NOT EXISTS "idx_docs_edit_suggestions_ip" ON "docs_edit_suggestions" ("ip_hash", "created_at");
