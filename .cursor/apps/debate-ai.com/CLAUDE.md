# CLAUDE.md — `apps/debate-ai.com`

The deployed product: Next.js (App Router) built with **vinext** and run on
**Cloudflare Workers**. Full notes in
[`../../architecture/web-app.md`](../../architecture/web-app.md).

## Mount, don't reimplement

Nearly every feature lives in a `packages/debate-*` library; this app routes to
it and wires up auth, data and layout. If you are writing round logic, evidence
scoring or editor behaviour inside `app/`, it is in the wrong package.

## Routes start with their sidebar category

Pages live under the sidebar heading that lists them: `/videos` (round
videos), `/lectures`, `/research` (card search is `/research/cards`),
`/practice` and `/coaching`. The old flat paths (`/cards`, `/drills`, `/coach`,
`/videos/<lecture category>`, …) answer with a 308 from the Worker, and stored
starred/recent tool lists are read back at the new paths. The one table for
both is `packages/research/debate-search-evidence/src/routes/category-paths.ts` — add a row
there when a page moves.

## Things that bite

- **`bun run build` has two stages** — `vinext build` → `build:sw`. A bare
  `vinext build` ships **no service worker**.
- **`app/docs` is the help docs** (`packages/platform/debate-help-docs`), mounted like
  any other package. `AppShell` renders it without the dock or sidebar, and it
  loads its own stylesheet, so links between `/docs` and the app must stay
  full page loads. See
  [`../../architecture/documentation.md`](../../architecture/documentation.md).
- **`keep_vars` in `wrangler.jsonc` is load-bearing.** Without it every
  `wrangler deploy` deletes the plaintext Variables. Don't remove it.
- **`bun run deploy` migrates production first** (`db:migrate:d1`, then build,
  then `vinext deploy --skip-build`). Know what's in `drizzle/` before running
  it.
- **Keep the vinext KV data cache.** This app uses ISR / caching, so
  `vite.config.ts` must keep `vinext({ cache: { data: kvDataAdapter() } })` and
  `cloudflare.config.ts` / `wrangler.jsonc` must bind `VINEXT_KV_CACHE`.
  `vinext-cloudflare deploy` fails closed without that adapter.
- **One Drizzle config**, `drizzle.config.ts`: local SQLite by default, the
  remote D1 over HTTP when `DRIZZLE_TARGET=d1` (`db:push:d1` sets it).
- **Three tsconfigs**: `tsconfig.json`, `tsconfig.typecheck.json` (what
  `bun run typecheck` uses), `tsconfig.sw.json` (the service worker).
- **Read a row's JSON `data` column with `lib/api/saved-rows.ts`**
  (`parseSavedRows` for a list, `parseSavedRowData` for one row), never a bare
  `JSON.parse(row.data)`: one unparseable row must not turn a user's whole
  list into a 500.
- **Never edit an applied migration.** Change the schema, `bun run db:generate`,
  commit the new file.
- `preview` needs the raised heap (`--max-old-space-size=4096`) — the build is
  genuinely that memory-hungry.
- **The Turnstile gate runs first in `worker/index.ts`** (`lib/turnstile`). It
  only ever interrupts a desktop browser's first HTML page view, and it is a
  no-op until `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` are set. Adding a
  path that must answer machines — a webhook, a feed, a health check — outside
  `/api/*` means adding it to the exempt list in
  `lib/turnstile/request-filter.ts`.
- **A shared per-IP D1 rate limit runs next** (`lib/http/d1-ip-rate-limit.ts`):
  150 requests / 10 s and 600 / 60 s per `CF-Connecting-IP`, covering API
  routes and page loads that can query D1. Over the cap the Worker returns
  429 + `Retry-After` before a D1 session opens. Paths that never query D1
  (assets, image optimization, the Stripe webhook, health/robots) stay
  unlimited.
- **An API bot check runs after that** (`lib/http/bot-checker.ts`). Anonymous
  scrapers and named crawlers get 403 on `/api/*`. Named crawlers and
  Cloudflare-verified bots may still `GET` `/api/videos` and `/api/videos/…`
  so `/videos` can fill its grid; scraper user-agents stay blocked.

## This app holds the repo's only Vitest config

`vitest.config.ts` here configures testing for **the entire monorepo** — every
`packages/*` project plus an inline project for this app. That is deliberate:
the repo root is kept free of tool configs. Don't add another config anywhere.

The app's own tests are only picked up from
`lib/**/__tests__/**/*.test.ts(x)`. Routes, `worker/index.ts` and the service
worker have no test coverage at all — verify those with `bun run preview`.

## Shape

`app/` · `components/` (shadcn) · `lib/` · `data/` · `drizzle/` (migrations +
seed) · `worker/index.ts` · `wrangler.jsonc` · `vite.config.ts` `ROOT_ASSETS`
(copies `packages/platform/debate-api-client/debate-openapi.yml` to `/debate-openapi.yml` for `/api`) · `scripts/` (migrate-d1,
seed-videos, deploy-upload) · `lib/cloudflare/upload-secrets.mjs` (`bun run secrets:upload`)

```bash
bun run dev
bun run typecheck
bun run test
bun run build
bun run preview
bun run deploy
```
