# 2026-12-19 — Build smoke `/api/videos/meta` 500 and D1 overload

## Verdict

No application code was changed. The Build gate failed because the remote smoke Worker answered `GET /api/videos/meta` with HTTP 500 and then served `/api/videos` from the JSON fallback. That smoke isolate left no Workers Observability events, so the exception, request id, and stack for the failing smoke request are unknown. Nearby production telemetry on `debate-ai-com` shows D1 refusing work (`D1 DB is overloaded. Too many resources consumed within a 10 second window`) and a dropped D1 connection (`Network connection lost.`). Those are Cloudflare D1 platform faults. Live `https://debate-ai.com/api/videos/meta` and `https://debate-ai.com/api/videos?limit=3` returned HTTP 200 with `backend=sql` after the failed gate.

Workers Observability Issues (`GET /accounts/{account_id}/workers/observability/issues` and the summary endpoint) returned **0 active and 0 resolved issues**. There was no grouped issue id, fingerprint, or issue payload.

## What fired this run

GitHub Actions Build run [50521249337](https://github.com/debate/debate-ai.com/actions/runs/50521249337) on `e5361831168a624530e97fdfab140b316d1a10ff` (merge of #3140) completed `failure` at 18:14:52 UTC. The app build succeeded. Critical deploy tests failed:

| Check | Result |
| --- | --- |
| 1. Homepage loads | HTTP 200 |
| 2. Key APIs return data | `/api/videos/meta` returned HTTP 500 |
| 3. Database / data path | expected D1/sql backend, got `backend=json` |
| 4. Videos page loads | HTTP 200 |
| 5. Developer docs load | HTTP 200 |

The smoke harness starts `wrangler dev --remote` against the newly built bundle (`apps/debate-web/dist/server/wrangler.smoke.json`) and calls `http://127.0.0.1:8787`. Check 2 failed at 18:14:42 UTC, about 63 seconds after the homepage check. Check 3 failed one second later. Deploy, D1 migrate, and archive upload were skipped.

Cloudflare Workers Builds checks `Workers Builds: debate-ai-com` (`5e15f7e6-9721-4346-a5bc-b2deb11bbbcb`) and `Workers Builds: d-ebate-app` (`27314858-14bc-4096-a62e-0ae9366d6d6a`) also failed. The Builds API returned HTTP 403, so those logs were not readable.

Production `debate-ai-com` was not updated by this Build. The live version at query time was `4e6417ac-fc24-40e6-8601-081c2b1dedc2`, deployed 18:11:15 UTC from `599c644c0` (merge of #3141).

## Smoke request: telemetry gap

A telemetry search for `videos/meta` from 18:13 UTC through 18:15 UTC returned only production hosts `https://debate-ai.com/api/videos/meta` and `https://d.ebate.app/api/videos/meta`, all HTTP 200. A search for `Failed to load video metadata` from 12:00 UTC through the query returned no events. No event used `127.0.0.1` or another preview hostname. The smoke 500 therefore has no request id, ray, script version, or stack in Observability.

`GET /api/videos/meta` is `apps/debate-web/app/api/videos/meta/route.ts`. The handler catches any throw and answers `{ error: "Failed to load video metadata" }` with status 500. `getVideoMeta` and `getVideoSuggestions` fall back to JSON when the SQL path fails. `readDebateTopicYears` and `readDebateChampions` in `apps/debate-web/lib/rankings/rankings-catalog-store.ts` read D1 with no JSON fallback; a D1 refusal there rejects the route's `Promise.all` and becomes that 500. `/api/videos` (`apps/debate-web/lib/videos/video-repository.ts`) catches a SQL page-query failure and returns `backend: "json"`, which matches check 3.

That control flow explains how a D1 refusal can produce both smoke failures. It does not identify the smoke request's actual exception, because that request was not recorded.

## Production exception with a stack

The newest `debate-ai-com` HTTP 500 in the two hours before 18:15 UTC is `GET /api/caselist-documents`.

| Field | Value |
| --- | --- |
| Worker (`$metadata.service`) | `debate-ai-com` |
| Script version | `afeb917e-d397-4ea9-bfde-2556b0dba806` |
| Handler | `fetch` |
| Route | `GET /api/caselist-documents` |
| URL | `https://debate-ai.com/api/caselist-documents?school=Liberty+North&team=Ciesiensky+%26+Kitahara&limit=50` |
| Outcome | HTTP 500 |
| Ray | `a6c8063ceecc6bb3` |
| Request id | `17212289b4d0eaba5cef20cef3f6e387` |
| Trace | `7d780e11f9e0c938a7a606318ec4434a` |
| When | 2026-12-19 17:11:04 UTC |
| Fetch span | wall 300 ms, CPU 25 ms |

Trace errors:

```
D1 DB is overloaded. Too many resources consumed within a 10 second window.
500
Failed query: select "id", "path_hash", "caselist_slug", "caselist_label", "school", "team", "side", "file_name", "archive_path", "html", "card_count", "ingested_at", "archive_date" from "caselist_documents" where ("caselist_documents"."school" = ? COLLATE NOCASE and "caselist_documents"."team" = ? COLLATE NOCASE) order by "caselist_documents"."ingested_at" desc limit ?
params: Liberty North,Ciesiensky & Kitahara,50
```

Drizzle's wrapper (the driver's complaint is the trace `error.type`, not this message):

```
Failed query: select "id", "path_hash", … from "caselist_documents" where ("caselist_documents"."school" = ? COLLATE NOCASE and "caselist_documents"."team" = ? COLLATE NOCASE) order by "caselist_documents"."ingested_at" desc limit ?
params: Liberty North,Ciesiensky & Kitahara,50
```

Exception stack (bundled):

```
[vinext] Route handler error:
    at fs.queryWithCache (_next/static/context-DfBC1Bx6.js:14:18984)
    at async fs.values (_next/static/context-DfBC1Bx6.js:14:24290)
    at async fs.all (_next/static/context-DfBC1Bx6.js:14:23457)
    at async Object.c [as handlerFn] (_next/static/route-V-nnKmGt.js:1:1445)
    at async ui (_next/static/static-params-generation-ChXJn22E.js:1:16748)
    at async _next/static/static-params-generation-ChXJn22E.js:1:17466
    at async ta (_next/static/static-params-generation-ChXJn22E.js:1:17388)
    at async n (_next/static/app-route-handler-dispatch-CI6KrohZ.js:1:9526)
    at async dt (_next/static/app-route-handler-dispatch-CI6KrohZ.js:1:5606)
    at async oa (index.js:25:31499)
```

The same request also logged `D1 session: discarding the client's bookmark and retrying without it` from `D1DatabaseSession._sendOrThrow`. In the same second, neighboring profile requests failed with the same overload sentence: `GET /api/follows` 503, `GET /api/rankings/class-years` 503, `GET /api/rankings/school-seasons` 502. A later live request to the same caselist URL returned HTTP 200 with `documents: []`.

## Source map (bundled frame → repository)

There is no source map in this trace. The frames match the current source of the same functions.

| Bundled frame | Source |
| --- | --- |
| `GET /api/caselist-documents` | `apps/debate-web/app/api/caselist-documents/route.ts` |
| `handlerFn` in `route-*.js` | `GET` in that file, school/team branch (lines 60–94): Drizzle `select` from `caselistDocuments` with `COLLATE NOCASE`, `orderBy(desc(ingestedAt))`, `limit(pageSize)` |
| `fs.queryWithCache` / `fs.all` | Drizzle executing that select on D1 |
| `getCorpusDBFromContext` | `apps/debate-web/lib/database/context.ts`, corpus vs app role in `apps/debate-web/lib/database/d1-roles.ts` |

The SQL matches the route. School and team are bound as `Liberty North` and `Ciesiensky & Kitahara`, limit 50. The route has no `try`/`catch` and is not wrapped in `withRouteErrors`, so an unhandled D1 refusal becomes the vinext 500.

## Other production faults in the smoke window

At 18:13:10 UTC, `GET https://debate-ai.com/api/videos?lecturesOnly=1&sort=Recency&facets=1&limit=60&offset=1380` on script version `4e6417ac-fc24-40e6-8601-081c2b1dedc2` logged `Network connection lost.` Request id `8a4c55aa5c0aea33048cf95fe3025416`, ray `a6c861349f1672f2`, trace `379692cf6c49435c875043f763002d4f`, wall 100 ms, CPU 10 ms. `isD1Transient` in `packages/platform/debate-webview/src/lib/database/errors.ts` treats that wording as a dropped D1 connection.

At 18:13:26 UTC, `GET /api/auth/get-session` logged schema-check timeouts: `D1 operation "PRAGMA table_info(session)" took longer than 2500 ms` (and the matching user, passkey, and organization checks), request id `e45b7fa5c394e7102b62d381dcac261f`. At 18:04:17 UTC, `GET /api/doc/documents` request `38952ccf562c3e18b926f041af990197` failed schema checks with the D1 overload sentence and returned 503.

`isD1Overloaded` tells callers to stop sending more statements. Retrying the caselist select, or changing its `COLLATE NOCASE` predicate, would not make a database that is already over its 10 second budget accept the statement. Mapping that route's unhandled throw to 503 would change the status code of the same platform refusal. It would not make D1 accept the work, and it would not explain the unrecorded smoke 500.

## Why this stays an analysis

The smoke 500 cannot be tied to a source-mapped stack. The confirmed production 500 is D1 overload on a legal `caselist_documents` select, next to other routes failing the same way. Live video and caselist endpoints recovered. No `wrangler.jsonc`, binding, package manifest, or dependency was edited.

## Assumption about production configuration

Observability's script name for `https://debate-ai.com` is `debate-ai-com`, which matches `apps/debate-web/wrangler.jsonc` `name`. `getCorpusDBFromContext` reads caselist documents. Until `D1_USE_CORPUS` is set, that binding resolves to the app database `debate-ai-db`. This note does not know whether that flag is on in production. The smoke Worker used `wrangler dev --remote` with the built config after two KV bindings were stripped (`DB_BACKUPS_KV`, `VINEXT_KV_CACHE`). D1 bindings were left in place. If the smoke isolate shared production D1, it would have seen the same overload and timeout faults recorded on `debate-ai-com` at 18:13 UTC. That sharing is an assumption: the smoke requests themselves were not in telemetry.
