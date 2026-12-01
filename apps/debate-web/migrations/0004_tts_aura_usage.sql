-- Per-account daily count of Deepgram Aura read-aloud calls made through
-- Cloudflare Workers AI (`/api/tts`). Kokoro is the default voice; an account
-- gets 20 Aura calls per UTC day, then its Aura requests are spoken by Kokoro
-- (`lib/tts/aura-usage.ts`).
--
-- `lib/tts/aura-usage.ts` creates the same table on first use as a safety net;
-- applied here on deploy (.github/scripts/migrate-d1.ts) that check only reads
-- `sqlite_master` and finds nothing to do.

CREATE TABLE IF NOT EXISTS "tts_aura_usage" (
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "day" text NOT NULL,
  "calls" integer DEFAULT 0 NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL,
  PRIMARY KEY ("user_id", "day")
);
