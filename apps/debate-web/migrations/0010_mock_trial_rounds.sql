-- Split competitive Mock Trial courtroom rounds out of the lecture shelf.
-- AMTA One Last Time courtroom recordings (and the Final Round) become style
-- 10 rounds on the Mock Trial dual shelf; ceremonies and coaching stay
-- lectures. Safe to re-run: requires style IS NULL and admin_edited = 0.
UPDATE videos
SET
  source = 'round',
  style = 10,
  category = 'Mock Trial',
  category_key = 'mock_trial',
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
