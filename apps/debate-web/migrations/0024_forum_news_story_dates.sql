-- Forums News Feed: move the six starter stories from Dec 2025 to Dec 2026.
--
-- 0023_forum_news_stories.sql seeded them one year (31,536,000 s) early, so
-- stories about the 2026–27 season showed 2025 dates and ranked as a year old.
-- 0023 is already recorded as applied, so editing it would change nothing.
--
-- Each column is matched on its own against the exact (id, seeded value) pair:
-- removing a story rewrites updated_at but leaves created_at wrong, and an
-- edited or already-moved value no longer matches, so a re-run is a no-op.

UPDATE "forum_news_stories"
SET "created_at" = "created_at" + 31536000
WHERE ("id", "created_at") IN (VALUES
  ('10000000-0000-4000-8000-000000000001', 1766707200),
  ('10000000-0000-4000-8000-000000000002', 1766685600),
  ('10000000-0000-4000-8000-000000000003', 1766664000),
  ('10000000-0000-4000-8000-000000000004', 1766642400),
  ('10000000-0000-4000-8000-000000000005', 1766620800),
  ('10000000-0000-4000-8000-000000000006', 1766599200)
);

UPDATE "forum_news_stories"
SET "updated_at" = "updated_at" + 31536000
WHERE ("id", "updated_at") IN (VALUES
  ('10000000-0000-4000-8000-000000000001', 1766707200),
  ('10000000-0000-4000-8000-000000000002', 1766685600),
  ('10000000-0000-4000-8000-000000000003', 1766664000),
  ('10000000-0000-4000-8000-000000000004', 1766642400),
  ('10000000-0000-4000-8000-000000000005', 1766620800),
  ('10000000-0000-4000-8000-000000000006', 1766599200)
);

-- Only the first starter story was seeded as featured.
UPDATE "forum_news_stories"
SET "featured_at" = "featured_at" + 31536000
WHERE "id" = '10000000-0000-4000-8000-000000000001' AND "featured_at" = 1766707200;
