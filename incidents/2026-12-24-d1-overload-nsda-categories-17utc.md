# 2026-12-24 17:01 UTC — D1 overload on GET /api/tabroom/pages/invite/nsdaCategories

## Verdict

This is a Cloudflare D1 platform limit, not a defect in the NSDA categories query. No application code was changed.

D1 refused `select nsda.* from nsda_category nsda order by nsda.name` with `D1 DB is overloaded. Too many resources consumed within a 10 second window`. That sentence is a 10-second compute-budget refusal. The same select is legal SQL. Sibling tabroom routes failed in the same second with the same sentence.

The 17:01 UTC pass found no newer HTTP 5xx on `debate-ai-com`. After the 12:23 UTC deploy of script `9ef919fc-0f69-40a6-bfea-9e15eb642ee7`, production returned no 5xx through 17:03 UTC.

## What fired this run

The Cursor automation ran on cron `0 17 * * *` at 2026-12-24 17:01:27 UTC. The trigger carried no Workers Issues payload. Workers Observability Issues (`GET /accounts/{account_id}/workers/observability/issues`, unfiltered and per-service for `debate-ai-com` and `d-ebate-app`) returned **0 active and 0 resolved issues**. There was no grouped issue id, fingerprint, or issue payload. The exception below is from the telemetry query API.

Over the 24 hours before 17:02 UTC, the newest `debate-ai-com` HTTP 500 is still `GET /api/tabroom/pages/invite/nsdaCategories` at 09:47:36 UTC. That request was recorded earlier today in merged PR #3281; `master` later deleted `incidents/` in `0fcbd61f0`. This note is the 17:01 UTC re-check, not a new occurrence.

No HTTP 5xx appeared on `debate-ai-com` or `d-ebate-app` between 12:23 UTC and 17:03 UTC.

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

The `d1_all` span on that trace carries the query text and the overload sentence. Sibling 500s in the same second:

| Route | Request id | Trace |
| --- | --- | --- |
| `GET /api/tabroom/pages/invite/nextweek` | `18b913c3f469cb3f691517d23aae60ec` | `0b96135842e6acc1fea1d560c5b83815` |
| `GET /api/tabroom/pages/invite/upcoming` | `cbc7e29763fc96faf52f922b37d6797b` | `540e68fa9a64305a1a002dd43758a2cf` |
| `GET /api/tabroom/rest/circuits/active` | `345b6ea166bc1570013a57fb85ec0933` | `40ea9571b5727763ea040797541beea3` |
| `GET /api/tabroom/rest/tourns` | `d6ed428edf6016a8ca68d5b873e9b9be` | `4f2913291f4d2dd01418b7e9e2b0c821` |

`GET /api/doc/documents` at 09:47:33 UTC returned 503 on the same overload.

## Source map (bundled frame → repository)

There is no source map on this trace. The frames below are the bundled chunks plus the current source of the same functions.

| Bundled frame or log line | Source |
| --- | --- |
| `GET /api/tabroom/pages/invite/nsdaCategories` | `apps/debate-web/app/api/tabroom/[...path]/route.ts` → `handleTabroomRequest` in `apps/debate-web/lib/tournaments/handler.ts` |
| `[tabroom] unhandled route error` | `done` in `packages/tournaments/debate-tournaments/src/api/express-adapter.ts` |
| `/pages/invite/nsdaCategories` | `getNSDACategories` in `packages/tournaments/debate-tabroom/src/indexcards/api/controllers/pages/invite/inviteController.js` (lines 66–73) |
| `D1DatabaseSession._sendOrThrow` | D1 driver executing `select nsda.* from nsda_category nsda order by nsda.name` |

`getNSDACategories` is a single ordered read of `nsda_category`. The 500 is D1 refusing it because the database was already over its 10 second budget, which is why unrelated tabroom routes failed in the same second.

## Why this stays an analysis

The failing request ran on script `9bf9aad6-a91d-48ec-9bc8-af8a9134b444`, which had been live since 2026-12-22. Current `master` already maps a D1 overload in the tabroom adapter to HTTP 503 with `Retry-After: 5` (`isD1OverloadedError` in `express-adapter.ts`, covered by `packages/tournaments/debate-tournaments/test/express-adapter.test.ts`). That mapping shipped in `c31b24604` and is on the Worker version deployed at 12:23 UTC. Changing the categories `SELECT`, wrapping it in another retry, or returning an empty list would not make a database that is already over its 10 second budget accept the statement.

Later error-level spans on the current script are R2 `GetObject` misses for hashed `/_next/static/` files that are not in this deploy or the build archive. `archivedBuildFileResponse` then `missingBuildFileResponse` answer those with a plain 404. The newest such request, `GET /_next/static/chunks/VMMR8lWK.js` at 15:40:23 UTC (request `20fcd57ca9094dc08bcfa5705894aad7`), returned 404. A live fetch of that URL still returns `Not found: this file is not part of the current deploy.`

A `Network connection lost` log at 10:14:31 UTC on `GET /rank?_rsc=…` (request `66e6da15236c4e2cb4f6810142dcc862`) still completed as RSC 200.

No `wrangler.jsonc`, binding, package manifest, or dependency was edited.

## Assumption about production configuration

Observability's script name for `https://debate-ai.com` is `debate-ai-com`. Deployed bindings include `debate_db` → `debate-ai-db` and `debate_db_corpus` → `debate-ai-db-corpus`. The committed wrangler config does not declare `tabroom_db`. This note assumes production tabroom reads go through `debate_db` unless a dashboard-only `tabroom_db` binding exists. Either database returns the same overload sentence. Direct `curl` of `https://debate-ai.com/` from this environment received a Cloudflare challenge (HTTP 403), so live HTML chunk names were not read.
