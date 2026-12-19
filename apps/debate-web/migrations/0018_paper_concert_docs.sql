-- Google Doc URLs the admin Paper concert stores and checks for text updates.
CREATE TABLE IF NOT EXISTS "paper_concert_docs" (
  "id" text PRIMARY KEY NOT NULL,
  "title" text DEFAULT '' NOT NULL,
  "url" text NOT NULL,
  "paper_slug" text NOT NULL,
  "last_text_hash" text,
  "last_word_count" integer DEFAULT 0 NOT NULL,
  "last_checked_at" integer,
  "last_published_at" integer,
  "last_status" text DEFAULT 'idle' NOT NULL,
  "last_error" text,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
);
