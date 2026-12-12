-- Mock Trial rounds (style 10) leave the lecture shelf. They keep style 10 for
-- `/videos/mock_trial`; practice lectures alone keep category_key = mock_trial
-- on `/lectures/mock_trial`. Safe to re-run: only clears category on style-10
-- rows that still carry the Mock Trial lecture key.
UPDATE videos
SET
  category = NULL,
  category_key = NULL,
  updated_at = unixepoch()
WHERE style = 10
  AND category_key = 'mock_trial'
  AND COALESCE(admin_edited, 0) = 0;
