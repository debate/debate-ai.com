---
title: Deploy
description: Run locally, create the D1 schema, deploy the Worker, crons, and troubleshooting
---

# Deploy

Local Miniflare development, creating and migrating D1, deploying to your Cloudflare account,
scheduled jobs, and common failures. Environment variables are listed in
[Environment variables](./environment-variables.md). Column-by-column table docs are under
[Database](../database/).

## Run it locally

Local development runs the real Worker runtime: `@cloudflare/vite-plugin` (in
`apps/debate-web/vite.config.ts`) starts workerd/Miniflare and reads the bindings from
`wrangler.jsonc`. D1, KV and R2 are simulated on disk under `apps/debate-web/.wrangler/state`
(gitignored). Nothing reaches your Cloudflare account.

1. **Fetch git submodules and install** (once per clone):

   ```bash
   git submodule update --init   # packages/rankings/debate-rankings-sync-data (+ optional sync clones)
   bun install
   ```

   `.gitmodules` lists three checkouts under `packages/`:

   - `packages/rankings/debate-rankings-sync-data` — ranking CSVs/config that `@debate-ai/rankings`
     imports (**required** for `bun run typecheck` / a full test run).
   - `packages/research/debate-editor-cardmirror` — optional clone of [debate/debate-editor](https://github.com/debate/debate-editor)
     for pulling CardMirror / Debate Editor upstream (runtime still uses
     `packages/research/debate-editor/vendor/cardmirror`).
   - `packages/tournaments/debate-tournaments-tabroom` — optional clone of
     [debate/debate-tournaments](https://github.com/debate/debate-tournaments) for Tabroom
     upstream sync (runtime uses `packages/tournaments/debate-tabroom/src`).

   A plain `git clone` leaves them empty; without rankings, `bun run typecheck` fails on
   missing `debate-rankings-sync-data/config/*.json` and `bun run test` fails a few hundred
   files that resolve `@debate-ai/rankings`. Clone with `git clone --recurse-submodules` to
   skip this step. Later, `bun run up` (`.github/scripts/update-submodules.sh`) fetches each
   submodule's tracked branch tip so you can bump pins and re-run the package sync scripts.

2. **Create the local database schema** (once, and again after schema changes; see
   [Create the schema](#create-the-schema)):

   ```bash
   cd apps/debate-web
   bunx drizzle-kit export --config drizzle.config.ts > /tmp/debate-schema.sql
   bunx wrangler d1 execute debate-ai-db --local --file /tmp/debate-schema.sql
   bunx wrangler d1 execute debate-ai-db-corpus --local --file /tmp/debate-schema.sql
   bun run db:migrate:d1 -- --local   # applies package migrations to both local D1s
   ```

3. **Demo tournament data** lands with `db:migrate:d1` from
   `packages/tournaments/debate-tournaments/migrations/demo_tournament.sql` (tracked). That
   file needs Tabroom tables first — run `bun run sync-upstream` in
   `packages/tournaments/debate-tournaments` before a local migrate on an empty D1. The app
   also reloads the demo via `POST /api/tabroom/host/demo` when it is missing.

4. **Add local secrets** in `apps/debate-web/.dev.vars` (gitignored, `KEY="value"` lines).
   Wrangler also reads `.env` in that folder when `.dev.vars` is absent; `.env*` is gitignored
   too. Nothing is required to boot: `BETTER_AUTH_SECRET` falls back to a development string
   and each missing key turns one feature off. Typical minimum for a useful dev setup:

   ```bash
   BETTER_AUTH_SECRET="<openssl rand -base64 32>"
   ADMIN_EMAILS="you@example.com"
   OPENROUTER_API_KEY="<your key>"      # or ANTHROPIC_API_KEY, for the AI features
   ```

5. **Start the dev server** from the repo root:

   ```bash
   bun run dev:web     # just the web app, http://localhost:3000
   bun run dev         # every package's dev task through turbo
   ```

6. **Run the production Worker locally** before deploying (from the repo root;
   root `preview` / `build` / `deploy` forward to `@debate-ai/web`):

   ```bash
   bun run preview     # vinext build + service worker + wrangler dev
   ```

`lib/database/libsql.ts` and `drizzle.config.ts` also describe a plain SQLite/libSQL database
(`DATABASE_URL`, default `file:./data/db.sqlite`). The app itself does not use it: the Vite
build sets `__USE_LIBSQL__` to `false`, so `getDB()` always uses the D1 binding. That file is
for drizzle-kit (`db:push`, `db:studio`, `db:generate`) and for the Node scripts in
`.github/scripts` (`seed-videos.ts`, `watch-counts.ts`).

## Create the schema

The app uses **two** Cloudflare D1 databases that share the same schema:

| Database | Binding | Role |
| --- | --- | --- |
| `debate-ai-db` | `debate_db` | App / account data (auth, settings, saved tools, forums, …) |
| `debate-ai-db-corpus` | `debate_db_corpus` | Shared content corpus (videos, debate cards + FTS, caselist, sync/import history) |

`debate-ai-db` is at Cloudflare's ~10GB D1 cap. The corpus DB adds another ~10GB of headroom.
Content routes call `getCorpusDBFromContext()` (`lib/database/d1-roles.ts`); until the Worker
var `D1_USE_CORPUS` is set they still hit `debate_db`, so you can provision and copy data before
cutover. After cutover, DROP the moved tables from `debate-ai-db` to free space (see
[Second D1 / corpus cutover](#second-d1--corpus-cutover)).

Tables come from three places (applied to **both** databases):

| Source | Tables | How they reach a database |
| --- | --- | --- |
| `apps/debate-web/lib/database/schema.ts` (Drizzle) | The app tables | `drizzle-kit export` or `db:push:d1` (below). The app's own `drizzle/` migrations folder is deliberately **not** in git. |
| `packages/*/migrations/*.sql` | Tabroom schema (`debate-tournaments/migrations/0001_*`, **generated / gitignored** — run that package's `sync-upstream` first), Tabroom demo seed (`debate-tournaments/migrations/demo_tournament.sql`, **tracked**), prediction markets, YouTube channels, topic polls, profile follows, plus data migrations for the video queue | `bun run db:migrate:d1` (`.github/scripts/migrate-d1.ts`). Missing package folders are skipped; the demo seed is skipped when the `tourn` table is absent. |
| Runtime `CREATE … IF NOT EXISTS` | `organization`/`member`/`invitation`, `qwksearch_connection`, `video_durations`, the card search FTS tables | Created by the app on first use |

### A fresh database

`bun run db:migrate:d1` bootstraps `schema.ts` onto any D1 that is missing the
base `user` table (a new `debate-ai-db-corpus`, or empty Miniflare), then applies
the tracked package migrations. A populated `debate-ai-db` skips bootstrap.

```bash
cd apps/debate-web
bun run db:migrate:d1                         # both DBs; add -- --local for Miniflare
```

To apply the CREATE statements by hand (same SQL migrate-d1 generates):

```bash
bunx drizzle-kit export --config drizzle.config.ts > /tmp/debate-schema.sql
bunx wrangler d1 execute debate-ai-db --remote --file /tmp/debate-schema.sql
bunx wrangler d1 execute debate-ai-db-corpus --remote --file /tmp/debate-schema.sql
bun run db:migrate:d1
```

`drizzle-kit export` only prints SQL; it needs no database or credentials.

**Alternative:** `bun run db:push:d1` pushes `schema.ts` straight to the remote D1 over HTTP
(`drizzle.config.ts` with `DRIZZLE_TARGET=d1`, which the script sets). It needs `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_DATABASE_ID` and
`CLOUDFLARE_D1_TOKEN` (an API token with D1 edit rights). Use it only on an empty database:
push compares the whole database against `schema.ts` and will offer to drop every table that
is not in it, which includes all Tabroom and FTS tables. Point `CLOUDFLARE_DATABASE_ID` at
each database UUID in turn when bootstrapping both.

### How `db:migrate:d1` works

`.github/scripts/migrate-d1.ts` applies each migration file once **per database** and records it in
`_d1_applied_migrations`. When a database has no `user` table it first applies every
`schema.ts` CREATE (`lib/database/schema-bootstrap.ts`) so ALTER / UPDATE migrations have
tables to attach to — required for empty corpus D1, skipped on the already-populated app DB.
drizzle-kit export ends each CREATE with `;`; bootstrap strips that before joining batches for
wrangler `--file` (otherwise `;;` empty splits fail remote D1 with "SQL code did not contain a
statement"). It rewrites `CREATE` statements to `IF NOT EXISTS` and isolates
`ALTER TABLE … ADD COLUMN` so a partly migrated database still converges, and it exits
non-zero on any other error so a deploy stops before shipping code whose schema did not land.

| Flag / variable | Effect |
| --- | --- |
| `--local` | Target the Miniflare databases instead of the remote ones. |
| `--dry-run` | Print what would run. |
| `D1_DATABASE_NAMES` | Comma/space-separated names to migrate (default `debate-ai-db debate-ai-db-corpus`). |
| `D1_DATABASE_NAME` | Single-database override (legacy); when set alone, only that name is migrated. |

It also reads `apps/debate-web/drizzle/*.sql` when that folder exists locally. The folder is
gitignored and must not be committed (see the repo's `AGENTS.md`).

### Second D1 / corpus cutover

Production already has `debate-ai-db-corpus`
(`f38559f6-f76d-42bd-8db0-910e39e75267`) bound as `debate_db_corpus` in
`apps/debate-web/wrangler.jsonc`. For a new account:

```bash
cd apps/debate-web
bunx wrangler d1 create debate-ai-db-corpus   # copy database_id into wrangler.jsonc (top level + env.production)
```

Then:

1. **Schema both DBs** — follow [A fresh database](#a-fresh-database) so corpus has the same
   tables as the app DB (export + `db:migrate:d1`).
2. **Copy content** from app → corpus while the app still reads the app DB (`D1_USE_CORPUS`
   unset). Use the admin content backup (`/api/admin/db-backup`) or table export against
   `debate-ai-db`, then `wrangler d1 execute debate-ai-db-corpus --remote --file=…`. Prefer
   the videos/cards/history groups; rebuild FTS on corpus after import if needed (card search
   maintenance cron / admin search-index).
3. **Verify row counts** on corpus (`SELECT COUNT(*)` for `debate_cards`, `videos`, …).
4. **Enable routing** — set Worker var `D1_USE_CORPUS=true` (dashboard or Admin → Environment).
   Content code paths then use `debate_db_corpus`.
5. **Free the app DB** — after a soak, `DROP TABLE` / `DROP` FTS objects listed in
   `CORPUS_TABLES` (`lib/database/d1-roles.ts`) on `debate-ai-db` only. Do **not** drop auth or
   user tables.

### Schema changes after the first deploy

- **New nullable columns** on `user_settings` and `session` are added automatically at runtime
  by `ensureTableColumns()` (`lib/database/ensure-columns.ts`).
- **Anything else** (new tables, other columns, indexes) has to be applied by hand. Run
  `drizzle-kit export` again and apply only the new statements with
  `bunx wrangler d1 execute debate-ai-db --remote --command "…"`. Package tables are covered by
  adding a new numbered file to that package's `migrations/` folder.

### Seeding and maintenance scripts

Run from `apps/debate-web`:

| Script | What it does |
| --- | --- |
| `bun run db:seed:videos` | Loads `data/videos/*.json` into the local libSQL `videos` table. |
| `bun run db:seed:videos:d1` | Writes the same as SQL and executes it on the remote D1. |
| `bun run db:seed:rankings` | One-shot: loads rankings JSON into local libSQL (`npdl_*`, `ndt_*`, catalog, HS archive, College Parli h2h). NPDL, HS archive, and College Parli h2h read gitignored local files (`NPDL_RANKINGS_JSON`, `HS_ARCHIVE_JSON`, `COLLEGE_PARLI_H2H_JSON`). Runtime reads D1 only. |
| `bun run db:seed:rankings:d1` | Same seed for remote D1 (`drizzle/seed/rankings-seed.sql` + wrangler). Day-to-day NPDL updates are scrape → D1 (cron / `/api/rankings/npdl`). |
| `bun run db:sync:authors` | Rebuilds the authors dataset from the docs MDX and loads `authors` / `citations` / `citation_authors`. |
| `bun run db:watch-counts` / `:d1` | Prints row counts while an import runs. |
| `bun run db:studio` | Drizzle Studio on the libSQL file. |

## Deploy to your Cloudflare account

### 1. Point the config at your account

Edit `apps/debate-web/wrangler.jsonc`:

| Setting | Change it to |
| --- | --- |
| `name` | Your Worker's name. If you use Cloudflare Workers Builds, it must match that project's name. |
| `vars.ADMIN_EMAIL` | Your admin email. It is hardcoded here and overrides any dashboard value. |
| `d1_databases[].database_id` (top level **and** `env.production`) | The id printed by `wrangler d1 create`. |
| `d1_databases[].database_name` | Only if you name the database something else; then also set `D1_DATABASE_NAME` for `db:migrate:d1` and edit the database name in the `db:seed:*` scripts in `package.json`. |
| `r2_buckets[].bucket_name` | Your bucket name, if different. |

Keep `keep_vars: true`: without it every `wrangler deploy` deletes plaintext variables you set
in the dashboard. Secrets survive either way.

### 2. Create the resources

```bash
cd apps/debate-web
bunx wrangler login
bunx wrangler d1 create debate-ai-db              # copy the database_id into wrangler.jsonc (binding debate_db)
bunx wrangler d1 create debate-ai-db-corpus       # second ~10GB DB (binding debate_db_corpus); see corpus cutover
bunx wrangler r2 bucket create debate-ai-db-backups   # optional: weekly backups
```

The KV namespace and the Durable Object need no manual step: wrangler provisions the KV
namespace on the first deploy, and the `migrations` block (`v1-debate-rooms`) registers
`DebateRoomSignal`.

### 3. Create the schema

Follow [A fresh database](#a-fresh-database) with `--remote`.

### 4. Set secrets

Secrets go in with `bunx wrangler secret put <NAME>` (add `--env production` if you deploy that
environment), or in bulk from a local `.dev.vars` with `bun run secrets:upload` from the repo
root. That script uploads to both Workers — staging `d-ebate-app` and production
`debate-ai-com` — and never prints values; `bun run secrets:upload -- --dry-run` lists names
only. Non-secret
settings can be plaintext variables in the dashboard. At minimum set
`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (your origin), and `ADMIN_EMAILS` if you need admins
beyond `vars.ADMIN_EMAIL`. See [Environment variables](./environment-variables.md) for the rest.

`NEXT_PUBLIC_*` variables are read by client code (`process.env.NEXT_PUBLIC_…`), so they must be
present in the environment of the **build**, not only on the Worker.

### 5. Build and deploy

From the **repo root** (Cloudflare Workers Builds imports the monorepo without
`cd apps/debate-web`; root `build` / `deploy` / `preview` / `start` filter to
`@debate-ai/web`):

```bash
bun run build          # vinext build → emit wrangler.json → offline SW (build:sw). All needed.
bun run deploy:prebuilt  # cf deploy --prebuilt (required after Vite plugin v2 Build Output)
# or the one-step path:
bun run deploy         # db:migrate:d1, build, @vinext/cloudflare deploy --skip-build
```

`bun run deploy` does `db:migrate:d1`, `build` and `@vinext/cloudflare deploy --skip-build` in
one step (that CLI also ends on `cf deploy --prebuilt` when `cloudflare.config.ts` is present).
Use `bun run build`, never `vinext build` alone: skipping `build:sw` ships no service worker and
offline mode silently stops working. The full monorepo turbo build is `bun run build:all`.

**Do not run bare `wrangler deploy` after `bun run build`.** Vite plugin v2 writes
`.cloudflare/output`; Wrangler 4.17x+ refuses and asks for `cf deploy` instead. Use
`bun run deploy:prebuilt` (or `bunx cf deploy --prebuilt` from `apps/debate-web`).

This app uses ISR / `fetch` caching, so `vinext({ cache: { data: kvDataAdapter() } })`
in `vite.config.ts` must stay wired, with the `VINEXT_KV_CACHE` KV binding in
`cloudflare.config.ts` and `wrangler.jsonc`. `vinext-cloudflare deploy` fails
closed without that adapter instead of falling back to a per-isolate memory cache.

**Cloudflare Workers Builds (dashboard).** Build command stays `bun run build` (repo root, or
the app root if **Root directory** is `apps/debate-web`). Set **Deploy command** to one of:

| Workers Builds root directory | Deploy command |
| --- | --- |
| Repository root (default for this monorepo) | `bun run deploy:prebuilt` |
| `apps/debate-web` | `bun run deploy:prebuilt` or `bunx cf deploy --prebuilt` |

Leave the old `bunx wrangler deploy` / `npx wrangler deploy` value and the build succeeds then
deploy fails with “Please run `cf deploy` instead.”

Workers Builds clones with recursive submodule update. Every mode-160000 gitlink in the tree
must have a matching `path` in `.gitmodules` (and a reachable public URL, or CF GitHub app
access). After the packages domain reorg, leftover gitlinks at the old flat paths
(`packages/debate-rankings-sync-data`, `packages/debate-tournaments-tabroom`) made clone fail
before install; those paths are in `.gitignore` so a leftover local checkout is not committed
again. Keep gitlinks and `.gitmodules` in lockstep. The build itself still runs
`.github/scripts/ensure-submodules.mjs`, which only inits the rankings data checkout when
missing — editor/tabroom remain optional sync clones.

**Production environment.** `wrangler.jsonc` / `cloudflare.config.ts` mode `prod` holds the cron
`triggers`. A plain default build uses the default Worker config (no crons). Select the
cron-bearing mode with `cf`/`vite` `--mode prod` when you need scheduled jobs on that Worker.

### 6. Continuous deployment (optional)

`.github/workflows/cloudflare-workers-deploy.yml` builds and deploys every app under `apps/`
that has a wrangler config, on pushes to `master` that touch `apps/**` or `packages/**`. It runs
`bun install`, critical smoke, `bun run build`, `bun run db:migrate:d1`, then
`node lib/cloudflare/deploy-prebuilt.mjs --use-deploy-json-name`, which runs
`cf deploy --prebuilt` after rewriting Build Output to the production Worker name
(`debate-ai-com` from `apps/debate-web/deploy.json`). A manual run (**Actions → Build → Run
workflow**) only builds and tests unless its **deploy_production** checkbox (default off) is
ticked; pushes to `master` always deploy. Workers Builds for `d-ebate-app` keeps the
`cloudflare.config.ts` name (no rename).

**GitHub Actions secrets (repository → Settings → Secrets and variables → Actions).** The
workflow runs `.github/scripts/configure-cloudflare-auth.sh` before migrate/deploy. It
prefers an API token and verifies credentials against the Cloudflare API first, so a bad
secret fails with a clear message instead of Wrangler's opaque D1 `Authentication error
[code: 10000]`.

| Secret | Required | Value shape |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | **Preferred** | API Token from [dash.cloudflare.com → My Profile → API Tokens → Create Token](https://dash.cloudflare.com/profile/api-tokens). Permissions: **Account → D1 → Edit**, **Account → Workers Scripts → Edit**, **Account → Workers R2 Storage → Edit** (build-archive / brand uploads). Account Resources: the account that owns `debate-ai-db`. |
| `CLOUDFLARE_ACCOUNT_ID` | Yes | That account's 32-character hex id (Workers overview → Account ID, or the account that lists D1 database `fedaf7ca-66e8-4f8c-9650-53ef56aa5979`). |
| `CLOUDFLARE_API_KEY` | Legacy alternative | **Global API Key** only (My Profile → API Tokens → View Global API Key): **37 hex characters**. Not an API Token. |
| `CLOUDFLARE_EMAIL` | With Global API Key | The Cloudflare login email for that Global API Key. |

Use **either** `CLOUDFLARE_API_TOKEN` (+ account id) **or** `CLOUDFLARE_API_KEY` +
`CLOUDFLARE_EMAIL` (+ account id). When both are set, the workflow uses the token and
clears the key/email for Wrangler (Wrangler would otherwise prefer the Global API Key and
ignore the token). Never paste an API Token into `CLOUDFLARE_API_KEY` — that is sent as
`X-Auth-Key` and Cloudflare returns code 10000.

Worker variables and secrets still live on the Worker, not in GitHub.

**Requiring tests to pass before a deploy.** The tests run on every deploy, but by default a
failure only adds a warning and a note in the run summary; the deploy still goes ahead. To make
any failing test stop the deploy (nothing is migrated or uploaded), set the repository variable
`REQUIRE_TESTS_TO_DEPLOY` to `true`:

- GitHub: **Settings → Secrets and variables → Actions → Variables → New repository variable**,
  name `REQUIRE_TESTS_TO_DEPLOY`, value `true`.
- Or from a terminal: `gh variable set REQUIRE_TESTS_TO_DEPLOY --body true --repo debate/debate-ai.com`.

Delete the variable, or set it to anything other than `true`, to turn the gate off again. A
manual run (**Actions → Build → Run workflow**) also has a **require_tests** checkbox that turns
the gate on for that one run.

## Scheduled jobs

Defined in `wrangler.jsonc` and `cloudflare.config.ts` and handled by `scheduled()`
in `worker/index.ts`. Production `vinext build` uses the default Cloudflare config
mode, which currently registers the weekly Elo snapshot tick (`20 6 * * *`) plus
the Monday and Sunday jobs. `--mode prod` still lists the full set:

| Cron (UTC) | Jobs |
| --- | --- |
| `0 6 * * *` | Daily YouTube channel scan for new videos (needs `YOUTUBE_API_KEY`). |
| `5 6 * * *` | Topic Starters file index and file-stats backfill. |
| `10 6 * * *` | Rankings → Schools table and Parli NPDL rankings. |
| `20 6 * * *` | Monthly rank baselines and weekly Elo snapshot. |
| `40 6 * * *` | School historical seasons, directory, and tournament-year strip. |
| `50 * * * *` | Warm the public Tabroom invite / tourns / circuits Cache API entries. |
| `0 8 * * MON` | YouTube view-count refresh (needs `YOUTUBE_API_KEY`); purge of old `reuse_check_log` rows; finishing the card search FTS and sort indexes; opening automatic prediction markets. |
| `0 7 * * SUN` | Weekly backup of content tables (videos, cards, history; no user data) to R2 and KV. |
| `30 * * * *` | Moves card full text/markup and caselist doc HTML still in D1 into the `CARD_TEXT` R2 bucket, resuming from `cron/move-text-cursor.json` in that bucket; idles once done and rescans daily. Same work as the admin "Move card text to R2" button, but throttled because it shares D1 with live traffic: 100-card pages, a 3 s pause after each page, a 4-minute budget, and it stops for the hour as soon as D1 says it is overloaded. |
| `20 * * * *` | Hourly pairing invites (`lib/pairing-invites/cron.ts`): for each account with a registered team name, reads published pairings from the tournaments API and invites every participant in a matching pairing. Emails a participant only when an address is available. Live Tabroom reads use the existing Tabroom session (`TABROOM_API_KEY` or Admin → Service logins) when one is set; hosted pairings still run without it. |
| `45 * * * *` | Hourly "Scrape caselists by rank" (`lib/caselist/hourly-ranked-scrape.ts`): the admin Imports card's scrape for the next unsaved ranked teams, current season first, highest rank first, capped at 100 teams per run. Needs an openCaselist login (Admin → Service logins, else `OPENCASELIST_API_KEY` or `CASELIST_USERNAME` + `CASELIST_PASSWORD`) and the `CARD_TEXT` R2 bucket; with either missing it logs and skips. |
| `0 14 * * *` | Daily Sentry issues digest (`lib/sentry/daily-report.ts`): top unresolved issues, LLM summary when OpenRouter is configured, Markdown written to R2 `DB_BACKUPS` under `sentry-reports/` (open at `/api/admin/sentry-reports`), optional email (`SENTRY_REPORT_EMAIL` / `ADMIN_EMAIL`). Needs `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, and `SENTRY_PROJECT`; without them the cron skips. |
| `0 15 1 * *` | Monthly product digest email (`lib/digest/`), only when an admin has turned sending on. |

The Imports card **Cache caselist as CardMirror + index cites**
(`/api/admin/caselist-cmir-index`) and **Sync Aff / Neg / Elim win rates**
(`/api/admin/side-win-rates-sync`) are admin-driven, not crons.

## Per-IP D1 rate limit

`worker/index.ts` rate-limits requests that can query D1 by Cloudflare
`CF-Connecting-IP` (`lib/http/d1-ip-rate-limit.ts`): 150 requests per 10 seconds
and 600 per 60 seconds, shared across API routes and page loads. Over the cap
the Worker answers 429 with `Retry-After` and does not open a D1 session.
Counters use the `D1_IP_BURST_LIMITER` and `D1_IP_SUSTAINED_LIMITER` bindings
in `wrangler.jsonc` and `cloudflare.config.ts` — keep those numbers in step
with the constants in the rate-limit module. D1 overload still answers 503;
that path is not retried.

## Troubleshooting

- **`Failed: error occurred while updating repository submodules` (Workers Builds clone).** A
  gitlink in the tree has no URL in `.gitmodules` (common after a package move that left the
  old path recorded). Run `git ls-files -s | awk '$1==160000'` and compare to `.gitmodules`
  `path =` lines; remove unmapped gitlinks. Local repro: `git submodule update --init` fails
  with `No url found for submodule path '…' in .gitmodules`.
- **`no such table` / `no such column` errors.** The schema did not reach the database. Re-run
  [A fresh database](#a-fresh-database) on an empty database, or apply the missing statements.
- **Sign-in redirects to the wrong domain or fails the origin check.** Set `BETTER_AUTH_URL` to
  your origin and add any other hosts to `BETTER_AUTH_ALLOWED_HOSTS`.
- **Nobody can open `/admin`.** Set `ADMIN_EMAIL` in `wrangler.jsonc` or `ADMIN_EMAILS` on the Worker.
- **Variables vanish after a deploy.** `keep_vars` was removed from `wrangler.jsonc`, or they
  were set on a different environment than the one you deploy.
- **Content-table backups fail with `exceededCpu`.** Keep `limits.cpu_ms` at 120000; that requires
  the Workers Standard usage model.
- **D1 answers `D1 DB is overloaded`.** The Worker already 503s with `Retry-After` and does not
  retry that fault. A single address is also capped at 150 D1-bound requests per 10 seconds
  (and 600 per minute); a 429 with `Retry-After` means that budget is spent.
- **A user's saved item is missing from a list, or opening it says it is damaged.** Its row's
  `data` column can't be parsed. List routes skip such a row; fix or delete the row in D1.
- **Offline mode does not work.** The build skipped `build:sw`; use `bun run build`.
- **`vinext-cloudflare deploy` fails with “no cache adapter is configured”.** Restore
  `kvDataAdapter()` on `vinext()` in `apps/debate-web/vite.config.ts` and the
  `VINEXT_KV_CACHE` binding in `cloudflare.config.ts` / `wrangler.jsonc`.
