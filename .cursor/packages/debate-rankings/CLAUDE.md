# CLAUDE.md — `debate-rankings`

Public (`@debate-ai/` scope). The web UI's side of the `debate-rankings-sync-data`
submodule. Two entry points with different rules:

- **`.` (`src/index.ts`) — data, no React.** The dataset list and CSV loader,
  the site's rating scale (`rating-offset.ts`), team and tournament lookups,
  college history, matchup models. The Worker imports it, so keep it free of
  React, `next/*` and DOM code.
- **`./leaderboard` (`src/leaderboard/index.ts`) — the rankings UI.** The
  `/practice/rankings` leaderboard, team and school profile pages, the matchup
  simulator, team labels and school logos, follows and "my ranked teams", and
  the Tournament results page (`standings/TournamentResultsPanel`, synced to
  `/api/tournament-results`, mounted at `/coaching/standings`). Moved
  here from `debate-videos`.
- **`src/schools/` (via `./src/schools/…`)** — the school-claim rules
  (`school-claims.ts`: codes, TTLs, body parsers, logo limits — shared by the
  app's `/api/school-claims` routes and the UI) and the owner UI
  (`ui/MySchoolSettings`, `ui/SchoolOwnerPanel`). `SchoolProfileView` stays in
  `debate-webview` because it is the one that wires in `@debate-ai/videos`.

## Rules

- **Never import `debate-videos`.** It depends on this package. A profile's
  Videos section is injected: `ProfileVideosProvider` takes the grid
  (`ProfileVideos` from `@debate-ai/videos`), and a profile rendered without a
  provider just has no Videos section. Hosts (`debate-webview`'s team and
  school routes) wrap the pages. The "Who debated whom" graph's round videos
  work the same way: `HeadToHeadVideosProvider` takes a finder, and
  `HeadToHeadVideos` from `@debate-ai/videos` wraps the leaderboard on
  `/rank` and in `LecturesPage`.
- **The leaderboard UI owns its primitives** (`src/leaderboard/ui/`), copied
  from `debate-videos`'s; `src/schools/ui` uses this package's own copies in `src/ui/`.
- **Don't edit the submodule.** Site-only additions belong here so
  `git submodule update --remote` stays a clean refresh.

## The official rankings source: the live Elo ratings scraper

- The upstream site is deliberately **not named or credited** anywhere outside
  the scraper itself (`src/extinction.ts`, the `/api/extinction` proxy route
  and `extinction-store.ts`). UI text, docs and other comments say "Elo
  ratings" instead; don't add the name, a credit line or a link back.

- `src/extinction.ts` is the official loader. `loadRankingDataset(id, seasonYear?)`
  fetches the upstream `<EXTINCTION_BASE_URL>/{teams,bids}/<Prefix><YY><YY>.json`
  (`HSPolicy`, `HSLD`, `HSPF`, `CollegePolicy`; 2015-16 on) via
  `getDebateData`, joins on `SchoolTeamCode`, and for the current season merges
  the CSVs' aff/neg win rates, matches and field stats (`mergeSideWinRates`).
  College Policy has no bids file (403) — that is expected, not an error.
- The upstream site sends **no CORS headers**, so in a browser `extinctionFileUrl`
  routes through the app's cached proxy `/api/extinction/<teams|bids>/<file>`
  (`apps/debate-web/app/api/extinction/[kind]/[file]/route.ts`, 403/404
  passed through). Past seasons are served from D1 (`extinction_season_files`,
  `apps/debate-web/lib/rankings/extinction-store.ts`), fetched upstream
  once and saved; only the current season is fetched live
  (Cloudflare cache 30 min). Server code and tests fetch directly.
- Elo is shifted by `EXTINCTION_ELO_SHIFT` before `toSiteRating`; the shift
  keeps rating gaps, so simulations are unchanged.
- The CSV loader is `loadCsvRankingDataset` (`rating-offset.ts`): current season
  fallback when the upstream site is down, and the only source for `hsld_sepoct`.
  Tests that read bundled data use it, so they stay off the network.

## Rankings sync and bundled data (from the removed `debate-data-sync`)

- `src/sync/` holds the ranking and results scrapers/parsers (NDCA, debatedrills,
  debate.land, TOC bid list and sheet, CEDA/TOC champions, NDT school history,
  Elo merge) plus `opponent-team-profile.ts`, whose `OpponentTeamProfile` is
  cross-package API: `debate-round` persists it (`src/state/opponentTeamProfiles.ts`)
  and the app's D1 schema mirrors it. Grep before you rename a field.
- `src/sync/sync-npdl-rankings.ts` scrapes NPDL parliamentary rankings
  (parliamentarydebate.org pages hold inline HTML tables through 2022-23, a
  gviz script for 2023-24, and embedded published Google Sheets from
  2024-25; 2017-18 is the first ranked season). Runtime is **D1-only**:
  `/api/rankings/npdl` reads `npdl_rankings` + `npdl_rankings_seasons`
  (`apps/debate-web/lib/rankings/npdl-rankings-store.ts`) and scrapes a
  never-saved season straight into D1; the daily 06:00 cron re-scrapes the
  newest three seasons and rewrites one only when its hash changed. The save
  is one `db.batch()` of drizzle query builders: D1's driver can't batch a
  raw `db.run(sql…)` that binds values (libsql can, so the store tests run on
  both drivers). There is **no JSON production fallback**.
  Committed JSON under `data/` (NDT, topics, champions, tournaments, side
  bias, college participants, head-to-head, season-side-win-rates, Parli
  Tabroom rounds, College Parli derived rankings, legacy topics) is a one-shot
  seed input. NPDL, HS tournament archive, and College Parli h2h snapshots
  are gitignored local files (`NPDL_RANKINGS_JSON`, `HS_ARCHIVE_JSON`,
  `COLLEGE_PARLI_H2H_JSON`). Refresh with the matching `bun run sync-*` /
  `build-ndt-history` script, then `bun run db:seed:rankings` /
  `db:seed:rankings:d1` (from `apps/debate-web`) via
  `migrations/0001_rankings_json.sql` + `0002_rankings_catalog.sql` +
  `0003_hs_archive_and_college_parli_h2h.sql` +
  `.github/scripts/seed-rankings.ts`. Runtime readers use D1 only
  (`rankings-catalog-store.ts`, `npdl-rankings-store.ts`,
  `ndt-school-history-store.ts`, `hs-archive-store.ts`) through
  `/api/rankings/*`, `/api/history`, `/api/videos/meta`, `/api/tournaments`.
  Empty NDT D1 is one-shot seeded from the `/_data/ndt-school-history.json`
  ASSETS snapshot (`ndt-school-history-seed.ts`). Empty College Parli D1
  rebuilds from `college_parli_h2h` when that table has rows, otherwise from
  `/_data/college-parli-rankings.json` (`college-parli-seed.ts`).
  Refresh College Parli with `bun run sync-college-parli`. `loadNdtHistory`, `loadHeadToHeadSeason`,
  `loadParliRounds`, `loadSeasonSideWinRates*`, and `loadSideBiasDataset` read
  those routes — **no JSON production fallback**. Sync client catalogs that
  need topic rows at module init (reason-docs topic codes, videos topic-areas,
  practice-drills challenges, `legacy-topics.ts`) may still import
  `data/debate-topics.json` / `legacy-*-topics.json`; server routes must not.
  Keep ranks as published (ties), and keep the User-Agent generic (no personal
  contact). Tests use `test/fixtures/npdl/`.
- `src/state/` holds the qualification points table/cutoff and tournament-results
  stores the app's `/api/settings` and `/api/tournament-results` read.
  `qualificationCutoffAccount.ts` keeps the cutoff in step with the account.
  `tournamentResultsAccount.ts` keeps the results in step with the account, on
  `@debate-ai/research-evidence`'s account-sync helpers. Import those only from
  UI files: the root entry must stay free of that package.
- `src/topics/debate-topics.ts` formats topic year rows (from D1 or seed JSON).
- `data/` holds seed assets (and the few sync client topic catalogs above),
  exported as `@debate-ai/rankings/data/*`. Excluded from coverage; rankings
  scrapers' JSON must not be imported by runtime API/UI loaders.
- Sync scripts hit external services. Know what a run costs and overwrites before
  running one (`bun run build-ndt-history` rewrites seed-input
  `data/ndt-school-history.json` — re-seed D1 after).
- Past-season Aff/Neg/Elim win rates for the top 100: `bun run sync-side-win-rates`
  (Tabroom API + submodule ballot exports) writes
  `data/season-side-win-rates/<format>/<season>.json` then re-seed D1;
  `loadRankingDataset` merges them for prior seasons via
  `/api/rankings/season-side-win-rates`. Never invent rates — leave `null` / "—"
  when Tabroom results do not support a fill. `TABROOM_API_KEY` is required for
  seasons without submodule history; College Policy 2025-26 can use
  `--upstream-only`.
- College Policy top 500 × last 15 prior seasons from College Debate Results
  (no Tabroom login): `bun run sync-college-results-seasons` writes
  `data/college-results-records/<season>.json` (every decided round + opponent)
  and refreshes `data/season-side-win-rates/college/<season>.json`. Query via
  `/api/rankings/college-results-records` and `/api/rankings/season-side-win-rates`.
  Ranking is Extinction.GG Elo (2015-16 on) or win totals for older seasons.
- Team pages load major-tournament records from `GET /api/rankings/team-records`
  (`src/team-records.ts`): College Debate Results `GET /teams?q=&year=` for
  college policy, Tabroom majors (signed-in round results) for high school.
  One line per major, newest first; Sync re-reads with `refresh=1`.
- Keep this package below the account sync: nothing here imports
  `debate-search-evidence`'s `account-sync/`; stores that mirror to the account
  (opponent profiles and scouted rounds) live in `debate-round`.
