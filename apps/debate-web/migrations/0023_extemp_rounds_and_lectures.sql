-- Segregate Extemporaneous Speaking videos into competitive Extemp rounds
-- (style 11, source = 'round', Watch section `/videos/extemp`) and Extemp
-- lectures (`category = 'Extemporaneous'`, `category_key = 'extemporaneous'`,
-- `style = NULL`, Lectures section `/lectures/extemporaneous`).
--
-- Safe to re-run: guards non-admin-edited rows and uses idempotent predicates.

-- 1. Promote verified Extemp competition rounds (finals, semis, quarters,
--    round robins, prelims, finalists/placements, NSDA Nationals speeches,
--    and USX/IX semifinal room recordings) to style 11 rounds.
UPDATE videos
SET
  source = 'round',
  style = 11,
  category = NULL,
  category_key = NULL,
  updated_at = unixepoch()
WHERE COALESCE(admin_edited, 0) = 0
  AND (
    video_id IN (
      'Nol2T2QkCvk',
      'lBuNO2kl-kg',
      '1nsTOuHz2AM',
      'ygWZZQcEzus',
      'PvJwk3acaC0',
      'ieG6fx7d8Z8',
      'xm9v7wB50Xk',
      'OKph9Kq8Xa8',
      'bsBvJizbr9s',
      'wZR_e760iIQ',
      '0XOY3E6hlDA',
      '9dE_iwCcg8w',
      'uu4WJCTVcVM',
      'v-C6lp05sRA',
      'ii6KH_zcVoY',
      'nXNDShEGOOI',
      '6WgZYMEYbYY',
      '1a-TFQNSujo',
      'cgkTm-_Igdg',
      'DGA50sNzF7Y',
      'nyEJ8tIbsDI',
      'N2LCJa935Js',
      'sLsTO3sNIYw',
      'CK5pAFQHPVM',
      'W9Dze7SIy9c',
      'dXk43Ky5rPE',
      'xErz53gl9Dc',
      'BVb4yDBk0tI',
      'O-8r050RTF8',
      'vbjZRUWcKuI',
      'gnrOqGQvXUs',
      'KJCRuCtA9MY',
      '4mSwSFht3Zw'
    )
    OR (
      style IS NULL
      AND (
        LOWER(title) LIKE '%extemp%'
        OR LOWER(title) LIKE '%usx %'
        OR LOWER(title) LIKE 'ix semi%'
        OR LOWER(title) LIKE 'fx %final%'
        OR LOWER(title) LIKE 'dx %final%'
      )
      AND LOWER(title) NOT LIKE '%extemping%'
      AND (
        LOWER(title) LIKE '%final%'
        OR LOWER(title) LIKE '%semi%'
        OR LOWER(title) LIKE '%quarterfinal%'
        OR LOWER(title) LIKE '%octafinal%'
        OR LOWER(title) LIKE '%octofinal%'
        OR LOWER(title) LIKE '%round robin%'
        OR LOWER(title) LIKE '%round 1%'
        OR LOWER(title) LIKE '%round 2%'
        OR LOWER(title) LIKE '%round 3%'
        OR LOWER(title) LIKE '%round 4%'
        OR LOWER(title) LIKE '%round 5%'
        OR LOWER(title) LIKE '%round 6%'
        OR LOWER(title) LIKE '%1st place%'
        OR LOWER(title) LIKE '%2nd place%'
        OR LOWER(title) LIKE '%3rd place%'
        OR LOWER(title) LIKE '%president''s bowl%'
        OR LOWER(title) LIKE '%nationals 20%'
      )
      AND LOWER(title) NOT LIKE '%analysis%'
      AND LOWER(title) NOT LIKE '%breakdown%'
      AND LOWER(title) NOT LIKE '%breaks down%'
      AND LOWER(title) NOT LIKE '%interview%'
      AND LOWER(title) NOT LIKE '%lecture%'
      AND LOWER(title) NOT LIKE '%tutorial%'
      AND LOWER(title) NOT LIKE '%how to%'
      AND LOWER(title) NOT LIKE '%guide%'
      AND LOWER(title) NOT LIKE '%tip%'
      AND LOWER(title) NOT LIKE '%drill%'
      AND LOWER(title) NOT LIKE '%practice%'
      AND LOWER(title) NOT LIKE '%demo%'
      AND LOWER(title) NOT LIKE '%primer%'
      AND LOWER(title) NOT LIKE '%crash course%'
      AND LOWER(title) NOT LIKE '%outline%'
      AND LOWER(title) NOT LIKE '%intro%'
      AND LOWER(title) NOT LIKE '%mastering%'
      AND LOWER(title) NOT LIKE '%developing%'
      AND LOWER(title) NOT LIKE '%structuring%'
      AND LOWER(title) NOT LIKE '%researching%'
      AND LOWER(title) NOT LIKE '%adapting%'
      AND LOWER(title) NOT LIKE '%ceremon%'
      AND LOWER(title) NOT LIKE '%promo%'
      AND LOWER(title) NOT LIKE '%recap%'
      AND LOWER(title) NOT LIKE '%review%'
    )
  );

-- 2. Refile verified Extemp lectures, analyses, breakdowns, and interviews
--    onto the Extemp lectures shelf (`Extemporaneous` / `extemporaneous`,
--    style NULL, source = 'lecture'). Leaves non-Extemp videos (including
--    `v5ukxJn4vaM` "Theory Debate - Extemping Theory 101") untouched.
UPDATE videos
SET
  source = 'lecture',
  style = NULL,
  category = 'Extemporaneous',
  category_key = 'extemporaneous',
  updated_at = unixepoch()
WHERE COALESCE(admin_edited, 0) = 0
  AND video_id IN (
    '1ePYGzuNBJI',
    'A2-5Jgl4-wY',
    'zHneXCPWhUk',
    'vcrJByX4wHg',
    'nb-qSIUmsOg',
    'EjiOEwcgeUo',
    'sz7NMEBzv_4',
    'EaOjVC1Isi0',
    '043V4vIXf5k',
    'rkZQZt-fF64',
    'YX0ivt4Xnww',
    'sHQxBVom_Ng',
    'pKb83Eeh-EA',
    'FRamNDu5_Fo',
    'WX73u-8ux64',
    'DWNMlc2cLXU',
    'al25e5wle2A',
    'j1WAMRk4nos',
    'nU4f3ArywJQ',
    'Qf19KYaWcC4',
    'cIIzIneaqDI',
    'WcFE9DgI3Tw',
    'O-i4ODMePL8',
    'M353apk9L7k',
    'S-0f5j8zbmU',
    'wIyLnXy5sTw'
  );

-- 3. Ensure style-11 Extemp rounds never keep a leftover Extemp lecture key.
UPDATE videos
SET
  category = NULL,
  category_key = NULL,
  updated_at = unixepoch()
WHERE style = 11
  AND category_key = 'extemporaneous'
  AND COALESCE(admin_edited, 0) = 0;
