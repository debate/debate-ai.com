-- Forums News Feed: debate stories and member upvotes.
--
-- `lib/forums/ensure-news-tables.ts` carries the same DDL as a per-isolate
-- safety net; applied here on deploy (.github/scripts/migrate-d1.ts), the
-- runtime check runs one `sqlite_master` read and sends no DDL.

CREATE TABLE IF NOT EXISTS "forum_news_stories" (
  "id" text PRIMARY KEY NOT NULL,
  "title" text NOT NULL,
  "summary" text NOT NULL,
  "url" text,
  "source_name" text DEFAULT 'Debate AI' NOT NULL,
  "topic" text DEFAULT 'community' NOT NULL,
  "author_id" text REFERENCES "user"("id") ON DELETE set null,
  "author_name" text DEFAULT 'Debate AI' NOT NULL,
  "vote_count" integer DEFAULT 0 NOT NULL,
  "featured_at" integer,
  "deleted_at" integer,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_forum_news_stories_created" ON "forum_news_stories" ("created_at", "id");

CREATE INDEX IF NOT EXISTS "idx_forum_news_stories_votes" ON "forum_news_stories" ("vote_count", "created_at", "id");

CREATE INDEX IF NOT EXISTS "idx_forum_news_stories_topic" ON "forum_news_stories" ("topic", "created_at", "id");

CREATE INDEX IF NOT EXISTS "idx_forum_news_stories_author" ON "forum_news_stories" ("author_id", "created_at");

CREATE TABLE IF NOT EXISTS "forum_news_story_votes" (
  "story_id" text NOT NULL REFERENCES "forum_news_stories"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "created_at" integer DEFAULT (unixepoch()) NOT NULL,
  PRIMARY KEY ("story_id", "user_id")
);

CREATE INDEX IF NOT EXISTS "idx_forum_news_story_votes_story" ON "forum_news_story_votes" ("story_id");

-- Starter Debate AI stories so the feed is ready to browse and vote on
-- immediately after migration. INSERT OR IGNORE keeps re-runs idempotent and
-- preserves any existing votes or edits.
INSERT OR IGNORE INTO "forum_news_stories" (
  "id", "title", "summary", "url", "source_name", "topic",
  "author_id", "author_name", "vote_count", "featured_at", "created_at", "updated_at"
) VALUES
  (
    '10000000-0000-4000-8000-000000000001',
    '2026–27 Policy, LD & Public Forum Topic Breakdowns Are Live',
    'Compare this season''s resolutions side by side, review core Aff and Neg ground, and sign up for topic research squads before your next tournament.',
    '/topics',
    'Debate AI',
    'topics',
    NULL,
    'Debate AI Editorial',
    0,
    1766707200,
    1766707200,
    1766707200
  ),
  (
    '10000000-0000-4000-8000-000000000002',
    'National Circuit Standings & Matchup Simulator Refreshed',
    'Explore updated Bradley-Terry team and school ratings across HS Policy, College Policy, Lincoln-Douglas, and Public Forum, and test head-to-head pairings.',
    '/rank',
    'Debate AI Rankings',
    'tournaments',
    NULL,
    'Debate AI Editorial',
    0,
    NULL,
    1766685600,
    1766685600
  ),
  (
    '10000000-0000-4000-8000-000000000003',
    'Cutting and Sharing Evidence Faster with Open Caselist Sync',
    'Round-trip Verbatim .docx files in Debate Editor, spot reused cards across the circuit, and track topic coverage gaps with your squad.',
    '/research',
    'Debate AI Research',
    'research',
    NULL,
    'Debate AI Editorial',
    0,
    NULL,
    1766664000,
    1766664000
  ),
  (
    '10000000-0000-4000-8000-000000000004',
    'Speech Times, Prep Clocks & Rules Reference Across Formats',
    'Check constructive lengths, cross-examination rules, and speaker burdens for Policy, Lincoln-Douglas, Public Forum, Parliamentary, and Congress in one place.',
    '/docs/debate-basics/formats-rules',
    'Debate AI Guides',
    'formats',
    NULL,
    'Debate AI Editorial',
    0,
    NULL,
    1766642400,
    1766642400
  ),
  (
    '10000000-0000-4000-8000-000000000005',
    'Sharpen Rebuttals Between Tournaments in Practice vs. AI',
    'Run a timed practice round against an AI opponent with customizable judging styles, speech pacing feedback, and flow summaries.',
    '/practice/versus-ai',
    'Debate AI Practice',
    'community',
    NULL,
    'Debate AI Editorial',
    0,
    NULL,
    1766620800,
    1766620800
  ),
  (
    '10000000-0000-4000-8000-000000000006',
    'Watch Elimination Rounds & Topic Lectures in the LEARN Library',
    'Browse national finals, coaching breakdowns, and strategy lectures with synced round metadata and picture-in-picture playback while flowing.',
    '/videos',
    'Debate AI LEARN',
    'tournaments',
    NULL,
    'Debate AI Editorial',
    0,
    NULL,
    1766599200,
    1766599200
  );
