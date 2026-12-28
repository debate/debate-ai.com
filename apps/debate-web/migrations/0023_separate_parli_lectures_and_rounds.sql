-- Separate Parliamentary (Parli) lecture videos from recorded Parli debate
-- rounds so `/videos/parli` lists only style-8 rounds and `/lectures/parli`
-- lists only Parli lectures (mirroring Mock Trial's split in migrations 0010
-- and 0012).
--
-- Cloudflare D1 caps each LIKE pattern at 50 bytes (`SQLITE_MAX_LIKE_PATTERN_LENGTH`),
-- so multi-word title matches are split into short AND predicates.
--
-- Safe to re-run:
-- 1) Move the 6 reported Parli lecture videos onto `/lectures/parli` (style
--    NULL, category = 'Parli', category_key = 'parli', source = 'lecture').
-- 2) Move any other instructional/lecture videos misfiled as style-8 Parli
--    rounds onto `/lectures/parli`.
-- 3) Clear leftover `category = 'Parli'` / `category_key = 'parli'` from
--    actual style-8 Parli debate rounds so they stay off `/lectures/parli`.

-- ---------------------------------------------------------------------------
-- 1) Reported Outreach Debate / Parli lectures that were filed under Parli rounds
-- ---------------------------------------------------------------------------
UPDATE videos
SET
  source = 'lecture',
  style = NULL,
  category = 'Parli',
  category_key = 'parli',
  tournament = NULL,
  round_level = NULL,
  aff_team = NULL,
  neg_team = NULL,
  aff_win = NULL,
  judge_decision = NULL,
  computed_title = NULL,
  updated_at = unixepoch()
WHERE (
    (LOWER(title) LIKE '%lay debate lecture%' AND LOWER(title) LIKE '%aarav motivala%')
    OR (LOWER(title) LIKE '%prepping in parliamentary%' AND LOWER(title) LIKE '%siona belawat%')
    OR (LOWER(title) LIKE '%lay debate in parliamentary%' AND LOWER(title) LIKE '%siona belawat%')
    OR (LOWER(title) LIKE '%introduction to speeches%' AND LOWER(title) LIKE '%siona belawat%')
    OR (LOWER(title) LIKE '%structure of parliamentary%' AND LOWER(title) LIKE '%siona belawat%')
    OR (LOWER(title) LIKE '%lay debate lecture%' AND LOWER(title) LIKE '%sudeep vattikuti%')
  )
  AND (
    style IS NOT NULL
    OR source != 'lecture'
    OR category_key IS NULL
    OR category_key != 'parli'
  );

-- ---------------------------------------------------------------------------
-- 2) General instructional / lecture videos misfiled under style 8 (Parli rounds)
-- ---------------------------------------------------------------------------
UPDATE videos
SET
  source = 'lecture',
  style = NULL,
  category = 'Parli',
  category_key = 'parli',
  tournament = NULL,
  round_level = NULL,
  aff_team = NULL,
  neg_team = NULL,
  aff_win = NULL,
  judge_decision = NULL,
  computed_title = NULL,
  updated_at = unixepoch()
WHERE style = 8
  AND (
    LOWER(title) LIKE '%lecture%'
    OR LOWER(title) LIKE '%webinar%'
    OR LOWER(title) LIKE '%tutorial%'
    OR LOWER(title) LIKE '%how to %'
    OR LOWER(title) LIKE '%workshop%'
    OR LOWER(title) LIKE '%seminar%'
    OR LOWER(title) LIKE '%lesson%'
    OR LOWER(title) LIKE '%crash course%'
    OR LOWER(title) LIKE '%explainer%'
    OR LOWER(title) LIKE '%explained%'
    OR LOWER(title) LIKE '%lay debate%'
    OR LOWER(title) LIKE '%prepping in%'
    OR LOWER(title) LIKE '%prepping for%'
    OR LOWER(title) LIKE 'introduction to %'
    OR LOWER(title) LIKE '% introduction to %'
    OR LOWER(title) LIKE 'intro to %'
    OR LOWER(title) LIKE '% intro to %'
    OR LOWER(title) LIKE 'structure of %'
    OR LOWER(title) LIKE '% structure of %'
    OR LOWER(title) LIKE 'overview of %'
    OR LOWER(title) LIKE 'basics of %'
    OR LOWER(title) LIKE 'fundamentals of %'
    OR LOWER(title) LIKE 'what is %'
    OR (
      (LOWER(title) LIKE '% tips%' OR LOWER(title) LIKE '% guide%')
      AND LOWER(title) NOT LIKE '% vs %'
      AND LOWER(title) NOT LIKE '% vs. %'
      AND LOWER(title) NOT LIKE '% v. %'
    )
    OR (
      LOWER(TRIM(channel)) = 'outreach debate'
      AND LOWER(title) NOT LIKE '% vs %'
      AND LOWER(title) NOT LIKE '% vs. %'
      AND LOWER(title) NOT LIKE '% v. %'
      AND LOWER(title) NOT LIKE '% final%'
      AND LOWER(title) NOT LIKE '% semi%'
      AND LOWER(title) NOT LIKE '% quarter%'
      AND LOWER(title) NOT LIKE '% octa%'
      AND LOWER(title) NOT LIKE '% round %'
    )
  );

-- ---------------------------------------------------------------------------
-- 3) Clear leftover Parli lecture category from remaining style-8 Parli rounds
-- ---------------------------------------------------------------------------
UPDATE videos
SET
  category = NULL,
  category_key = NULL,
  source = CASE WHEN source = 'lecture' THEN 'round' ELSE source END,
  updated_at = unixepoch()
WHERE style = 8
  AND category_key = 'parli';
