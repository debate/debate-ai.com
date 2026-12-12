-- Split competitive Mock Trial courtroom rounds out of the lecture shelf.
-- AMTA One Last Time courtroom recordings (and the Final Round) become style
-- 10 rounds on `/videos/mock_trial`; ceremonies and coaching stay lectures on
-- `/lectures/mock_trial`. Category is cleared so rounds do not reappear on the
-- lecture shelf (see also 0012_mock_trial_rounds_no_lecture_category.sql).
-- Safe to re-run: requires style IS NULL and admin_edited = 0.
UPDATE videos
SET
  source = 'round',
  style = 10,
  category = NULL,
  category_key = NULL,
  tournament = COALESCE(NULLIF(tournament, ''), 'One Last Time'),
  updated_at = unixepoch()
WHERE category_key = 'mock_trial'
  AND style IS NULL
  AND COALESCE(admin_edited, 0) = 0
  AND channel LIKE '%American Mock Trial Association%'
  AND (
    title LIKE 'OLT - R%'
    OR LOWER(title) LIKE '%final round%'
  );
