# 2026-12-24 — D1 overload on GET /api/tabroom/pages/invite/nsdaCategories

## Verdict

This is a Cloudflare D1 platform limit, not a defect in the NSDA categories handler. No application code was changed.

D1 refused the categories `SELECT` with `D1 DB is overloaded. Too many resources consumed within a 10 second window`. `isD1Overloaded` in `packages/platform/debate-webview/src/lib/database/errors.ts` treats that wording as a compute-budget refusal: the database has used its share of work in a 10 second window, and the caller should send fewer statements, not a different query. The same sentence was on the sibling tabroom 500s in the same second, and on `GET /api/doc/documents` 503s a few seconds earlier.

The GitHub **Build** run that fired this investigation (`51560519178` on `66fb508eb`) failed for a separate reason: vinext could not resolve `../school-rank/...` from `packages/platform/debate-icons/schools.ts` after `debate-icons` moved to `packages/platform`. Current `master` (`42659ae80`) already rewrites those imports to `../../rankings/school-rank/...` and has `packages/platform/debate-icons/test/schools-imports.test.ts`. **Tests** `51560855718` and **Build** `51560855795` both succeeded on `42659ae80`. That earlier build break is not the production 500.

## What fired this run

GitHub `workflow_run` completed with conclusion `failure` for **Build** on `66fb508eb` (merge of #3280). Workers Observability Issues (`GET /accounts/{account_id}/workers/observability/issues`, and the unfiltered summary plus per-service summaries for `debate-ai-com` and `d-ebate-app`) returned **0 active and 0 resolved issues**. There was no grouped issue id, fingerprint, or issue payload. The exception below is from the telemetry query API for the Worker that serves `https://debate-ai.com`.

Over the 6 hours before the query, `debate-ai-com` returned these HTTP 5xx counts:

| Route | Status | Count |
| --- | --- | --- |
| `GET /api/doc/documents` | 503 | 2 |
| `GET /api/tabroom/pages/invite/nsdaCategories` | 500 | 1 |
| `GET /api/tabroom/pages/invite/nextweek` | 500 | 1 |
| `GET /api/tabroom/pages/invite/upcoming` | 500 | 1 |
| `GET /api/tabroom/rest/circuits/active` | 500 | 1 |
| `GET /api/tabroom/rest/tourns` | 500 | 1 |
| `GET /api/notifications` | 503 | 1 |
| `GET /source/s` | 503 | 1 |
| `GET /source/www` | 503 | 1 |
| `GET /ldb26/apple-valley/finals/harker-lc-horace-greeley-sg` | 500 | 1 |

The newest user-facing 500 in that window is `GET /api/tabroom/pages/invite/nsdaCategories` at 09:47:36 UTC. The other tabroom 500s landed in the same second. `GET /api/doc/documents` at 09:47:33 UTC logged the overload sentence on the documents list query. `GET /api/doc/documents` at 09:47:24 UTC logged `D1 operation "PRAGMA table_info(documents)" took longer than 2500 ms`.

The 500 ran on script version `9bf9aad6-a91d-48ec-9bc8-af8a9134b444`, which had been live since 2026-12-22. After **Build** `51560855795` succeeded on `42659ae80`, `debate-ai-com` received a new deployment at 10:15 UTC (`3171cbce-9411-47f3-9ce1-d0b468f39fee`). No HTTP 5xx appeared on `debate-ai-com` in the 30 minutes after that query window closed.

## Production exception

| Field | Value |
| --- | --- |
| Worker (`cloudflare.script_name` and `$metadata.service`) | `debate-ai-com` |
| Script version | `9bf9aad6-a91d-48ec-9bc8-af8a9134b444` |
| Handler | `fetch` |
| Route | `GET /api/tabroom/pages/invite/nsdaCategories` |
| URL | `https://debate-ai.com/api/tabroom/pages/invite/nsdaCategories` |
| Outcome | HTTP 500 |
| Ray | `a6eeaf6e2dfe8f40` |
| Request id | `68087698f6028f0e38f8d9eda1ce3fef` |
| Trace | `cdf6154a3a3df07655f07569d0a83966` |
| When | 2026-12-24 09:47:36 UTC |
| Fetch span | wall 304 ms, CPU 203 ms |
| Trace duration | 2760 ms |
| Colo | `FRA` |
| Trace errors | `D1 DB is overloaded. Too many resources consumed within a 10 second window.` and `500` |

The Worker log for the same requestId, after D1 discarded a session bookmark and retried:

```
[tabroom] unhandled route error
    at D1DatabaseSession._sendOrThrow (cloudflare-internal:d1-api:191:19)
    at async cloudflare-internal:d1-api:470:19
    at async index.js:21:23326
    at async _next/static/context-WgEQMIyS.js:14:110906
    at async Ts.executeQuery (_next/static/handler-BnnP1UYo.js:8:38739)
    at async _next/static/session-DydNoee8.js:40:107229
    at async Ci.provideConnection (_next/static/handler-BnnP1UYo.js:1:29707)
    at async e.executeQuery (_next/static/session-DydNoee8.js:40:107191)
    at async _next/static/handler-BnnP1UYo.js:584:1556
```

The trace summary, not the bundled stack, carries the D1 sentence. Sibling traces in the same second have the same two errors:

| Route | Request id | Trace | Duration |
| --- | --- | --- | --- |
| `GET /api/tabroom/pages/invite/upcoming` | `cbc7e29763fc96faf52f922b37d6797b` | `540e68fa9a64305a1a002dd43758a2cf` | 39 ms |
| `GET /api/tabroom/pages/invite/nextweek` | `18b913c3f469cb3f691517d23aae60ec` | `0b96135842e6acc1fea1d560c5b83815` | 38 ms |
| `GET /api/tabroom/rest/circuits/active` | `345b6ea166bc1570013a57fb85ec0933` | `40ea9571b5727763ea040797541beea3` | 39 ms |
| `GET /api/tabroom/rest/tourns` | `d6ed428edf6016a8ca68d5b873e9b9be` | `4f2913291f4d2dd01418b7e9e2b0c821` | 9604 ms |
| `GET /api/doc/documents` | `ed3927f006bb83b784ddbb527c1f088a` | `87a8ddfb7dd9776cc544ae71326f74ee` | 3613 ms, HTTP 503 |

## Source map (bundled frame → repository)

There is no source map on this trace. The frames below are the bundled chunks plus the current source of the same functions.

| Bundled frame or log line | Source |
| --- | --- |
| `GET /api/tabroom/pages/invite/nsdaCategories` | `apps/debate-web/app/api/tabroom/[...path]/route.ts` → `handleTabroomRequest` in `apps/debate-web/lib/tournaments/handler.ts` |
| `[tabroom] unhandled route error` | `done` in `packages/tournaments/debate-tournaments/src/api/express-adapter.ts` (lines 194–197): any thrown handler error becomes HTTP 500 |
| `/pages/invite/nsdaCategories` | `pagesRouter.ts` → `getNSDACategories` in `packages/tournaments/debate-tabroom/src/indexcards/api/controllers/pages/invite/inviteController.js` (lines 66–73) |
| `D1DatabaseSession._sendOrThrow` | D1 driver executing `select nsda.* from nsda_category nsda order by nsda.name` |

`getNSDACategories` is a single ordered read of `nsda_category`. That statement is legal. The 500 is D1 refusing it because the database was already over its 10 second budget, which is why unrelated routes failed in the same second.

The express adapter always answers 500 for an unhandled tabroom error. `GET /api/doc/documents` already maps the same overload to 503 (`busy`). Changing tabroom's status code would not make D1 accept the statement.

## Why this stays an analysis

`isD1Overloaded` tells callers to stop sending more statements. This request's categories query was refused, and other D1 work in the same second failed with the same sentence on routes that do not read `nsda_category`. Catching the overload and returning an empty list, wrapping the query in `withD1Retry`, or rewriting the `SELECT` would change how tabroom reports the same platform refusal. It would not make a database that is already over its 10 second budget accept this statement, and it would not explain the other 5xx routes.

No `wrangler.jsonc`, binding, package manifest, or dependency was edited.

## Assumption about production configuration

Observability's script name for `https://debate-ai.com` is `debate-ai-com`, which matches `apps/debate-web/wrangler.jsonc` `name`. `getTabroomD1` uses `tabroom_db` when that binding exists, otherwise `debate_db`. The committed wrangler config binds `debate_db` and `debate_db_corpus`; it does not declare `tabroom_db`. This note assumes production tabroom reads go through `debate_db` (`debate-ai-db`) unless a dashboard-only `tabroom_db` binding exists. Either database returns the same overload sentence. Workers Builds logs for `d-ebate-app` were not readable (HTTP 403, missing workers-ci scope).
