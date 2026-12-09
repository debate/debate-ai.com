-- Messages left on a school page for its coaches / owners.
CREATE TABLE IF NOT EXISTS "school_messages" (
  "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  "school_slug" text NOT NULL,
  "sender_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "body" text NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "read_at" integer
);
CREATE INDEX IF NOT EXISTS "idx_school_messages_school_created" ON "school_messages" ("school_slug", "created_at");
CREATE INDEX IF NOT EXISTS "idx_school_messages_school_unread" ON "school_messages" ("school_slug", "read_at");
