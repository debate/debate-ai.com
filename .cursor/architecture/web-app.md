# The Web App — `apps/debate-ai.com`

The deployed product. Next.js (App Router) built by **vinext** and run on
**Cloudflare Workers**.

## Shape

```
apps/debate-ai.com/
  app/             routes + route handlers
  components/      app-local UI (shadcn; components.json)
  lib/             app libraries — including the D1 read-replication session
                   wrapper and the offline service-worker generator
  drizzle/         migrations (+ drizzle/seed)
  worker/index.ts  the Workers entrypoint
  wrangler.jsonc   bindings, crons, vars
  vitest.config.ts the whole repo's Vitest config (see monorepo.md)
.github/scripts/     migrate-d1, seed-videos, deploy-upload —
                     repo scripts, run from the app's package.json scripts
```

Three TypeScript configs, and they are not interchangeable: `tsconfig.json`,
`tsconfig.typecheck.json` (what `bun run typecheck` uses) and `tsconfig.sw.json`
(the service worker).

## The build has two stages

```bash
bun run build    # vinext build → build:sw
```

1. **`vinext build`** — the app itself, including the help docs at `/docs`
   (`app/docs` mounts `packages/platform/debate-help-docs`, and the Vite config compiles
   its MDX). See [documentation.md](documentation.md).
2. **`build:sw`** — generates the offline service worker
   (`lib/offline-sw/generate.cjs`), bundles it with **webpack**
   (`webpack.config.cjs`), and copies it to `dist/client/service-worker.js`.

A `vinext build` on its own produces an app with **no service worker**. Use
`bun run build`.

### The service worker and build swaps

`lib/offline-sw/service-worker.ts` keys its cache on a digest of `dist/client`,
so every deploy lands in a new cache and drops the previous one. Two rules keep
a page from ever running half of one build and half of another — the failure
that shows up as a 404 on a `/_next/static/chunks/…` file followed by
`ReferenceError: Cannot access '<name>' before initialization` from whatever
component rendered next:

- **Never `skipWaiting()` while a page is open.** A build's chunks are
  content-hashed and only exist while that build is deployed, so activating a
  new worker under a running page deletes the cache its remaining chunks come
  from. The worker waits instead, and the browser activates it once the last
  page from the old build closes.
- **Never read from `caches.match()` (origin-wide).** Every lookup goes through
  `matchInCache`, scoped to this build's cache, so the paths that keep their
  name across builds (`/`, the icons, `site.webmanifest`) can't come back from
  an older one.

`lib/offline-sw/__tests__/service-worker.test.ts` covers both.

A chunk that still goes missing — a tab opened before a deploy with no service
worker, or an edge serving the new HTML a moment before the new assets — is
handled at both ends:

- **The Worker serves it from the build archive.** A Worker version's assets
  layer only holds its own build, so a deploy or a dashboard rollback makes
  every chunk of the build before it disappear. The deploy workflow's
  "Archive build assets" step (`.github/scripts/archive-build-assets.mjs`)
  copies each build's new `/_next/static/` and `/assets/` files into the
  `debate-ai-build-archive` R2 bucket (binding `BUILD_ARCHIVE`, created by the
  step if missing; `_archive/keys.txt` lists what is in it), and
  `archivedBuildFileResponse` in `lib/redirects/missing-build-file.ts` serves
  an asset miss from there as immutable. Old tabs keep working with no reload.
- **Otherwise the Worker answers with a plain-text 404.** Anything under
  `/_next/static/` or `/assets/` that reaches `worker/index.ts` is not in this
  deploy (the assets layer serves the ones that are), so
  `lib/redirects/missing-build-file.ts` returns an uncached `text/plain` 404
  instead of the app's HTML not-found page, which Safari reported as
  `'text/html' is not a valid JavaScript MIME type`.
- **The page reloads itself once.** `lib/chunk-reload/script.ts`, inlined first
  in `<head>` by `app/layout.tsx`, reloads on `vite:preloadError`, a failed
  `/_next/static/` script, or a "failed to import a module" rejection, at most
  once a minute per tab.
- **Error boundaries reload too.** `React.lazy` hands a failed import to the
  nearest boundary, not to `unhandledrejection`, so the head script never sees
  it. `app/global-error.tsx`, `app/error.tsx` and `ChromeErrorBoundary` call
  `@debate-ai/webview/lib/layout/stale-build-recovery` (`isChunkLoadError`,
  `recoverFromChunkLoadError`), which reloads once per 30 s per tab; if the
  guard declines, the boundary shows "Debate AI was just updated" with a
  Reload button instead of the raw error.

`preview` raises the heap (`--max-old-space-size=4096`) and then runs
`wrangler dev` — the build is memory-hungry enough to need it.

## Bindings and crons

| Binding | What it is |
| --- | --- |
| `debate_db` | D1 database `debate-ai-db` |
| `ASSETS` | The client bundle |
| `IMAGES` | Cloudflare Images |

`keep_vars` is set on purpose: **without it, every `wrangler deploy` deletes the
plaintext Variables**. Do not remove it.

A weekly cron (Mondays 08:00 UTC) does YouTube maintenance — scanning the
subscribed channels for new videos *and* refreshing view counts on existing
ones.

## Turnstile first-load gate

`worker/index.ts` calls `handleTurnstileGate` (`apps/debate-ai.com/lib/turnstile/`) before
anything else. A desktop browser's **first** HTML page view is answered with a
Cloudflare Turnstile check; the Worker validates the token server-side against
`siteverify` and sets an HMAC-signed pass cookie (7 days by default), so nobody
is challenged twice.

Never challenged: phones (`Sec-CH-UA-Mobile`, falling back to the user-agent),
search-engine and link-preview crawlers, `/api/*`, `/_next/*`, `/_vinext/*`,
static assets, RSC payload fetches (`RSC: 1`, `?_rsc=`), `robots.txt` /
`sitemap.xml` / manifests / health checks, and every non-`GET` request. A new
machine-facing path outside `/api/*` has to be added to
`lib/turnstile/request-filter.ts`.

The gate is **off until configured and fails open**: with `TURNSTILE_SITE_KEY` /
`TURNSTILE_SECRET_KEY` unset it returns `null` for every request, which is what
keeps local dev, previews and CI unchallenged. `TURNSTILE_ENABLED=false` turns
it off with the keys still in place. Full write-up:
[debate-help-docs → Internals → Turnstile first-load gate](../../packages/platform/debate-help-docs/content/docs/internals/turnstile-bot-gate.mdx).

## Per-IP D1 rate limit

After Turnstile, `worker/index.ts` applies a shared per-IP budget
(`lib/http/d1-ip-rate-limit.ts`) to requests that can query D1: API routes and
page loads share one allowance. The cap is **150 requests / 10 seconds** and
**600 requests / 60 seconds** per Cloudflare connecting IP. Over the cap the
Worker answers **429** with `Retry-After` and never opens a D1 session.

The key is `CF-Connecting-IP` on the pristine inbound request. Spoofable
headers such as `X-Forwarded-For` are ignored. Counters live in the
`D1_IP_BURST_LIMITER` / `D1_IP_SUSTAINED_LIMITER` bindings
(`wrangler.jsonc` and `cloudflare.config.ts`); they are not stored in D1.
A limiter outage fails open. D1 overload itself still answers 503 and is not
retried.

Left unlimited: static assets and redirects that return before the app
handler, `/_vinext/image`, `/api/stripe/webhook`, health checks, robots /
sitemap / manifests, cron `scheduled()` work, and requests with no
`CF-Connecting-IP`.

## API bot check

After the rate limit, `worker/index.ts` calls `enforceBotCheck`
(`lib/http/bot-checker.ts`). An anonymous request that looks like a scraper
or a named crawler is answered **403** on `/api/*` before a D1 session opens.
Signed-in callers pass through. SQL dump paths need a session even from a
browser.

Named crawlers and Cloudflare-verified bots may still `GET` the public video
library (`/api/videos` and `/api/videos/…`). `/videos` fills its grid from
those reads, and the deploy smoke browses as Googlebot to get past Turnstile.
Scraper user-agents stay blocked on that library, and crawlers stay blocked
on every other anonymous `/api/` read.

## Database

Drizzle + D1, with **one config**, `drizzle.config.ts`: a local SQLite/libSQL
file by default, or the remote D1 over HTTP when `DRIZZLE_TARGET=d1` (which
`db:push:d1` sets).

```bash
bun run db:generate        # after editing the schema
bun run db:push
bun run db:push:d1
bun run db:migrate:d1      # .github/scripts/migrate-d1.ts — runs first in `deploy`
bun run db:studio
bun run db:seed:videos
bun run db:seed:videos:d1  # emits SQL, then wrangler d1 execute --remote
```

**Never edit an applied migration.** Change the schema, regenerate, commit the
new file in `drizzle/`.

Note `deploy` runs `db:migrate:d1` **before** building — a deploy migrates
production. Know what is in the migration directory before you run it.

## Deploy

```bash
bun run deploy            # db:migrate:d1 → build → @vinext/cloudflare deploy --skip-build
bun run deploy:prebuilt   # cf deploy --prebuilt (Workers Builds / post-build)
bun run deploy:staging    # same, --env staging
bun run preview           # local wrangler dev against the real build
```

After `vinext build`, Deploy must use `cf deploy --prebuilt` (not bare
`wrangler deploy`): Vite plugin v2 writes `.cloudflare/output` and Wrangler
4.17x+ refuses. Workers Builds **Deploy command** should be
`bun run deploy:prebuilt`.

ISR / data cache uses `kvDataAdapter()` (`VINEXT_KV_CACHE`). `vinext-cloudflare
deploy` fails if that adapter is missing.

The GitHub deploy path is `.github/workflows/cloudflare-workers-deploy.yml`, on
every push to `master` that touches `apps/**`. It installs, runs critical smoke,
builds, applies D1 migrations and then runs `deploy-prebuilt.mjs` (`cf deploy
--prebuilt`, renaming to `debate-ai-com` from `deploy.json`) — the migration
step mirrors the `deploy` script's, so the two paths cannot leave production on
a different schema from each other. **A change to that workflow that drops the
migration step silently reintroduces the drift `.github/scripts/migrate-d1.ts`
exists to prevent:** the Worker ships, nothing goes red, and every route
touching a new column starts answering 500 `no such column`.

The test step only blocks the deploy when the repository variable
`REQUIRE_TESTS_TO_DEPLOY` is `true` (or a manual run ticks `require_tests`).
It is off by default because the suite has known failures; with it off a
failing run is a warning in the job summary, not a red deploy.

`bun run secrets:upload` (`apps/debate-web/lib/cloudflare/upload-secrets.mjs`)
bulk-uploads `.dev.vars` to staging `d-ebate-app` and production
`debate-ai-com`. Secrets are never committed.

## Testing against Workers

Tests run under Node. **Passing tests do not prove the code runs on a Worker.**
The app's own test project only covers `lib/**/__tests__` — routes and the
worker entrypoint are not covered by anything. Exercise those with
`bun run preview` before shipping. The service worker's install/activate/fetch
handlers do have unit coverage (`lib/offline-sw/__tests__`), against a fake
`ServiceWorkerGlobalScope`; that is not the same as running in a browser.
