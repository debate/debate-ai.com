-- 1:1 direct messages between contacts / org teammates.
CREATE TABLE IF NOT EXISTS "direct_messages" (
  "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  "sender_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "recipient_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "body" text NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "read_at" integer
);
CREATE INDEX IF NOT EXISTS "idx_direct_messages_pair_created" ON "direct_messages" ("sender_id", "recipient_id", "created_at");
CREATE INDEX IF NOT EXISTS "idx_direct_messages_recipient" ON "direct_messages" ("recipient_id", "read_at");
