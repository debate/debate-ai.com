-- The biweekly digest email's admin state: one row (id = 1) holding whether
-- sending is on (off until an admin turns it on), when the last digest went
-- out, and how the last scheduled run ended. No row means "off, never sent".
--
-- `lib/digest/tables.ts` holds the same DDL as a per-isolate safety net;
-- applied here on deploy (.github/scripts/migrate-d1.ts) that check finds
-- nothing to do. `last_sent_at` and `last_run_at` are epoch milliseconds.

CREATE TABLE IF NOT EXISTS "email_digest_state" (
  "id" integer PRIMARY KEY NOT NULL,
  "enabled" integer DEFAULT 0 NOT NULL,
  "last_sent_at" integer,
  "last_run_at" integer,
  "last_status" text,
  "last_recipient_count" integer,
  "updated_at" integer,
  "updated_by" text
);
