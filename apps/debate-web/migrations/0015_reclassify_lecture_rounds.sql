-- DEB-342: finish lecture→round reclassification.
--
-- 1) Clear leftover lecture categories on videos that already have a debate
--    style (except dual-shelf format collections: WSD/ACC/Parli/Congress).
--    This is why All-Seasons lecture browse still showed college octofinals
--    like Harvard Iowa EW vs Northwestern CY and Wake UTD HD vs Michigan CS —
--    style was 4, but category_key stayed novice___introductory.
-- 2) Set style on high-confidence tournament round titles that are still
--    style-null (including the prior audit's source=round FULL_ROUND highs
--    that never got a style). Safe to re-run: each UPDATE requires style IS
--    NULL (promotions) or a non-dual category_key (clears).

-- ---------------------------------------------------------------------------
-- Clear hybrid lecture categories on styled rounds
-- ---------------------------------------------------------------------------
UPDATE videos
SET
  category = NULL,
  category_key = NULL,
  source = CASE WHEN source = 'lecture' THEN 'round' ELSE source END,
  updated_at = unixepoch()
WHERE style IS NOT NULL
  AND category_key IS NOT NULL
  AND category_key NOT IN ('wsd', 'acc', 'parli', 'congress');

-- ---------------------------------------------------------------------------
-- Promote remaining high-confidence style-null tournament rounds
-- ---------------------------------------------------------------------------
UPDATE videos SET style = 2, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'aYc6Y45yzGU' AND style IS NULL;
UPDATE videos SET style = 2, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = '8Ovl7nYcRws' AND style IS NULL;
UPDATE videos SET style = 2, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'vE8w-7cPP2s' AND style IS NULL;
UPDATE videos SET style = 2, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'eaKz7xJSYWE' AND style IS NULL;
UPDATE videos SET style = 2, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'eGWo9s-hbDg' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'AdRWzcpqg2E' AND style IS NULL;
UPDATE videos SET style = 3, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'uEBA8hygc88' AND style IS NULL;
UPDATE videos SET style = 3, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'dQQ2ha3HhdU' AND style IS NULL;
UPDATE videos SET style = 2, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'K4shCk8u6F4' AND style IS NULL;
UPDATE videos SET style = 2, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = '84tWuolWqu0' AND style IS NULL;
UPDATE videos SET style = 2, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'BuLU-fnGEcM' AND style IS NULL;
UPDATE videos SET style = 2, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'rsqyIUdbH6g' AND style IS NULL;
UPDATE videos SET style = 4, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'Xkb02fSB2m0' AND style IS NULL;
UPDATE videos SET style = 4, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'BAKoKhRXyos' AND style IS NULL;
UPDATE videos SET style = 4, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'k6EscHqmPKY' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'XG-x-xBf0Kk' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'EX6uF8FtMLg' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = '9LO4k59H__w' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = '1DsWf_HwKnQ' AND style IS NULL;
UPDATE videos SET style = 2, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'a9X22I-30G4' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = '07rwCSUbiRc' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 's5n20dLq23w' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'Moo_Mr90O9o' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'gXKR7Wwu6GI' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = '1-im2GImdg8' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'ztKrLwswT_Q' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'Zg90uxqkqag' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'cNewNV6mqMg' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'dph_sCFoYnI' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'h8qIhCJouRk' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'tjiMdYTi39k' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'yGDSRsW_ens' AND style IS NULL;
UPDATE videos SET style = 1, category = NULL, category_key = NULL, source = 'round', admin_edited = 1, updated_at = unixepoch() WHERE video_id = 'zrVAkTdCLKM' AND style IS NULL;
