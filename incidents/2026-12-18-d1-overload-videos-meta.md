# 2026-12-18 — D1 overload on GET /api/videos/meta

## Verdict

This is a Cloudflare D1 platform limit, not a defect in the video-metadata handler or in the rankings catalog SQL. No application code was changed.

D1 refused the statements with `D1 DB is overloaded. Too many resources consumed within a 10 second window`. `isD1Overloaded` in `packages/platform/debate-webview/src/lib/database/errors.ts` treats that wording as a compute-budget refusal: the database has used its share of work in a 10 second window, and the caller should send fewer statements, not a different query. The same refusal hit unrelated routes in the same windows (a round-room websocket at 03:16 UTC, and `GET /api/live-rounds` plus a Tabroom tournament read at 06:33 UTC).

## What fired this run

GitHub Actions run [50240420438](https://github.com/debate/debate-ai.com/actions/runs/50240420438) (Build, `cloudflare-workers-deploy.yml`) on `a15632765b26249f2d8127bed59ef2571e4cb815`, conclusion `failure`. The app build succeeded. The job died in **Critical deploy tests (5)** (`bash .github/scripts/run-deploy-smoke.sh` → `.github/scripts/deploy-smoke.mjs`) against `wrangler dev --remote` at `http://127.0.0.1:8787`. Apply D1 migrations, archive, brand upload, and `wrangler deploy` were skipped, so this commit did not ship.

That commit only adds two gitlinks (`packages/debate-rankings-sync-data`, `packages/debate-tournaments-tabroom`). It does not change the video or rankings query code.

The smoke gate reported:

- `2. Key APIs return data: /api/videos/meta returned HTTP 500`
- `3. Database / data path: expected D1/sql backend, got backend=json (SMOKE_REQUIRE_SQL=true)`

Homepage, `/videos`, and developer docs returned HTTP 200. `/api/videos?limit=3` returned HTTP 200 with at least one row; the later `/api/videos?limit=5` check is what reported `backend=json`.

Workers Observability Issues (`GET /accounts/{account_id}/workers/observability/issues`, and the unfiltered summary) returned **0 active and 0 resolved issues**. There was no grouped issue id, fingerprint, or issue payload. The exception below is from the telemetry query API for the Worker that serves `https://debate-ai.com`.

## Production exception

| Field | Value |
| --- | --- |
| Worker (`$workers.scriptName` / `$metadata.service`) | `debate-ai-com` |
| Script version | `26d0f7b7-2cca-49cb-99ef-52341af799e4` (already in production; this commit did not deploy) |
| Route | `GET /api/videos/meta` |
| URL | `https://debate-ai.com/api/videos/meta` |
| Outcome | HTTP 500 (request span `error.type` `500`, wall time 55 ms, CPU 21 ms) |
| requestId | `da478da58afb7785e2e06b6c14e06a16` |
| Ray | `a6bb030eaac86387` |
| Trace | `75d8bc26a0a3cc293c5af7edf2fa47d7` |
| When | 2026-12-18 03:16:59 UTC |

`console.error("Failed to load video metadata", error)` in the route stores the stack only. The D1 sentence is on the `d1_all` spans for this same request, in `source.error.type`:

```
D1 DB is overloaded. Too many resources consumed within a 10 second window.
```

Those spans name the statements:

- `SELECT year, payload FROM debate_topic_years WHERE source = ? ORDER BY year DESC` — error span, then a second span 49 ms later with no error (the bookmark replay)
- `SELECT year, payload FROM debate_champions ORDER BY year DESC` — error span, no successful replay in the trace

The route's `Promise.all` rejected on the champions read (`Promise.all` index 3). The topics read is index 2.

Console stack (bundled), same requestId:

```
Failed to load video metadata
    at fs.queryWithCache (_next/static/context-ni0sbLpP.js:14:18984)
    at async fs.all (_next/static/context-ni0sbLpP.js:14:23346)
    at async d (_next/static/rankings-catalog-store-Brvga3JS.js:52:2062)
    at async Promise.all (index 3)
    at async Object.s [as handlerFn] (_next/static/route-BXABYDCW.js:1:733)
    at async ui (_next/static/static-params-generation-Bv5gORs-.js:1:16748)
    at async _next/static/static-params-generation-Bv5gORs-.js:1:17466
    at async ta (_next/static/static-params-generation-Bv5gORs-.js:1:17388)
    at async n (_next/static/app-route-handler-dispatch-BjYETMAl.js:1:9526)
    at async dt (_next/static/app-route-handler-dispatch-BjYETMAl.js:1:5606)
```

A warning on the same request, from the topics read (`Promise.all` index 2), is `dropClientBookmark` seeing the first D1 failure:

```
D1 session: discarding the client's bookmark and retrying without it:
    at D1DatabaseSession._sendOrThrow (cloudflare-internal:d1-api:191:19)
    at async cloudflare-internal:d1-api:470:19
    at async index.js:21:23326
    at async _next/static/context-ni0sbLpP.js:14:106533
    at async i (_next/static/context-ni0sbLpP.js:14:106243)
    at async fs.queryWithCache (_next/static/context-ni0sbLpP.js:14:18959)
    at async fs.all (_next/static/context-ni0sbLpP.js:14:23346)
    at async c (_next/static/rankings-catalog-store-Brvga3JS.js:52:1129)
    at async Promise.all (index 2)
    at async Object.s [as handlerFn] (_next/static/route-BXABYDCW.js:1:733)
```

Other `/api/videos/meta` 500s in the hours before this one follow the same shape: either those two `SELECT`s, or the rankings schema check (`SELECT name FROM sqlite_master …`) inside `ensureTables`. A sibling request `8b06ebac3ae371718efee4cdf73d0eff` (ray `a6bb030f9b636387`, same second) failed in the schema check. Its console line is also stack-only; the `d1_all` error type on the champions and topics statements above is the explicit D1 text.

## Source map (bundled frame → repository)

| Bundled frame or log prefix | Source |
| --- | --- |
| `Failed to load video metadata` | `apps/debate-web/app/api/videos/meta/route.ts` (`GET`, the `catch` that always answers HTTP 500) |
| `route-BXABYDCW.js` `handlerFn` | That same `GET`. `Promise.all` index 0 is `getVideoMeta`, 1 is `getVideoSuggestions`, 2 is `readDebateTopicYears`, 3 is `readDebateChampions`. |
| `rankings-catalog-store-*.js` column ~1129, `Promise.all` index 2 | `readDebateTopicYears` in `apps/debate-web/lib/rankings/rankings-catalog-store.ts` (`SELECT year, payload FROM debate_topic_years`) |
| `rankings-catalog-store-*.js` column ~2062, `Promise.all` index 3 | `readDebateChampions` in the same file (`SELECT year, payload FROM debate_champions`) |
| `schema-guard-*.js` above `rankings-catalog-store` | `ensureTables` → `ensureSchemaOnce` / `createMissingSchemaObjects` in `apps/debate-web/lib/database/schema-guard.ts` |
| `context-*.js` `queryWithCache` / `all` | Drizzle executing the D1 statement |
| `D1 session: discarding the client's bookmark…` | `dropClientBookmark` in `apps/debate-web/lib/database/d1-session.ts` |
| `backend=json` on `/api/videos` | `apps/debate-web/lib/videos/video-repository.ts` (`getVideoMeta` / the list query). A thrown SQL statement is caught and the compact JSON fixture is served instead. |

The rankings readers have no JSON fallback (the file says so). `getVideoMeta` does. One overloaded rankings `SELECT` therefore fails the whole `Promise.all` and the route returns 500, while `/api/videos` can still answer `backend=json`. That split is what the smoke gate reported. It is the overload showing up through two different catch policies, not two bugs.

`dropClientBookmark` replays any failed read on a GET that resumed a client bookmark, including overload. The topics statement's second span succeeded. The champions statement did not, and that rejection is the 500. Retrying an overload sends more work into a database that is already asking for less. Removing the replay would not have made the first champions read succeed: its `d1_all` span was already refused for the 10 second budget.

## Deploy smoke in the same minute

From 06:32:40 to 06:33:25 UTC, while the smoke gate was running:

- `GET /api/live-rounds` logged `[api] GET /api/live-rounds busy` ending in the same `D1 DB is overloaded` sentence (request `a51a2a76120e48bbc06688a2316b24e0`, 06:33:10 UTC). The `d1_all` span's `error.type` is that sentence.
- A `select "id" from "tourn" where "id" = ? and "end" > ?` span failed the same way (06:33:06 UTC, duration 3909 ms).
- `GET /api/settings` logged four `Could not ensure …` lines, each a `D1TimeoutError`: schema check and `PRAGMA table_info` took longer than 2500 ms (request `d46e8529153d5cf6ef4bb36961ecb753`, 06:32:51 UTC). Two `sqlite_master` `d1_all` spans in that window lasted 2499 ms, the schema-check budget in `SCHEMA_QUERY_OPTIONS`.

No `Failed to load video metadata` line was stored for any service in that window. `wrangler dev --remote` did not leave that console line on `debate-ai-com`. The puppeteer assertions are the evidence for the preview responses. They match the production failure mode above, and production D1 was refusing other statements in the same minute.

## Assumption about production configuration

Rankings reads use `getCorpusDBFromContext()` (`apps/debate-web/lib/database/context.ts`). That binding is `debate_db_corpus` (`debate-ai-db-corpus`) only when the Worker var `D1_USE_CORPUS` is set; otherwise it is `debate_db` (`debate-ai-db`). The `d1_all` span does not name the binding, and this note does not read the live Worker var. Either database returns the same overload sentence. The remote smoke is assumed to use those wrangler D1 bindings, because the gate started `wrangler dev --remote` after Cloudflare auth succeeded and then required `backend=sql`.

## Why this stays an analysis

The statements that failed are bounded `SELECT`s of seeded catalog rows and a `sqlite_master` name lookup. They are legal when D1 is accepting work. Changing them, or turning the route's 500 into a 503, would not make the champions read succeed while D1 is refusing the budget. `withD1Retry` already skips overload retries once a timeout has fired, and the video list already falls back to JSON. The deploy stayed blocked, which is what the smoke gate is for when remote D1 is not serving SQL.
