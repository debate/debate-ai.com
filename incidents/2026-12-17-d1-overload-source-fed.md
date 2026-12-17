# 2026-12-17 — D1 overload on GET /source/fed

## Verdict

This is a Cloudflare D1 platform limit, not a defect in the source-browse query. No application code was changed.

D1 rejected `select … from "debate_cards" where … LIKE …` with `D1 DB is overloaded. Too many resources consumed within a 10 second window`. That wording is D1's compute budget for a database over a 10 second window (`isD1Overloaded` in `packages/platform/debate-webview/src/lib/database/errors.ts`). The same statement shape succeeded once on this request (`generateMetadata` / `d1_all OK`) and failed on the second copy during render. Other routes in the same day failed with the same sentence (`GET /api/videos/meta`, `GET /journal/[[...slug]]`, `GET /api/topic-starters/by-path`). A change to the `debate_cards` SELECT would not explain those other routes.

## What fired this run

Cron at 2026-12-17 17:04 UTC. Workers Observability Issues (`GET /accounts/{account_id}/workers/observability/issues`, status `active`, and the unfiltered summary) had **0 active and 0 resolved issues**, so there was no grouped issue id or issue payload. The exception below is from the telemetry query API for the Worker that serves `https://debate-ai.com`, newest user-facing HTTP 500 in the 90 minutes before the query.

Over the preceding 24 hours the same service logged **11** `GET /source/[slug] 500` spans, **36** `GET /api/videos/meta 500` spans, and on the order of **1,600** `d1_all` spans whose error text was the overload sentence. In the 90 minutes before this note, source browse accounted for the only HTTP 500.

Separate `d1_run` spans in that window (`duplicate column name: city|region|country|watched_seconds` on `ALTER TABLE "guest_video_watches" ADD COLUMN …`) are the caught path in `ensureGuestWatchTable` (`apps/debate-web/lib/videos/guest-watch-store.ts`, matched by `BENIGN_ALTER_ERROR`). Trace `cf856ea2882f3596358e87d0a003c12f` on script `07b97ba0-a742-4024-9b8a-0645ff50ab26` ran those four ALTERs and still finished `POST 200`. They are not this 500.

## Production exception

| Field | Value |
| --- | --- |
| Worker (`cloudflare.script_name` and `$metadata.service`) | `debate-ai-com` |
| Script version | `07b97ba0-a742-4024-9b8a-0645ff50ab26` |
| Route | `GET /source/[slug]` |
| URL | `https://debate-ai.com/source/fed` |
| Outcome | HTTP 500 (`$metadata.error` `500` on the request span) |
| traceId | `c2c3cc2355a5e9e808e6a37679cfa2e8` |
| When | 2026-12-17, 15:43:45–15:44:09 UTC (span `1797522225411`, console log `1797522249280`) |

Drizzle's wrapper message (the driver's own complaint is on the `d1_all` span, not in `error.message`):

```
Failed query: select "id", "tag", "cite", "fullcite", "summary", "spoken", "fulltext", "text_length", "markup", "pocket", "hat", "block", "bucket_id", "duplicate_count", "side", "caselist_display_name", "year", "event", "level", "source_file", "source_url", "imported_at" from "debate_cards" where ("debate_cards"."source_url" LIKE ? ESCAPE '\' or "debate_cards"."cite" LIKE ? ESCAPE '\' or "debate_c…
```

D1 span for that statement:

```
D1 DB is overloaded. Too many resources consumed within a 10 second window.
```

Server render log (stack only; the D1 sentence is the span above):

```
[vinext] Server render error:
    at fs.queryWithCache (_next/static/context-ni0sbLpP.js:14:18984)
    at async fs.values (_next/static/context-ni0sbLpP.js:14:24290)
    at async fs.all (_next/static/context-ni0sbLpP.js:14:23457)
    at async p (_next/static/source-browse-CuNpufl-.js:1:1501)
    at async f (_next/static/page-TIVWUzi-.js:1:1071)
```

## Source map (bundled frame → repository)

| Bundled frame or log prefix | Source |
| --- | --- |
| `[vinext] Server render error` and `GET /source/[slug]` | `apps/debate-web/app/source/[slug]/page.tsx` default export `SourceBrowsePage` (the `f` frame), which calls `loadSourceBrowsePage` |
| `source-browse-*.js` `p` | `loadSourceBrowsePage` in `apps/debate-web/lib/search/source-browse.ts` — `db.select().from(debateCards).where(where).orderBy(desc(duplicateCount), desc(id)).limit(40)` for an outlet slug |
| `fs.queryWithCache` / `fs.all` | Drizzle's D1 session driver executing that select. The chunk is minified; the application frame is `loadSourceBrowsePage` |
| `generateMetadata /source/[slug]/page OK` plus a matching `d1_all OK` | The same `loadSourceBrowsePage` call from `generateMetadata` in that page file. That copy of the select completed |

`/source/fed` is an outlet slug, so `fetchLimit` is `SOURCE_BROWSE_CARD_LIMIT` (40), not the wider journal rollup. `db.select()` names every `debate_cards` column, including `spoken`, `fulltext`, and `markup`. That makes the row heavy, and the page runs the select twice (metadata, then render). On this trace the first copy succeeded and the second was refused for the 10 second budget, which is what an already-loaded database does to a legal statement. The LIKE filters are the existing card-search predicate (`buildCardSearchWhere`), not a new or mistyped SQL string.

## Why this stays an analysis

`isD1Overloaded` tells callers to stop sending more statements. `withD1Retry` still retries overload a few times with jitter, and `generateMetadata` plus the page already issue two full selects. Neither of those created the refusal: the first select on this trace succeeded, and the same sentence was already refusing unrelated routes earlier the same day (see `incidents/2026-12-17-d1-overload-tabroom.md`). Narrowing the column list or skipping the second select might reduce one request's cost. It would not have made a database that is already over its 10 second budget accept the statement, and it would not explain the other routes.

No `wrangler.jsonc`, binding, or dependency was edited.

## Assumption about production configuration

Observability's script name for `https://debate-ai.com` is `debate-ai-com`, which matches `apps/debate-web/wrangler.jsonc` `name` and `apps/debate-web/deploy.json` `productionWorkerName`. `loadSourceBrowsePage` reads through `getCorpusDBFromContext`. Until `D1_USE_CORPUS` is set, that binding resolves to the app database `debate-ai-db` (`apps/debate-web/lib/database/d1-roles.ts`). This note does not know whether that flag is on in production. If it is off, this 500 is the app database. If it is on, the refusal is `debate-ai-db-corpus`. The telemetry query was not filtered to a second database.
