-- Cursor pagination on /api/videos orders by (published_ms DESC, video_id ASC)
-- or (view_count DESC, video_id ASC). The single-column indexes leave a temp
-- B-tree for the second term; these walk both.
CREATE INDEX IF NOT EXISTS "idx_videos_published_ms_video_id" ON "videos" ("published_ms", "video_id");
CREATE INDEX IF NOT EXISTS "idx_videos_view_count_video_id" ON "videos" ("view_count", "video_id");
