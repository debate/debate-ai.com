-- Per-user 1–3 star ratings on debate cards (corpus id or content fingerprint).
-- One row per (card_key, user); aggregates are counted at read/write time.
-- `lib/card-ratings/ensure-tables.ts` creates the same table on first use.

CREATE TABLE IF NOT EXISTS "card_ratings" (
  "card_key" text NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "stars" integer NOT NULL,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL,
  PRIMARY KEY ("card_key", "user_id")
);

CREATE INDEX IF NOT EXISTS "idx_card_ratings_card" ON "card_ratings" ("card_key");
