# 2026-12-23 — D1 overload on GET /videos/24-25/judge-tournament-skills/cincinnati-princeton-speech-and-debate-tournament

## Verdict

This is a Cloudflare D1 platform limit, not a defect in the video watch-page lookup. No application code was changed.

D1 refused `select "video_id" from "videos" limit ?` with `D1 DB is overloaded. Too many resources consumed within a 10 second window`. `isD1Overloaded` in `packages/platform/debate-webview/src/lib/database/errors.ts` treats that wording as a compute-budget refusal: the database has used its share of work in a 10 second window, and the caller should send fewer statements, not a different query. The same sentence was on 286 D1 error spans for `debate-ai-com` in the 24 hours before this query. Other routes in that window 500'd or 503'd on unrelated statements (`/api/tabroom/pages/invite/upcoming`, `/api/videos/meta`, `/api/topic-starters/by-path`).

## What fired this run

Cron at 2026-12-23 17:01 UTC. Workers Observability Issues (`GET /accounts/{account_id}/workers/observability/issues`, status `active`, and the unfiltered summary) returned **0 active and 0 resolved issues**. There was no grouped issue id, fingerprint, or issue payload. The exception below is from the telemetry query API for the Worker that serves `https://debate-ai.com`.

Over the 24 hours before the query, `debate-ai-com` returned 65 HTTP 500s. The largest groups:

| Route | Status | Count |
| --- | --- | --- |
| `GET /api/doc/documents` | 503 | 15 |
| `GET /api/tabroom/pages/invite/upcoming` | 500 | 11 |
| `GET /api/tabroom/pages/invite/nextweek` | 500 | 11 |
| `GET /api/videos/meta` | 503 | 9 |
| `GET /api/tabroom/pages/invite/nsdaCategories` | 500 | 8 |
| `GET /api/tabroom/rest/tourns` | 500 | 7 |
| `GET /api/tabroom/rest/circuits/active` | 500 | 7 |
| `GET /api/youtube-stats` | 500 | 4 |
| `GET /api/topic-starters/by-path` | 500 | 2 |

The newest user-facing 500 is `GET /videos/24-25/judge-tournament-skills/cincinnati-princeton-speech-and-debate-tournament` at 15:39:09 UTC. One second earlier, `GET /videos/24-25/documentaries-culture/2025-high-school-debate-championship-3-14-2025` 500'd on the same `videos` probe (request `5f5ce37215b400e99653199c07274969`, ray `a6e874edfacc1697`, trace `8c0b438a71ef7c98fb9dd2f8072e70d2`, wall 3908 ms). No later HTTP 500 appeared between 15:39:10 UTC and the 17:01 UTC query.

A sampled earlier 500 in the same 24 hours, `GET /api/tabroom/pages/invite/nextweek` at 06:45:35 UTC (request `96eb7e18303c0e0ace24ec3c34e9101c`, trace `89ea03e572c676e84bd10b14175738fb`), also failed with the D1 overload sentence. `GET /api/topic-starters/by-path` at 08:33:01 UTC (request `39340eba82d44ada74709a77d17c4652`) failed with `D1 operation "PRAGMA table_info(topic_starter_items)" took longer than 2500 ms`.

Caught D1 spans for `ALTER TABLE guest_video_watches ADD COLUMN` (`duplicate column name`) and R2 `The specified key does not exist` on `_next/static/chunks/*.js` also appeared in the same window. Those requests did not produce the newest HTTP 500.

## Production exception

| Field | Value |
| --- | --- |
| Worker (`cloudflare.script_name` and `$metadata.service`) | `debate-ai-com` |
| Script version | `9bf9aad6-a91d-48ec-9bc8-af8a9134b444` |
| Handler | `fetch` |
| Route | `GET /videos/[category]/[event]/[matchup]` |
| URL | `https://debate-ai.com/videos/24-25/judge-tournament-skills/cincinnati-princeton-speech-and-debate-tournament` |
| Outcome | HTTP 500 (`$metadata.error` `500` on the request span) |
| Ray | `a6e875066bcafd7a` |
| Request id | `e2c5b94caf531f6d2ba15ef7a852c5a8` |
| Trace | `af35d3c32cee8e21712b4fbc40389d11` |
| When | 2026-12-23 15:39:06–15:39:09 UTC |
| Fetch span | wall 1696 ms, CPU 124 ms, time to first byte 2798 ms |
| Route span | 1650 ms |
| Colo / region | `EZE` / `SAM` |

Drizzle's wrapper (the driver's own complaint is `error.type` on the `d1_all` spans, not this message):

```
Failed query: select "video_id" from "videos" limit ?
params: 1
```

Both `d1_all` spans for that statement on this trace:

```
D1 DB is overloaded. Too many resources consumed within a 10 second window.
```

They lasted 148 ms (`generateMetadata`, span `dac71915cd778aee`) and 147 ms (render, span `cdab52518d6023df`). The Worker spent 124 ms of CPU. Earlier on the same request, `PRAGMA table_info("videos")` succeeded in 729 ms (`served_by_colo` `MIA`, `sql_duration_ms` 0.2467). The following `SELECT name FROM sqlite_master WHERE type IN ('table', 'index') AND name IN (?, ?)` schema checks were refused in 146–148 ms. The probe did not run as a successful scan that exhausted its own time; D1 answered with the budget sentence.

The sibling documentaries request refused the same probe in 42–43 ms after waiting 3818 ms on an earlier `d1_all` span.

Exception stacks (bundled). Render / `generateMetadata` share the same probe:

```
Error: Failed query: select "video_id" from "videos" limit ?
params: 1
    at ds.queryWithCache (_next/static/context-WgEQMIyS.js:14:18981)
    at async ds.values (_next/static/context-WgEQMIyS.js:14:24284)
    at async ds.all (_next/static/context-WgEQMIyS.js:14:23454)
    at async z (_next/static/video-repository-DGoMQB0l.js:1:4059)
    at async Q (_next/static/video-repository-DGoMQB0l.js:1:9307)
    at async l (_next/static/video-repository-DGoMQB0l.js:1:16527)
    at async da (_next/static/video-repository-DGoMQB0l.js:1:16652)
    at async P (_next/static/video-route-page-C9zuu6Hf.js:2:455)
```

`generateMetadata` copy:

```
Error: Failed query: select "video_id" from "videos" limit ?
params: 1
    at ds.queryWithCache (_next/static/context-WgEQMIyS.js:14:18981)
    at async ds.values (_next/static/context-WgEQMIyS.js:14:24284)
    at async ds.all (_next/static/context-WgEQMIyS.js:14:23454)
    at async z (_next/static/video-repository-DGoMQB0l.js:1:4059)
    at async Q (_next/static/video-repository-DGoMQB0l.js:1:9307)
    at async l (_next/static/video-repository-DGoMQB0l.js:1:16527)
    at async da (_next/static/video-repository-DGoMQB0l.js:1:16652)
    at async ua (_next/static/video-repository-DGoMQB0l.js:1:15695)
    at async M (_next/static/video-route-page-C9zuu6Hf.js:1:2901)
    at async N (_next/static/video-route-page-C9zuu6Hf.js:1:2940)
```

React error #441 is the production Server Components wrapper around that thrown query error. The vinext log line is the same render failure.

## Source map (bundled frame → repository)

The chunk names match the modules, and the span names name the two callers. There is no source map in this trace; the frames below are those chunks plus the current source of the same functions.

| Bundled frame or span | Source |
| --- | --- |
| `GET /videos/[category]/[event]/[matchup]` | `apps/debate-web/app/videos/[category]/[event]/[matchup]/page.tsx` |
| `generateMetadata` span, frames `N` / `M` in `video-route-page-*.js` | `generateMetadata` (line 19) → `videoRouteMetadata` in `apps/debate-web/app/videos/_watch/video-route-page.tsx` (line 78) → `videoForSegments` → `getVideoByRouteSegments` |
| Render frame `P` in `video-route-page-*.js` | `VideoRoutePage` (line 111) → `resolveVideoRoute` |
| `da` / `ua` / `l` in `video-repository-*.js` | `resolveVideoRoute` (line 1275) scans with `getVideoPage` (line 673) |
| `Q` in `video-repository-*.js` | `getVideoPage` calls `isTableSeeded` before the page select |
| `z` in `video-repository-*.js` | `isTableSeeded` in `apps/debate-web/lib/videos/video-repository.ts` (lines 268–285): `db.select({ id: videos.videoId }).from(videos).limit(1)` |
| `ds.queryWithCache` / `ds.all` | Drizzle executing that probe on D1 |
| Earlier `sqlite_master` / `PRAGMA table_info("videos")` spans | `tryGetDb` (lines 234–246) → `ensureTableColumns` and `ensureVideoPageIndexes` → `createMissingSchemaObjects` in `apps/debate-web/lib/database/schema-guard.ts` |

The probe is the existing seed check: one `video_id` is enough to know the `videos` table can serve reads. `params: 1` matches `.limit(1)`. That is not a mistyped SQL string.

`isTableSeeded` rethrows when `isD1Overloaded(error)` is true, instead of treating the failure as "table missing" and falling back to JSON. `getVideoPage` does the same. That is the documented overload policy in `errors.ts`: stop sending more statements and answer busy, rather than retry or fall through. The page runs the lookup twice, once from `generateMetadata` and once from the render. On this trace both copies were refused. The first refusal already happened, so skipping the second probe would not have made this response succeed.

## Why this stays an analysis

`isD1Overloaded` tells callers to stop sending more statements. Both copies of a legal `SELECT` were refused, and other D1 spans in the same 24 hours failed with the same sentence on routes that do not run this `videos` probe (tabroom invite pages, topic-starter schema checks, videos meta). Changing the probe, catching the overload and serving JSON, or wrapping the probe in `withD1Retry` would change how the watch page reports the same platform refusal. It would not make a database that is already over its 10 second budget accept this statement, and it would not explain the other 5xx routes.

`tryGetDb` already swallows schema-check failures (`.catch(() => undefined)`). On this request those schema checks were also overload refusals; the 500 is the later probe throw from `isTableSeeded`.

No `wrangler.jsonc`, binding, package manifest, or dependency was edited.

## Assumption about production configuration

Observability's script name for `https://debate-ai.com` is `debate-ai-com`, which matches `apps/debate-web/wrangler.jsonc` `name`. The deployed Worker binds both `debate_db` → `debate-ai-db` and `debate_db_corpus` → `debate-ai-db-corpus`. `tryGetDb` reads through `getCorpusDBFromContext`. Until `D1_USE_CORPUS` is set, that binding resolves to the app database `debate-ai-db` (`apps/debate-web/lib/database/d1-roles.ts`). This note does not know whether that flag is on in production, and the `d1_all` span names the binding type `D1` without the database name. If the flag is off, this 500 is the app database. If it is on, the refusal is `debate-ai-db-corpus`. Either database returns the same overload sentence.
