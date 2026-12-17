# 2026-12-17 — D1 overload blocked the production deploy

## Verdict

This is a Cloudflare D1 platform limit, not a defect in the migration runner or in the page that returned 500. No application code was changed.

D1 refused statements with `D1 DB is overloaded. Too many resources consumed within a 10 second window` (API code 7429). `isD1Overloaded` in `packages/debate-webview/src/lib/database/errors.ts` treats that wording as a compute-budget refusal: the database has used its share of work in a 10 second window, and the caller should send fewer statements, not a different query. The same refusal hit a one-row tracking read during deploy and unrelated production routes in the same afternoon.

## What fired this run

GitHub Actions run [50070645585](https://github.com/debate/debate-ai.com/actions/runs/50070645585) (Build, `cloudflare-workers-deploy.yml`) on `2d193c2066e40d39bfb739e5ad160593b7b22722`, conclusion `failure`. The build and the five critical deploy tests passed. The job died in **Apply D1 migrations** (`bun run db:migrate:d1` → `.github/scripts/migrate-d1.ts`) at 2026-12-17 14:06:35 UTC. Archive, brand upload, and `wrangler deploy` were skipped, so this commit did not ship.

Workers Observability Issues (`GET /accounts/{account_id}/workers/observability/issues`, status `active`) returned **0 issues**. There was no grouped issue id, fingerprint, or issue payload. The production exception below is from the telemetry query API for the Worker that serves `https://debate-ai.com`.

## Deploy failure

| Field | Value |
| --- | --- |
| Step | Apply D1 migrations |
| Database | `debate-ai-db` (first of `debate-ai-db`, `debate-ai-db-corpus`) |
| Call | `SELECT name FROM _d1_applied_migrations` after `CREATE TABLE IF NOT EXISTS` had already returned success |
| Source | `readApplied` in `.github/scripts/migrate-d1.ts` |
| Exception | `D1 DB is overloaded. Too many resources consumed within a 10 second window. [code: 7429]` |
| Wrangler kind | `APIError` on `POST /accounts/…/d1/database/fedaf7ca-66e8-4f8c-9650-53ef56aa5979/query` |

That statement only lists migration names the runner has already recorded. It is not a pattern, a join, or a scan of card text. A SQL change in a product query would not make this read legal while D1 is refusing the budget.

The runner exits on the first non-benign error (`failWrangler`) so a deploy cannot ship a build whose schema never landed. Overload is not in the benign-alter matcher. Retrying it would send more statements into a database that is already asking for fewer, which is the opposite of `isD1Overloaded`.

## Production exception

| Field | Value |
| --- | --- |
| Worker (`$workers.scriptName` / `$metadata.service`) | `debate-ai-com` |
| Script version | `b9af2529-297f-4ad6-bf9b-fec31412adc2` (the version already in production; this commit did not deploy) |
| Route | `GET /source/[slug]` |
| URL | `https://debate-ai.com/source/cisac` |
| Outcome | HTTP 500 |
| Ray / request id | `a6b667586f6e5001` |
| Trace | `381093ae659a40aba0d7180480aaff0b` |
| When | 2026-12-17, about 13:51 UTC (root span start `1797515498339`, duration 10046 ms) |

The request span's error list, in order:

```
D1 DB is overloaded. Too many resources consumed within a 10 second window.
Failed query: select … from "debate_cards" where (source_url LIKE ? or cite LIKE ? or fullcite LIKE ?) order by duplicate_count desc, id desc limit ?
params: %cisac%,%cisac%,%cisac%,40
500
Minified React error #441
```

The D1 span for that select lasted about 8352 ms and then returned the overload sentence. `generateMetadata /source/[slug]/page` and `render route (app) /source/[slug]` are the spans that failed. React error [#441](https://react.dev/errors/441) is the production wrapper: "An error occurred in the Server Components render. The specific message is omitted in production builds." It is the render failing because `loadSourceBrowsePage` threw, not a separate client bug.

Other routes in the same hour failed with the same D1 sentence and no shared SQL: `GET /api/caselist-team/file` (503), `GET /api/live-rounds` (503), `GET /api/topic-starters/all` (503), plus video pages whose `PRAGMA table_info("videos")` and `select count(*) from "videos"` were refused. Over the two hours ending about 14:07 UTC, telemetry grouped about **124** `debate-ai-com d1_all ERROR` lines whose error text was the overload sentence, against **15** `GET 500` lines and **35** `GET 503` lines. Console lines for `homepage: latest outlines failed`, `homepage: latest videos query failed`, and `Failed to load video metadata` cite a single bundled frame, `_next/static/schema-guard-C4QxADcE.js:1:472`, which is the schema-check path timing out or throwing while D1 is slow — the same budget, not a new exception type.

`duplicate column name: country: SQLITE_ERROR` (four `d1_run` spans on `ALTER TABLE "guest_video_watches" ADD COLUMN "country"`) is the expected, caught case in `ensureGuestWatchTable`. `BENIGN_ALTER_ERROR` swallows it. Those spans are not the 500.

## Source map (bundled frame → repository)

| Bundled frame or log | Source |
| --- | --- |
| `Could not read _d1_applied_migrations` | `.github/scripts/migrate-d1.ts` `readApplied` |
| `GET /source/[slug]`, `generateMetadata /source/[slug]/page` | `apps/debate-web/app/source/[slug]/page.tsx` (`generateMetadata` and `SourceBrowsePage` both call `loadSourceBrowsePage`) |
| `select … from "debate_cards" where … LIKE` | `loadSourceBrowsePage` in `apps/debate-web/lib/search/source-browse.ts` (`db.select().from(debateCards).where(where).orderBy(…).limit(40)` for an outlet slug) |
| `_next/static/schema-guard-*.js` | `apps/debate-web/lib/database/schema-guard.ts` (`createMissingSchemaObjects` / `ensureSchemaOnce`, 2500 ms query budget) |
| `PRAGMA table_info("videos")` / `PRAGMA table_info(topic_starter_items)` | `ensureTableColumns` in `apps/debate-web/lib/database/ensure-columns.ts`, used by `tryGetDb` in `apps/debate-web/lib/videos/video-repository.ts` and `ensureTopicStarterColumns` in `apps/debate-web/lib/topic-starters/changes.ts` |
| `select count(*) from "videos" limit ?` | `isTableSeeded` in `apps/debate-web/lib/videos/video-repository.ts` |
| `homepage: latest outlines failed` | `apps/debate-web/app/api/homepage/latest-outlines/route.ts` (caught; responds `[]`) |
| `Failed to load video metadata` | `apps/debate-web/app/api/videos/meta/route.ts` (caught; HTTP 500) |
| React #441 | Production Server Components render wrapper around the thrown D1 error |

`schema-guard` already memoizes a failed check for 30–60 seconds so an overloaded database is not hit once per request per isolate. `withD1Retry` will retry an overload a few times inside the 4 second deadline. Those retries were already in place on the requests that still 500'd. They did not create the 7429 on the migration's tracking read, which runs in GitHub Actions through Wrangler, outside that helper.

## Why this stays an analysis

The migration failed before any new Worker version was uploaded. The script version still serving traffic is the previous one. Narrowing the `/source/cisac` select would not have let `SELECT name FROM _d1_applied_migrations` succeed at 14:06 UTC, and it would not explain `/api/live-rounds` and `/api/topic-starters/all` failing with the same sentence. Mapping the source-page 500 to 503 would change the status the browser sees after D1 has already refused; it would not make the cards load.

No `wrangler.jsonc`, binding, package version, or secret was edited.

## Assumption about production configuration

Observability's script name for `https://debate-ai.com` is `debate-ai-com`. `apps/debate-web/wrangler.jsonc` `name` and `apps/debate-web/deploy.json` `productionWorkerName` are both `debate-ai-com`. This note assumes that is the Worker that returned the 500, and that the D1 the migration script calls `debate-ai-db` is the database that returned code 7429.

`/source/[slug]` reads through `getCorpusDBFromContext`. Until `D1_USE_CORPUS` is set, that still uses the app binding `debate_db` (`apps/debate-web/lib/database/d1-roles.ts`). This note does not know whether that flag is on in production. If it is off, the 500 and the migration refusal are the same database. If it is on, `/source/cisac` hit `debate-ai-db-corpus` while the deploy failed on `debate-ai-db`, and both databases were over budget in the same hour. Either way the recorded error text is the platform budget, not a mistyped statement.
