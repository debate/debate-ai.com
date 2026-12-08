---
title: Operations
description: Scheduled jobs and troubleshooting a running deployment
---

# Operations

## Scheduled jobs

Defined in `wrangler.jsonc` under `env.production.triggers.crons` and handled by `scheduled()`
in `worker/index.ts`:

| Cron (UTC) | Jobs |
| --- | --- |
| `0 6 * * *` | Daily YouTube channel scan for new videos (needs `YOUTUBE_API_KEY`). |
| `0 8 * * MON` | YouTube view-count refresh (needs `YOUTUBE_API_KEY`); purge of old `reuse_check_log` rows; finishing the card search FTS and sort indexes; opening automatic prediction markets. |
| `0 7 * * SUN` | Weekly backup of content tables (videos, cards, history; no user data) to R2 and KV. |
| `30 * * * *` | Moves card full text/markup and caselist doc HTML still in D1 into the `CARD_TEXT` R2 bucket, resuming from `cron/move-text-cursor.json` in that bucket; idles once done and rescans daily. Same work as the admin "Move card text to R2" button, but throttled because it shares D1 with live traffic: 100-card pages, a 3 s pause after each page, a 4-minute budget, and it stops for the hour as soon as D1 says it is overloaded. (Back-to-back 500-card pages for 10 minutes overloaded D1 every hour and turned signed-in requests into 500s/503s.) |
| `45 * * * *` | Hourly "Scrape caselists by rank" (`lib/caselist/hourly-ranked-scrape.ts`): the admin Imports card's scrape for the next unsaved ranked teams, current season first, highest rank first, capped at 100 teams per run. Per team it saves the rounds and cites, finds each opponent's page, and downloads the team's and the opponents' open-source speech docs to `CARD_TEXT`, so full debates pair up. Calls the same code as the manual button (`syncTeamPages`, `planOpponentSync`/`syncOpponentRounds`, `syncTeamFile`). openCaselist allows ten downloads a minute and a cron invocation lasts at most 15 minutes, so a run has a 13-minute budget (about 70 documents) and usually finishes a few teams, not 100; the team it stops inside is kept in `caselist_scrape_state` (`in-flight`) and finished first next hour. A `lock` row (20-minute expiry) makes an overlapping run skip, and teams with no page this season, or that errored, sit out for 7 days / 1 day (`caselist_scrape_skips`). Pause or resume it from the card (`paused` row); the card shows the schedule, last run and teams left, and the run logs `[ranked-caselist-scrape] N teams processed … M teams left`. Needs an openCaselist login (Admin → Service logins, else `OPENCASELIST_API_KEY` or `CASELIST_USERNAME` + `CASELIST_PASSWORD`) and the `CARD_TEXT` R2 bucket; with either missing it logs and skips. |

The Imports card **Cache caselist as CardMirror + index cites**
(`/api/admin/caselist-cmir-index`, `lib/caselist/cmir-cache-index.ts`) is
admin-driven, not a cron: it walks already-stored `.docx` rows, writes
`caselist-cmir/<id>.cmir` into `CARD_TEXT`, and indexes cards into CARD search.
Run it after ranked scrape / team sync has filled `caselist-files/…`.

The Imports card **Sync Aff / Neg / Elim win rates**
(`/api/admin/side-win-rates-sync`, `lib/rankings/season-side-win-rates-sync.ts`)
is also admin-driven: it walks selected formats × seasons (defaults: all five
circuits, last 10 prior seasons, top 100) using Extinction.GG rankings (HS +
college) or NPDL for Parli, then Tabroom ballots, and stores Aff/Neg/Elim rates
in D1. Same aggregation as `bun run sync-side-win-rates` in
`@debate-ai/rankings`. Needs a Tabroom session (Admin → Service logins, else
`TABROOM_API_KEY`); the panel fails clearly without one.

## Troubleshooting

- **`no such table` / `no such column` errors.** The schema did not reach the database. Re-run
  [A fresh database](./database.md#a-fresh-database) on an empty database, or apply the missing statements.
- **Sign-in redirects to the wrong domain or fails the origin check.** Set `BETTER_AUTH_URL` to
  your origin and add any other hosts to `BETTER_AUTH_ALLOWED_HOSTS`.
- **Nobody can open `/admin`.** Set `ADMIN_EMAIL` in `wrangler.jsonc` or `ADMIN_EMAILS` on the Worker.
- **Variables vanish after a deploy.** `keep_vars` was removed from `wrangler.jsonc`, or they
  were set on a different environment than the one you deploy.
- **Content-table backups fail with `exceededCpu`.** Keep `limits.cpu_ms` at 120000; that requires
  the Workers Standard usage model.
- **A user's saved item is missing from a list, or opening it says it is damaged.** Its row's
  `data` column (the JSON-encoded client record in `saved_flows`, `saved_drill_sets`,
  `saved_tool_records` and the other account tables) can't be parsed. List routes skip such a
  row instead of failing the whole list (`parseSavedRows` in `apps/debate-web/lib/api/saved-rows.ts`),
  and `GET /api/flows/[clientId]` / `GET /api/rounds/[clientId]` answer 422 for one. Fix or
  delete the row in D1; the user can also remove a damaged flow or round from their account.
- **Offline mode does not work.** The build skipped `build:sw`; use `bun run build`.
