---
title: Deploy
description: Deploy the Worker and its resources to your own Cloudflare account
---

# Deploy to your Cloudflare account

## 1. Point the config at your account

Edit `apps/debate-ai.com/wrangler.jsonc`:

| Setting | Change it to |
| --- | --- |
| `name` | Your Worker's name. If you use Cloudflare Workers Builds, it must match that project's name. |
| `vars.ADMIN_EMAIL` | Your admin email. It is hardcoded here and overrides any dashboard value. |
| `d1_databases[].database_id` (top level **and** `env.production`) | The id printed by `wrangler d1 create`. |
| `d1_databases[].database_name` | Only if you name the database something else; then also set `D1_DATABASE_NAME` for `db:migrate:d1` and edit the database name in the `db:seed:*` scripts in `package.json`. |
| `r2_buckets[].bucket_name` | Your bucket name, if different. |

Keep `keep_vars: true`: without it every `wrangler deploy` deletes plaintext variables you set
in the dashboard. Secrets survive either way.

## 2. Create the resources

```bash
cd apps/debate-ai.com
bunx wrangler login
bunx wrangler d1 create debate-ai-db              # copy the database_id into wrangler.jsonc
bunx wrangler r2 bucket create debate-ai-db-backups   # optional: weekly backups
```

The KV namespace and the Durable Object need no manual step: wrangler provisions the KV
namespace on the first deploy, and the `migrations` block (`v1-debate-rooms`) registers
`DebateRoomSignal`.

## 3. Create the schema

Follow [A fresh database](./database.md#a-fresh-database) with `--remote`.

## 4. Set secrets

Secrets go in with `bunx wrangler secret put <NAME>` (add `--env production` if you deploy that
environment). Non-secret settings can be plaintext variables in the dashboard. At minimum set
`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (your origin), and `ADMIN_EMAILS` if you need admins
beyond `vars.ADMIN_EMAIL`. See [Environment variables](./environment-variables.md) for the rest.

`NEXT_PUBLIC_*` variables are read by client code (`process.env.NEXT_PUBLIC_…`), so they must be
present in the environment of the **build**, not only on the Worker.

## 5. Build and deploy

```bash
cd apps/debate-ai.com
bun run build        # vinext build, then the offline service worker (build:sw). Both are needed.
bunx wrangler deploy
```

`bun run deploy` does `db:migrate:d1`, `build` and `vinext deploy --skip-build` in one step.
Use `bun run build`, never `vinext build` alone: skipping `build:sw` ships no service worker and
offline mode silently stops working.

**Production environment.** `wrangler.jsonc` defines `env.production`, which repeats every
binding and is the only place the cron `triggers` are declared. A plain `wrangler deploy` uses the
top-level config and therefore deploys **without** scheduled jobs; deploy with
`--env production`, or copy the `triggers` block to the top level, if you want them.

## 6. Continuous deployment (optional)

`.github/workflows/cloudflare-workers-deploy.yml` builds and deploys every app under `apps/`
that has a wrangler config, on pushes to `master` that touch `apps/**` or `packages/**`. It runs
`bun install`, the full test suite (`bun run test`), `bun run build`, `bun run db:migrate:d1`,
then `bunx wrangler deploy --name <productionWorkerName>`, where the production Worker name
(`debate-ai-com`) is read from the app's `deploy.json` (`apps/debate-web/deploy.json`). A manual
run (**Actions → Build → Run workflow**) only builds and tests unless its **deploy_production**
checkbox (default off) is ticked; pushes to `master` always deploy.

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
