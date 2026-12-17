-- Split overcrowded Topic Lectures and NSDA Speech shelves onto format- and
-- speech-event-specific categories. Pattern updates only; safe to re-run.
-- Skips admin_edited rows. The admin endpoint
-- POST /api/admin/videos/reclassify-topic-nsda-lectures re-runs classifyLecture
-- for anything these patterns miss.

-- PF Topic Lectures
UPDATE videos
SET category = 'PF Topic Lectures',
    category_key = 'pf_topic_lectures',
    updated_at = unixepoch()
WHERE style IS NULL
  AND COALESCE(admin_edited, 0) = 0
  AND category_key IN ('topic_lectures', 'topic_analysis', 'pf___ld_topic_analysis')
  AND (
    title LIKE '%Public Forum%'
    OR title LIKE '% PF %'
    OR title LIKE 'PF %'
    OR title LIKE '% PF/%'
    OR title LIKE '%/PF %'
    OR title LIKE 'PF/%'
  );

-- LD Topic Lectures
UPDATE videos
SET category = 'LD Topic Lectures',
    category_key = 'ld_topic_lectures',
    updated_at = unixepoch()
WHERE style IS NULL
  AND COALESCE(admin_edited, 0) = 0
  AND category_key IN ('topic_lectures', 'topic_analysis', 'pf___ld_topic_analysis')
  AND (
    title LIKE '%Lincoln-Douglas%'
    OR title LIKE '%Lincoln Douglas%'
    OR title LIKE '% LD %'
    OR title LIKE 'LD %'
    OR title LIKE '% LD/%'
    OR title LIKE '%/LD %'
    OR title LIKE 'LD/%'
  );

-- Policy Topic Lectures (format tag or known camp literature series)
UPDATE videos
SET category = 'Policy Topic Lectures',
    category_key = 'policy_topic_lectures',
    updated_at = unixepoch()
WHERE style IS NULL
  AND COALESCE(admin_edited, 0) = 0
  AND category_key IN ('topic_lectures', 'topic_analysis', 'pf___ld_topic_analysis')
  AND (
    title LIKE '%Policy Debate%'
    OR title LIKE '%Policy Topic%'
    OR title LIKE '%Arctic Topic%'
    OR title LIKE '%Intellectual Property%'
    OR title LIKE '%Arms Sales%'
    OR title LIKE '%Water Resources%'
    OR title LIKE '%National Health Insurance%'
    OR title LIKE '%Economic Inequality%'
    OR title LIKE '%Space Militarization%'
    OR title LIKE '%NATO Topic%'
    OR title LIKE '%Healthcare Topic%'
    OR title LIKE '%Introduction to NATO%'
    OR title LIKE '%China Topic%'
  );

-- Speech events from NSDA Speech
UPDATE videos
SET category = 'Original Oratory',
    category_key = 'original_oratory',
    updated_at = unixepoch()
WHERE style IS NULL
  AND COALESCE(admin_edited, 0) = 0
  AND category_key = 'nsda_speech'
  AND (title LIKE '%Original Oratory%' OR title LIKE '% Oratory %' OR title LIKE '%- Oratory%');

UPDATE videos
SET category = 'Extemporaneous',
    category_key = 'extemporaneous',
    updated_at = unixepoch()
WHERE style IS NULL
  AND COALESCE(admin_edited, 0) = 0
  AND category_key = 'nsda_speech'
  AND title LIKE '%Extemp%';

UPDATE videos
SET category = 'Informative Speaking',
    category_key = 'informative_speaking',
    updated_at = unixepoch()
WHERE style IS NULL
  AND COALESCE(admin_edited, 0) = 0
  AND category_key = 'nsda_speech'
  AND (title LIKE '%Informative%' OR title LIKE '%Expository%');

UPDATE videos
SET category = 'Interpretation',
    category_key = 'interpretation',
    updated_at = unixepoch()
WHERE style IS NULL
  AND COALESCE(admin_edited, 0) = 0
  AND category_key = 'nsda_speech'
  AND (
    title LIKE '%Interp%'
    OR title LIKE '%Interpretation%'
    OR title LIKE '%Poetry%'
    OR title LIKE '%Prose%'
    OR title LIKE '%Storytelling%'
    OR title LIKE '%Spoken-Word%'
    OR title LIKE '%Spoken Word%'
  );

UPDATE videos
SET category = 'Big Questions',
    category_key = 'big_questions',
    updated_at = unixepoch()
WHERE style IS NULL
  AND COALESCE(admin_edited, 0) = 0
  AND category_key = 'nsda_speech'
  AND title LIKE '%Big Questions%';

UPDATE videos
SET category = 'WSD',
    category_key = 'wsd',
    updated_at = unixepoch()
WHERE style IS NULL
  AND COALESCE(admin_edited, 0) = 0
  AND category_key = 'nsda_speech'
  AND (title LIKE '%World Schools%' OR title LIKE '%WSD%');

UPDATE videos
SET category = 'Congress',
    category_key = 'congress',
    updated_at = unixepoch()
WHERE style IS NULL
  AND COALESCE(admin_edited, 0) = 0
  AND category_key = 'nsda_speech'
  AND title LIKE '%Congress%';
